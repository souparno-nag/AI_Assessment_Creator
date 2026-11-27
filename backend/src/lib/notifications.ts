import type { Server } from "socket.io";
import { createRedisConnection } from "../redis.js";
import { assignmentRoom } from "../socket.js";

export const jobEventsChannel = "assignment-job-events";

export type JobCompletedEvent = {
  type: "completed";
  assignmentId: string;
  output: unknown;
};

export type JobFailedEvent = {
  type: "failed";
  assignmentId: string;
  error: string;
};

export type JobEvent = JobCompletedEvent | JobFailedEvent;

export async function publishJobEvent(event: JobEvent) {
  const redis = createRedisConnection();

  try {
    await redis.publish(jobEventsChannel, JSON.stringify(event));
  } finally {
    redis.disconnect();
  }
}

export function attachJobEventSubscriber(io: Server) {
  const subscriber = createRedisConnection();

  subscriber.subscribe(jobEventsChannel).catch((error: unknown) => {
    console.error("Failed to subscribe to job events", error);
  });

  subscriber.on("message", (_channel: string, message: string) => {
    let event: JobEvent;

    try {
      event = JSON.parse(message) as JobEvent;
    } catch {
      console.error("Ignoring malformed job event", message);
      return;
    }

    const room = assignmentRoom(event.assignmentId);

    if (event.type === "completed") {
      io.to(room).emit("jobCompleted", {
        assignmentId: event.assignmentId,
        output: event.output
      });
      return;
    }

    io.to(room).emit("jobFailed", {
      assignmentId: event.assignmentId,
      error: event.error
    });
  });

  return subscriber;
}
