import { sql } from "drizzle-orm";
import type { CandlePoint } from "@dash/shared";
import type { Database } from "./client";

const CANDLES_PER_HOUR = 60;

type CandlePointRow = {
  ts: Date;
  close: number;
};

export async function loadRecentCandlePoints(db: Database, symbol: string): Promise<CandlePoint[]> {
  const { rows } = await db.execute<CandlePointRow>(sql`
    SELECT c.ts AS "ts", c.close AS "close"
    FROM candles c
    WHERE c.symbol = ${symbol}
    ORDER BY c.ts DESC
    LIMIT ${CANDLES_PER_HOUR}
  `);
  return rows
    .map((row) => ({ ts: new Date(row.ts).getTime(), close: Number(row.close) }))
    .reverse();
}
