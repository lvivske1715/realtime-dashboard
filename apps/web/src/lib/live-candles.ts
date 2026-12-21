import { MILLISECONDS_PER_MINUTE, getMinuteStart, type CandlePoint } from "@dash/shared";
import type { LiveTick } from "./quote-store";

const CANDLE_WINDOW_MINUTES = 60;

export function applyTickToCandles(candles: CandlePoint[], tick: LiveTick): CandlePoint[] {
  const minuteStart = getMinuteStart(tick.ts);
  const lastCandle = candles.at(-1);

  if (!lastCandle) {
    return [
      { ts: minuteStart, open: tick.price, high: tick.price, low: tick.price, close: tick.price },
    ];
  }
  if (minuteStart < lastCandle.ts) return candles;

  if (minuteStart === lastCandle.ts) {
    return [
      ...candles.slice(0, -1),
      {
        ...lastCandle,
        high: Math.max(lastCandle.high, tick.price),
        low: Math.min(lastCandle.low, tick.price),
        close: tick.price,
      },
    ];
  }

  const windowStart = minuteStart - (CANDLE_WINDOW_MINUTES - 1) * MILLISECONDS_PER_MINUTE;
  const firstCandleInWindow = candles.findIndex((candle) => candle.ts >= windowStart);
  return [
    ...(firstCandleInWindow === -1 ? [] : candles.slice(firstCandleInWindow)),
    {
      ts: minuteStart,
      open: lastCandle.close,
      high: Math.max(lastCandle.close, tick.price),
      low: Math.min(lastCandle.close, tick.price),
      close: tick.price,
    },
  ];
}

export function calculateMovingAverage(
  candles: CandlePoint[],
  period: number,
  endIndex: number,
): number | null {
  if (endIndex < period - 1 || endIndex >= candles.length) return null;
  let sum = 0;
  for (let index = endIndex - period + 1; index <= endIndex; index += 1) {
    sum += candles[index]!.close;
  }
  return sum / period;
}
