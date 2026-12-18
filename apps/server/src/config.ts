import { z } from "zod";

const envSchema = z.object({
  SERVER_PORT: z.coerce.number().int().min(0).max(65535).default(4000),
  DATABASE_URL: z.string().min(1),
  TICK_INTERVAL_MS: z.coerce.number().int().min(1).default(100),
  QUOTES_PER_TICK: z.coerce.number().int().min(0).default(1000),
  CANDLE_RETENTION_HOURS: z.coerce.number().int().min(1).default(3),
});

export type Config = {
  port: number;
  databaseUrl: string;
  tickIntervalMs: number;
  quotesPerTick: number;
  candleRetentionHours: number;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.parse(env);
  return {
    port: parsed.SERVER_PORT,
    databaseUrl: parsed.DATABASE_URL,
    tickIntervalMs: parsed.TICK_INTERVAL_MS,
    quotesPerTick: parsed.QUOTES_PER_TICK,
    candleRetentionHours: parsed.CANDLE_RETENTION_HOURS,
  };
}
