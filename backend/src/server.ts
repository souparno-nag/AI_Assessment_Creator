import { createServer } from "node:http";
import { createApp } from "./app.js";
import { connectMongo } from "./db.js";
import { env } from "./env.js";
import { attachJobEventSubscriber } from "./lib/notifications.js";
import { createSocketServer } from "./socket.js";

const app = createApp();
const httpServer = createServer(app);
const io = createSocketServer(httpServer);

attachJobEventSubscriber(io);

await connectMongo();

httpServer.listen(env.port, () => {
  console.log(`API listening on http://localhost:${env.port}`);
});
