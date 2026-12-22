import {
  bigint,
  doublePrecision,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const instruments = pgTable("instruments", {
  symbol: text("symbol").primaryKey(),
  name: text("name").notNull(),
  basePrice: doublePrecision("base_price").notNull(),
  volume: bigint("volume", { mode: "number" }).notNull(),
});

export const candles = pgTable(
  "candles",
  {
    symbol: text("symbol")
      .notNull()
      .references(() => instruments.symbol, { onDelete: "cascade" }),
    ts: timestamp("ts", { withTimezone: true }).notNull(),
    open: doublePrecision("open").notNull(),
    high: doublePrecision("high").notNull(),
    low: doublePrecision("low").notNull(),
    close: doublePrecision("close").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.symbol, table.ts] }),
    index("candles_ts_idx").on(table.ts),
  ],
);
