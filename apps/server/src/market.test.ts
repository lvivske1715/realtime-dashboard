import { describe, expect, it } from "vitest";
import { createMarket, type InitialQuote } from "./market";

const INITIAL_QUOTES: InitialQuote[] = [
  { symbol: "AAAA", basePrice: 10, price: 12, volume: 1000 },
  { symbol: "AAAB", basePrice: 20, price: 18, volume: 2000 },
  { symbol: "AAAC", basePrice: 30, price: 33, volume: 3000 },
];

describe("market", () => {
  it("ticks distinct quotes with a rounded change and keeps earlier snapshots intact", () => {
    const market = createMarket(INITIAL_QUOTES, { quotesPerTick: 2, random: () => 0.5 });
    const snapshotBeforeTick = market.getSnapshot();

    const delta = market.tick();

    expect(delta.seq).toBe(snapshotBeforeTick.seq + 1);
    expect(delta.quotes).toHaveLength(2);
    expect(new Set(delta.quotes.map((quote) => quote.symbol)).size).toBe(2);
    for (const quote of delta.quotes) {
      const initial = INITIAL_QUOTES.find((candidate) => candidate.symbol === quote.symbol)!;
      const expectedChange =
        Math.round(((quote.price - initial.basePrice) / initial.basePrice) * 100 * 10_000) / 10_000;
      expect(quote.change).toBe(expectedChange);

      const quoteBeforeTick = snapshotBeforeTick.quotes.find(
        (candidate) => candidate.symbol === quote.symbol,
      )!;
      expect(quoteBeforeTick.volume).toBe(initial.volume);
      expect(quote.volume).toBeGreaterThan(initial.volume);
    }
  });

  it("clamps quotes per tick to the instrument count without repeating symbols", () => {
    const market = createMarket(INITIAL_QUOTES, { quotesPerTick: 10 });

    const delta = market.tick();

    expect(delta.quotes).toHaveLength(3);
    expect(new Set(delta.quotes.map((quote) => quote.symbol)).size).toBe(3);
  });
});
