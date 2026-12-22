import { describe, expect, it, vi } from "vitest";
import { createMarket, type ClosedCandlesBatch, type InitialQuote } from "./market";

const INITIAL_QUOTES: InitialQuote[] = [
  { symbol: "AAAA", referencePrice: 10, price: 12, volume: 1000 },
  { symbol: "AAAB", referencePrice: 20, price: 18, volume: 2000 },
  { symbol: "AAAC", referencePrice: 30, price: 33, volume: 3000 },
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
        Math.round(
          ((quote.price - initial.referencePrice) / initial.referencePrice) * 100 * 10_000,
        ) / 10_000;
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

  it("aggregates ticks into a candle that includes the open and opens the next minute from the previous close", () => {
    const closedBatches: ClosedCandlesBatch[] = [];
    const randomValues = [0, 0.9, 0];
    let randomIndex = 0;
    let currentTime = 120_000;
    const market = createMarket([INITIAL_QUOTES[0]!], {
      quotesPerTick: 1,
      random: () => randomValues[randomIndex++ % randomValues.length]!,
      now: () => currentTime,
      onCandlesClosed: (batch) => {
        closedBatches.push(batch);
      },
    });

    const prices = [1, 2, 3].map(() => {
      currentTime += 1_000;
      return market.tick().quotes[0]!.price;
    });
    expect(closedBatches).toHaveLength(0);

    currentTime = 180_000;
    market.tick();

    expect(closedBatches).toHaveLength(1);
    expect(closedBatches[0]!.minuteStart).toBe(120_000);
    expect(closedBatches[0]!.candles).toEqual([
      {
        symbol: "AAAA",
        open: INITIAL_QUOTES[0]!.price,
        high: Math.max(...prices),
        low: INITIAL_QUOTES[0]!.price,
        close: prices[2],
      },
    ]);
    expect(market.getOpenCandle("AAAA")!.ts).toBe(180_000);
    expect(market.getOpenCandle("UNKNOWN")).toBeNull();
  });

  it("keeps ticking and logs when closed candles cannot be saved", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    let currentTime = 0;
    const market = createMarket(INITIAL_QUOTES, {
      quotesPerTick: 3,
      random: () => 0.5,
      now: () => currentTime,
      onCandlesClosed: () => Promise.reject(new Error("write failed")),
    });

    const firstSeq = market.tick().seq;
    currentTime = 60_000;
    const secondSeq = market.tick().seq;
    await Promise.resolve();
    await Promise.resolve();
    currentTime = 120_000;
    const thirdSeq = market.tick().seq;

    expect([firstSeq, secondSeq, thirdSeq]).toEqual([1, 2, 3]);
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});
