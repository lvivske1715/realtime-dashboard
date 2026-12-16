import { z } from "zod";

const envSchema = z.object({
  SERVER_PORT: z.coerce.number().int().min(0).max(65535).default(4000),
});

export type Config = { port: number };

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.parse(env);
  return { port: parsed.SERVER_PORT };
}
