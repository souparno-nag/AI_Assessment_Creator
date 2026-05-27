import cors from "cors";
import express from "express";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { env } from "./env.js";

const app = express();
const httpServer = createServer(app);

const io = new Server(httpServer, {
  cors: {
    origin: env.frontendUrl,
    methods: ["GET", "POST"]
  }
});

app.use(cors({ origin: env.frontendUrl }));
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "ai-assessment-creator-backend"
  });
});

io.on("connection", (socket) => {
  socket.emit("connected", { socketId: socket.id });
});

httpServer.listen(env.port, () => {
  console.log(`API listening on http://localhost:${env.port}`);
});
