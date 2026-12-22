import {
  computeMarketPoint,
  getMinuteStart,
  type CandlePoint,
  type DeltaMessage,
  type MarketOverviewPoint,
  type Quote,
  type SnapshotMessage,
} from "@dash/shared";

export type InitialQuote = {
  symbol: string;
  referencePrice: number;
  price: number;
  volume: number;
};

export type ClosedCandle = {
  symbol: string;
  open: number;
  high: number;
  low: number;
  close: number;
};

export type ClosedCandlesBatch = {
  minuteStart: number;
  candles: ClosedCandle[];
};

export type MarketOptions = {
  quotesPerTick: number;
  random?: () => number;
  now?: () => number;
  onCandlesClosed?: (batch: ClosedCandlesBatch) => void | Promise<void>;
  onMinuteClosed?: (point: MarketOverviewPoint) => void;
};

export type Market = {
  getSnapshot: () => SnapshotMessage;
  tick: () => DeltaMessage;
  getOpenCandle: (symbol: string) => CandlePoint | null;
};

const MAX_PRICE_STEP = 0.004;
const MAX_VOLUME_INCREMENT = 1_000;
const MIN_PRICE = 0.0001;
const DECIMAL_SCALE = 10_000;

function roundToFourDecimals(value: number): number {
  return Math.round(value * DECIMAL_SCALE) / DECIMAL_SCALE;
}

export function createMarket(initialQuotes: InitialQuote[], options: MarketOptions): Market {
  const { random = Math.random, now: getNow = Date.now, onCandlesClosed, onMinuteClosed } = options;
  const instrumentCount = initialQuotes.length;
  const quotesPerTick = Math.min(options.quotesPerTick, instrumentCount);
  const startedAt = getNow();

  const referencePrices = initialQuotes.map((initial) => initial.referencePrice);
  const quotes: Quote[] = initialQuotes.map((initial) => ({
    symbol: initial.symbol,
    price: initial.price,
    change: roundToFourDecimals(
      ((initial.price - initial.referencePrice) / initial.referencePrice) * 100,
    ),
    volume: initial.volume,
    ts: startedAt,
  }));
  const shuffledIndexes = Array.from({ length: instrumentCount }, (_, index) => index);
  const symbolIndexes = new Map(initialQuotes.map((initial, index) => [initial.symbol, index]));
  const openPrices = Float64Array.from(initialQuotes, (initial) => initial.price);
  const highPrices = Float64Array.from(openPrices);
  const lowPrices = Float64Array.from(openPrices);
  const closePrices = Float64Array.from(openPrices);
  const hasTicked = new Uint8Array(instrumentCount);
  let currentMinuteStart = getMinuteStart(startedAt);
  let seq = 0;

  function reportCandlesFailure(error: unknown): void {
    console.error("failed to handle closed candles", error);
  }

  function closeCurrentMinute(): void {
    if (onMinuteClosed) {
      const point = computeMarketPoint(quotes, currentMinuteStart);
      if (point) onMinuteClosed(point);
    }
    if (onCandlesClosed) {
      const candles: ClosedCandle[] = [];
      for (let index = 0; index < instrumentCount; index += 1) {
        if (hasTicked[index] === 1) {
          candles.push({
            symbol: quotes[index]!.symbol,
            open: openPrices[index]!,
            high: highPrices[index]!,
            low: lowPrices[index]!,
            close: closePrices[index]!,
          });
        }
      }
      if (candles.length > 0) {
        try {
          Promise.resolve(onCandlesClosed({ minuteStart: currentMinuteStart, candles })).catch(
            reportCandlesFailure,
          );
        } catch (error) {
          reportCandlesFailure(error);
        }
      }
    }
    for (let index = 0; index < instrumentCount; index += 1) {
      const close = closePrices[index]!;
      openPrices[index] = close;
      highPrices[index] = close;
      lowPrices[index] = close;
    }
    hasTicked.fill(0);
  }

  return {
    getOpenCandle: (symbol) => {
      const index = symbolIndexes.get(symbol);
      if (index === undefined) return null;
      return {
        ts: currentMinuteStart,
        open: openPrices[index]!,
        high: highPrices[index]!,
        low: lowPrices[index]!,
        close: closePrices[index]!,
      };
    },
    getSnapshot: () => ({ type: "snapshot", seq, quotes: quotes.slice() }),
    tick: () => {
      const now = getNow();
      const minuteStart = getMinuteStart(now);
      if (minuteStart !== currentMinuteStart) {
        closeCurrentMinute();
        currentMinuteStart = minuteStart;
      }
      const changedQuotes: Quote[] = [];
      for (let position = 0; position < quotesPerTick; position += 1) {
        const swapPosition = position + Math.floor(random() * (instrumentCount - position));
        const picked = shuffledIndexes[swapPosition]!;
        shuffledIndexes[swapPosition] = shuffledIndexes[position]!;
        shuffledIndexes[position] = picked;

        const current = quotes[picked]!;
        const referencePrice = referencePrices[picked]!;
        const priceStep = (random() * 2 - 1) * MAX_PRICE_STEP;
        const price = Math.max(MIN_PRICE, roundToFourDecimals(current.price * (1 + priceStep)));
        const updated: Quote = {
          symbol: current.symbol,
          price,
          change: roundToFourDecimals(((price - referencePrice) / referencePrice) * 100),
          volume: current.volume + 1 + Math.floor(random() * MAX_VOLUME_INCREMENT),
          ts: now,
        };
        quotes[picked] = updated;
        hasTicked[picked] = 1;
        if (price > highPrices[picked]!) highPrices[picked] = price;
        if (price < lowPrices[picked]!) lowPrices[picked] = price;
        closePrices[picked] = price;
        changedQuotes.push(updated);
      }
      seq += 1;
      return { type: "delta", seq, quotes: changedQuotes };
    },
  };
}
