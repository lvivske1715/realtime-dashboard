import { sql } from "drizzle-orm";
import type { InstrumentName } from "@dash/shared";
import type { InitialQuote } from "../market";
import type { Database } from "./client";

type InitialQuoteRow = {
  symbol: string;
  referencePrice: number;
  price: number;
  volume: string | number;
};

export async function loadInitialQuotes(db: Database): Promise<InitialQuote[]> {
  const { rows } = await db.execute<InitialQuoteRow>(sql`
    SELECT
      i.symbol AS "symbol",
      COALESCE(first_candle.open, i.base_price) AS "referencePrice",
      COALESCE(last_candle.close, i.base_price) AS "price",
      i.volume AS "volume"
    FROM instruments i
    LEFT JOIN LATERAL (
      SELECT c.close
      FROM candles c
      WHERE c.symbol = i.symbol
      ORDER BY c.ts DESC
      LIMIT 1
    ) last_candle ON true
    LEFT JOIN LATERAL (
      SELECT c.open
      FROM candles c
      WHERE c.symbol = i.symbol AND c.ts >= now() - interval '1 hour'
      ORDER BY c.ts
      LIMIT 1
    ) first_candle ON true
    ORDER BY i.symbol
  `);
  return rows.map((row) => ({
    symbol: row.symbol,
    referencePrice: Number(row.referencePrice),
    price: Number(row.price),
    volume: Number(row.volume),
  }));
}

export async function loadInstrumentNames(db: Database): Promise<InstrumentName[]> {
  const { rows } = await db.execute<InstrumentName>(sql`
    SELECT i.symbol AS "symbol", i.name AS "name"
    FROM instruments i
    ORDER BY i.symbol
  `);
  return rows;
}
