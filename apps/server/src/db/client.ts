import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

export type Database = ReturnType<typeof createDatabase>["db"];

export function createDatabase(connectionString: string, maxConnections = 10) {
  const pool = new pg.Pool({ connectionString, max: maxConnections });
  pool.on("error", (error) => console.error("database pool error", error));
  const db = drizzle(pool, { schema });
  return { db, pool, close: () => pool.end() };
}
