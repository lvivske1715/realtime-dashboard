import { describe, expect, it } from "vitest";
import type { Quote } from "@dash/shared";
import { buildTopMovers, updateTopMovers } from "./top-movers";

function makeQuote(symbol: string, change: number): Quote {
  return { symbol, price: 10, change, volume: 1, ts: 1 };
}

const QUOTES = [
  makeQuote("A", 5),
  makeQuote("B", 4),
  makeQuote("C", 3),
  makeQuote("D", 2),
  makeQuote("E", 1),
  makeQuote("F", 0),
];

describe("top movers", () => {
  it("places a quote that beats the last place into its ranked position", () => {
    const gainers = buildTopMovers(QUOTES, "gainers", 3);
    expect(gainers.map((quote) => quote.symbol)).toEqual(["A", "B", "C"]);

    const beating = makeQuote("F", 4.5);
    const allQuotes = QUOTES.map((quote) => (quote.symbol === "F" ? beating : quote));
    const updated = updateTopMovers(gainers, [beating], allQuotes, "gainers", 3);

    expect(updated.map((quote) => quote.symbol)).toEqual(["A", "F", "B"]);
  });

  it("keeps the same list reference when a changed quote stays below the threshold", () => {
    const gainers = buildTopMovers(QUOTES, "gainers", 3);

    const below = makeQuote("E", 1.5);
    const allQuotes = QUOTES.map((quote) => (quote.symbol === "E" ? below : quote));
    const updated = updateTopMovers(gainers, [below], allQuotes, "gainers", 3);

    expect(updated).toBe(gainers);
  });
});
