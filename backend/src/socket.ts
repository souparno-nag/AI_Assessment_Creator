import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import { env } from "./env.js";

export function assignmentRoom(assignmentId: string) {
  return `assignment:${assignmentId}`;
}

export function createSocketServer(
  httpServer: HttpServer,
  corsOrigin: string = env.frontendUrl
) {
  const io = new Server(httpServer, {
    cors: {
      origin: corsOrigin,
      methods: ["GET", "POST"]
    }
  });

  io.on("connection", (socket) => {
    socket.emit("connected", { socketId: socket.id });

    // The optional ack lets a client know it is in the room before it relies on
    // receiving jobCompleted / jobFailed for that assignment.
    socket.on("joinAssignment", (assignmentId: unknown, ack?: unknown) => {
      if (typeof assignmentId === "string" && assignmentId.length > 0) {
        socket.join(assignmentRoom(assignmentId));
      }

      if (typeof ack === "function") {
        ack();
      }
    });
  });

  return io;
}
