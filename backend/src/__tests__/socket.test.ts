import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Redis } from "ioredis";
import type { Server } from "socket.io";
import { io as createClient, type Socket as ClientSocket } from "socket.io-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  attachJobEventSubscriber,
  jobEventsChannel,
  publishJobEvent
} from "../lib/notifications.js";
import { createRedisConnection } from "../redis.js";
import { createSocketServer } from "../socket.js";

// Real notifications + socket code, with Redis pub/sub served by ioredis-mock.
vi.mock("../redis.js", async () => {
  const { default: RedisMock } = await import("ioredis-mock");

  return {
    redisConnectionOptions: {},
    createRedisConnection: () => new RedisMock()
  };
});

let ioServer: Server;
let subscriber: Redis;
let baseUrl: string;
const clients: ClientSocket[] = [];

beforeEach(async () => {
  const httpServer = createServer();
  ioServer = createSocketServer(httpServer, "*");
  subscriber = attachJobEventSubscriber(ioServer);

  await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;
});

afterEach(async () => {
  clients.splice(0).forEach((client) => client.disconnect());
  subscriber.disconnect();
  await ioServer.close();
});

async function connectAndJoin(assignmentId: string) {
  const client = createClient(baseUrl, { transports: ["websocket"] });
  clients.push(client);
  await new Promise<void>((resolve) => client.on("connect", resolve));
  await client.emitWithAck("joinAssignment", assignmentId);
  return client;
}

function nextEvent<T>(client: ClientSocket, event: string) {
  return new Promise<T>((resolve) => client.once(event, resolve));
}

describe("assignment websocket notifications", () => {
  it("emits connected with the socket id on connection", async () => {
    const client = createClient(baseUrl, { transports: ["websocket"] });
    clients.push(client);

    const payload = await nextEvent<{ socketId: string }>(client, "connected");

    expect(payload.socketId).toBe(client.id);
  });

  it("delivers jobCompleted published by the worker to the assignment room", async () => {
    const client = await connectAndJoin("assignment-1");
    const received = nextEvent(client, "jobCompleted");

    await publishJobEvent({
      type: "completed",
      assignmentId: "assignment-1",
      output: { sections: [] }
    });

    await expect(received).resolves.toEqual({
      assignmentId: "assignment-1",
      output: { sections: [] }
    });
  });

  it("delivers jobFailed published by the worker to the assignment room", async () => {
    const client = await connectAndJoin("assignment-2");
    const received = nextEvent(client, "jobFailed");

    await publishJobEvent({
      type: "failed",
      assignmentId: "assignment-2",
      error: "LLM timeout"
    });

    await expect(received).resolves.toEqual({
      assignmentId: "assignment-2",
      error: "LLM timeout"
    });
  });

  it("does not deliver events to clients in other assignment rooms", async () => {
    const target = await connectAndJoin("assignment-3");
    const other = await connectAndJoin("assignment-4");
    const otherHandler = vi.fn();
    other.on("jobCompleted", otherHandler);
    const received = nextEvent(target, "jobCompleted");

    await publishJobEvent({
      type: "completed",
      assignmentId: "assignment-3",
      output: {}
    });
    await received;
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(otherHandler).not.toHaveBeenCalled();
  });

  it("delivers jobProgress to the assignment room only", async () => {
    const target = await connectAndJoin("assignment-6");
    const other = await connectAndJoin("assignment-7");
    const otherHandler = vi.fn();
    other.on("jobProgress", otherHandler);
    const received = nextEvent(target, "jobProgress");

    await publishJobEvent({
      type: "progress",
      assignmentId: "assignment-6",
      status: "processing",
      progress: 80,
      message: "Checking the paper",
      error: ""
    });

    await expect(received).resolves.toEqual({
      assignmentId: "assignment-6",
      status: "processing",
      progress: 80,
      message: "Checking the paper",
      error: ""
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(otherHandler).not.toHaveBeenCalled();
  });

  it("ignores malformed progress messages", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const client = await connectAndJoin("assignment-8");
    const progressHandler = vi.fn();
    const failedHandler = vi.fn();
    client.on("jobProgress", progressHandler);
    client.on("jobFailed", failedHandler);
    const publisher = createRedisConnection();
    const valid = {
      type: "progress",
      assignmentId: "assignment-8",
      status: "processing",
      progress: 25,
      message: "Writing questions",
      error: ""
    };
    const malformed = [
      { type: "progress", assignmentId: "assignment-8" },
      { ...valid, progress: "half" },
      { ...valid, progress: 140 },
      { ...valid, status: "completed" },
      { ...valid, assignmentId: "" },
      { ...valid, type: "started" }
    ].map((message) => JSON.stringify(message));

    for (const message of malformed) {
      await publisher.publish(jobEventsChannel, message);
    }
    const received = nextEvent(client, "jobProgress");
    await publisher.publish(jobEventsChannel, JSON.stringify(valid));

    await expect(received).resolves.toEqual({
      assignmentId: "assignment-8",
      status: "processing",
      progress: 25,
      message: "Writing questions",
      error: ""
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(progressHandler).toHaveBeenCalledTimes(1);
    expect(failedHandler).not.toHaveBeenCalled();
    for (const message of malformed) {
      expect(errorSpy).toHaveBeenCalledWith("Ignoring malformed job event", message);
    }
    publisher.disconnect();
    errorSpy.mockRestore();
  });

  it("ignores malformed messages and keeps delivering later events", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const client = await connectAndJoin("assignment-5");
    const received = nextEvent(client, "jobCompleted");
    const publisher = createRedisConnection();

    await publisher.publish(jobEventsChannel, "not json");
    await publishJobEvent({
      type: "completed",
      assignmentId: "assignment-5",
      output: {}
    });

    await expect(received).resolves.toMatchObject({ assignmentId: "assignment-5" });
    expect(errorSpy).toHaveBeenCalledWith("Ignoring malformed job event", "not json");
    publisher.disconnect();
    errorSpy.mockRestore();
  });
});
