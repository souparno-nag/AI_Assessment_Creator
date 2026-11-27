import { Redis } from "ioredis";
import { env } from "./env.js";

export const redisConnectionOptions = {
  host: env.redis.host,
  port: env.redis.port,
  password: env.redis.password,
  maxRetriesPerRequest: null
};

export function createRedisConnection() {
  return new Redis(redisConnectionOptions);
}
