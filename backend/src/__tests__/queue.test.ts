import { Queue } from "bullmq";
import { describe, expect, it, vi } from "vitest";
import {
  createGeneratePaperQueue,
  generatePaperQueueName
} from "../queues/generatePaperQueue.js";

vi.mock("bullmq", () => ({
  Queue: vi.fn(function QueueMock(this: { name: string }, name: string) {
    this.name = name;
  })
}));

describe("generatePaper queue", () => {
  it("initializes the BullMQ queue with the expected name", () => {
    const queue = createGeneratePaperQueue() as unknown as { name: string };

    expect(Queue).toHaveBeenCalledWith(
      generatePaperQueueName,
      expect.objectContaining({ connection: expect.any(Object) })
    );
    expect(queue.name).toBe("generatePaper");
  });
});
