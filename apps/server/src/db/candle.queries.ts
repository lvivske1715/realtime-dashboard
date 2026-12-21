import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { sql } from "drizzle-orm";
import type { Pool } from "pg";
import { from as copyFrom } from "pg-copy-streams";
import type { CandlePoint } from "@dash/shared";
import type { ClosedCandlesBatch } from "../market";
import type { Database } from "./client";

type CandlePointRow = {
  ts: Date;
  open: number;
  high: number;
  low: number;
  close: number;
};

export async function loadRecentCandlePoints(db: Database, symbol: string): Promise<CandlePoint[]> {
  const { rows } = await db.execute<CandlePointRow>(sql`
    SELECT c.ts AS "ts", c.open AS "open", c.high AS "high", c.low AS "low", c.close AS "close"
    FROM candles c
    WHERE c.symbol = ${symbol} AND c.ts >= now() - interval '1 hour'
    ORDER BY c.ts
  `);
  return rows.map((row) => ({
    ts: new Date(row.ts).getTime(),
    open: Number(row.open),
    high: Number(row.high),
    low: Number(row.low),
    close: Number(row.close),
  }));
}

export async function saveCandles(pool: Pool, batch: ClosedCandlesBatch): Promise<void> {
  const timestamp = new Date(batch.minuteStart).toISOString();
  const rows = batch.candles
    .map(
      (candle) =>
        `${candle.symbol}\t${timestamp}\t${candle.open}\t${candle.high}\t${candle.low}\t${candle.close}\n`,
    )
    .join("");
  const client = await pool.connect();
  try {
    const copyStream = client.query(
      copyFrom("COPY candles (symbol, ts, open, high, low, close) FROM STDIN"),
    );
    await pipeline(Readable.from([rows]), copyStream);
  } finally {
    client.release();
  }
}

export async function deleteCandlesBefore(db: Database, cutoff: Date): Promise<void> {
  await db.execute(sql`DELETE FROM candles WHERE ts < ${cutoff.toISOString()}::timestamptz`);
}
