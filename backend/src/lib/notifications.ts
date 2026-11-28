import type { Server } from "socket.io";
import { z } from "zod";
import { createRedisConnection } from "../redis.js";
import { assignmentRoom } from "../socket.js";

export const jobEventsChannel = "assignment-job-events";

const assignmentId = z.string().min(1);

// The worker and the API are separate processes, so every message is checked before it
// reaches a browser: anything else on the channel is logged and dropped.
const jobEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("completed"), assignmentId, output: z.unknown() }),
  z.object({ type: z.literal("failed"), assignmentId, error: z.string() }),
  z.object({
    type: z.literal("progress"),
    assignmentId,
    status: z.literal("processing"),
    progress: z.number().min(0).max(100),
    message: z.string(),
    error: z.string()
  })
]);

export type JobEvent = z.infer<typeof jobEventSchema>;
export type JobCompletedEvent = Extract<JobEvent, { type: "completed" }>;
export type JobFailedEvent = Extract<JobEvent, { type: "failed" }>;
export type JobProgressEvent = Extract<JobEvent, { type: "progress" }>;

export async function publishJobEvent(event: JobEvent) {
  const redis = createRedisConnection();

  try {
    await redis.publish(jobEventsChannel, JSON.stringify(event));
  } finally {
    redis.disconnect();
  }
}

/** The event in a pub/sub message, or `null` when the message isn't one. */
export function parseJobEvent(message: string): JobEvent | null {
  try {
    const result = jobEventSchema.safeParse(JSON.parse(message));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function attachJobEventSubscriber(io: Server) {
  const subscriber = createRedisConnection();

  subscriber.subscribe(jobEventsChannel).catch((error: unknown) => {
    console.error("Failed to subscribe to job events", error);
  });

  subscriber.on("message", (_channel: string, message: string) => {
    const event = parseJobEvent(message);

    if (!event) {
      console.error("Ignoring malformed job event", message);
      return;
    }

    const room = assignmentRoom(event.assignmentId);

    switch (event.type) {
      case "completed":
        io.to(room).emit("jobCompleted", {
          assignmentId: event.assignmentId,
          output: event.output
        });
        return;
      case "failed":
        io.to(room).emit("jobFailed", {
          assignmentId: event.assignmentId,
          error: event.error
        });
        return;
      case "progress":
        io.to(room).emit("jobProgress", {
          assignmentId: event.assignmentId,
          status: event.status,
          progress: event.progress,
          message: event.message,
          error: event.error
        });
        return;
    }
  });

  return subscriber;
}
