import type { DeltaMessage, Quote, SnapshotMessage } from "@dash/shared";

export type InitialQuote = {
  symbol: string;
  basePrice: number;
  price: number;
  volume: number;
};

export type MarketOptions = {
  quotesPerTick: number;
  random?: () => number;
};

export type Market = {
  getSnapshot: () => SnapshotMessage;
  tick: () => DeltaMessage;
};

const MAX_PRICE_STEP = 0.004;
const MAX_VOLUME_INCREMENT = 1_000;
const MIN_PRICE = 0.0001;
const DECIMAL_SCALE = 10_000;

function roundToFourDecimals(value: number): number {
  return Math.round(value * DECIMAL_SCALE) / DECIMAL_SCALE;
}

export function createMarket(initialQuotes: InitialQuote[], options: MarketOptions): Market {
  const { random = Math.random } = options;
  const instrumentCount = initialQuotes.length;
  const quotesPerTick = Math.min(options.quotesPerTick, instrumentCount);
  const startedAt = Date.now();

  const basePrices = initialQuotes.map((initial) => initial.basePrice);
  const quotes: Quote[] = initialQuotes.map((initial) => ({
    symbol: initial.symbol,
    price: initial.price,
    change: roundToFourDecimals(((initial.price - initial.basePrice) / initial.basePrice) * 100),
    volume: initial.volume,
    ts: startedAt,
  }));
  const shuffledIndexes = Array.from({ length: instrumentCount }, (_, index) => index);
  let seq = 0;

  return {
    getSnapshot: () => ({ type: "snapshot", seq, quotes: quotes.slice() }),
    tick: () => {
      const now = Date.now();
      const changedQuotes: Quote[] = [];
      for (let position = 0; position < quotesPerTick; position += 1) {
        const swapPosition = position + Math.floor(random() * (instrumentCount - position));
        const picked = shuffledIndexes[swapPosition]!;
        shuffledIndexes[swapPosition] = shuffledIndexes[position]!;
        shuffledIndexes[position] = picked;

        const current = quotes[picked]!;
        const basePrice = basePrices[picked]!;
        const priceStep = (random() * 2 - 1) * MAX_PRICE_STEP;
        const price = Math.max(MIN_PRICE, roundToFourDecimals(current.price * (1 + priceStep)));
        const updated: Quote = {
          symbol: current.symbol,
          price,
          change: roundToFourDecimals(((price - basePrice) / basePrice) * 100),
          volume: current.volume + 1 + Math.floor(random() * MAX_VOLUME_INCREMENT),
          ts: now,
        };
        quotes[picked] = updated;
        changedQuotes.push(updated);
      }
      seq += 1;
      return { type: "delta", seq, quotes: changedQuotes };
    },
  };
}
