import { describe, expect, it } from "vitest";
import type { CandlePoint } from "@dash/shared";
import { applyTickToCandles } from "./live-candles";

const CANDLES: CandlePoint[] = [
  { ts: 60_000, open: 10, high: 12, low: 9, close: 11 },
  { ts: 120_000, open: 11, high: 13, low: 10, close: 12 },
];

describe("live candles", () => {
  it("updates the current candle, opens the next one from the previous close and keeps one hour", () => {
    const updated = applyTickToCandles(CANDLES, { ts: 130_000, price: 14 });
    expect(updated.at(-1)).toEqual({ ts: 120_000, open: 11, high: 14, low: 10, close: 14 });

    const opened = applyTickToCandles(updated, { ts: 185_000, price: 13 });
    expect(opened).toHaveLength(3);
    expect(opened.at(-1)).toEqual({ ts: 180_000, open: 14, high: 14, low: 13, close: 13 });

    const openedAnHourLater = applyTickToCandles(opened, { ts: 3_660_000, price: 15 });
    expect(openedAnHourLater.map((candle) => candle.ts)).toEqual([120_000, 180_000, 3_660_000]);
  });

  it("ignores a tick older than the last candle", () => {
    expect(applyTickToCandles(CANDLES, { ts: 90_000, price: 99 })).toBe(CANDLES);
  });
});
