import "dotenv/config";

function positiveInteger(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  port: Number(process.env.PORT ?? 4000),
  frontendUrl: process.env.FRONTEND_URL ?? "http://localhost:3000",
  mongodbUri:
    process.env.MONGODB_URI ?? "mongodb://localhost:27017/ai-assessment-creator",
  redis: {
    host: process.env.REDIS_HOST ?? "localhost",
    port: Number(process.env.REDIS_PORT ?? 6379),
    password: process.env.REDIS_PASSWORD || undefined
  },
  openrouter: {
    apiKey: process.env.OPENROUTER_API_KEY ?? "",
    model: process.env.OPENROUTER_MODEL ?? "openai/gpt-4o-mini"
  },
  generation: {
    /** Total tries per paper, including the first. */
    attempts: positiveInteger(process.env.GENERATION_ATTEMPTS, 3),
    /** Wait before the first retry; doubles on each later retry. */
    retryDelayMs: positiveInteger(process.env.GENERATION_RETRY_DELAY_MS, 15000)
  }
};
