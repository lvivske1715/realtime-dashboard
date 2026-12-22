import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { sql } from "drizzle-orm";
import type { Pool } from "pg";
import { from as copyFrom } from "pg-copy-streams";
import type { CandlePoint, MarketOverviewPoint } from "@dash/shared";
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

type MarketOverviewRow = {
  ts: Date;
  average_change: number;
  advancers: string | number;
  decliners: string | number;
  instrument_count: string | number;
};

export async function loadMarketOverview(db: Database): Promise<MarketOverviewPoint[]> {
  const { rows } = await db.execute<MarketOverviewRow>(sql`
    WITH windowed AS (
      SELECT
        c.ts,
        c.close,
        first_value(c.open) OVER (PARTITION BY c.symbol ORDER BY c.ts) AS base
      FROM candles c
      WHERE c.ts >= now() - interval '1 hour'
    )
    SELECT
      w.ts AS "ts",
      avg((w.close - w.base) / w.base * 100) AS "average_change",
      count(*) FILTER (WHERE w.close > w.base) AS "advancers",
      count(*) FILTER (WHERE w.close < w.base) AS "decliners",
      count(*) AS "instrument_count"
    FROM windowed w
    GROUP BY w.ts
    ORDER BY w.ts
  `);
  return rows.map((row) => ({
    ts: new Date(row.ts).getTime(),
    averageChange: Number(row.average_change),
    advancers: Number(row.advancers),
    decliners: Number(row.decliners),
    instrumentCount: Number(row.instrument_count),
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
  } catch (error) {
    client.release(error instanceof Error ? error : true);
    throw error;
  }
  client.release();
}

export async function deleteCandlesBefore(db: Database, cutoff: Date): Promise<void> {
  await db.execute(sql`DELETE FROM candles WHERE ts < ${cutoff.toISOString()}::timestamptz`);
}
