import { describe, expect, it } from "vitest";
import type { Quote } from "./stream-message.types";
import { computeMarketPoint } from "./market-overview";

function makeQuote(symbol: string, change: number): Quote {
  return { symbol, price: 10, change, volume: 1, ts: 1 };
}

describe("market point", () => {
  it("averages the change and counts advancers and decliners for the current minute", () => {
    const quotes = [makeQuote("A", 2), makeQuote("B", -1), makeQuote("C", 0), makeQuote("D", 3)];

    expect(computeMarketPoint(quotes, 125_000)).toEqual({
      ts: 120_000,
      averageChange: 1,
      advancers: 2,
      decliners: 1,
      instrumentCount: 4,
    });
  });

  it("gives no point for an empty snapshot", () => {
    expect(computeMarketPoint([], 125_000)).toBeNull();
  });
});
