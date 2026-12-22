import type { CandlePoint, MarketOverviewPoint } from "@dash/shared";
import type { ClosedCandlesBatch } from "./market";

export type MarketHistoryOptions = {
  saveCandles: (batch: ClosedCandlesBatch) => Promise<void>;
  loadRecentCandlePoints: (symbol: string) => Promise<CandlePoint[]>;
  loadOverviewHistory: () => Promise<MarketOverviewPoint[]>;
  getOpenCandle: (symbol: string) => CandlePoint | null;
};

export type MarketHistory = {
  addClosedCandles: (batch: ClosedCandlesBatch) => Promise<void>;
  loadCandlePoints: (symbol: string) => Promise<CandlePoint[]>;
  addMinutePoint: (point: MarketOverviewPoint) => void;
  loadMarketOverview: () => Promise<MarketOverviewPoint[]>;
  getLastSavedMinuteStart: () => number | null;
};

const MAX_PENDING_BATCHES = 5;
const MILLISECONDS_PER_HOUR = 3_600_000;

function mergeByTimestamp<Point extends { ts: number }>(...pointLists: Point[][]): Point[] {
  const pointsByTimestamp = new Map(pointLists.flat().map((point) => [point.ts, point]));
  return [...pointsByTimestamp.values()].sort((left, right) => left.ts - right.ts);
}

function mergeLastHour(...pointLists: MarketOverviewPoint[][]): MarketOverviewPoint[] {
  const points = mergeByTimestamp(...pointLists);
  const newestPoint = points.at(-1);
  if (!newestPoint) return points;
  return points.filter((point) => point.ts > newestPoint.ts - MILLISECONDS_PER_HOUR);
}

export function createMarketHistory(options: MarketHistoryOptions): MarketHistory {
  const { saveCandles, loadRecentCandlePoints, loadOverviewHistory, getOpenCandle } = options;
  const pendingBatches = new Set<ClosedCandlesBatch>();
  let flushQueue: Promise<void> = Promise.resolve();
  let lastSavedMinuteStart: number | null = null;
  let closedMinutePoints: MarketOverviewPoint[] = [];
  let overviewHistory: Promise<MarketOverviewPoint[]> | null = null;

  async function savePendingBatches(): Promise<void> {
    for (const batch of pendingBatches) {
      try {
        await saveCandles(batch);
      } catch (error) {
        console.error(
          `failed to save candles of ${new Date(batch.minuteStart).toISOString()}`,
          error,
        );
        continue;
      }
      pendingBatches.delete(batch);
      lastSavedMinuteStart = Math.max(lastSavedMinuteStart ?? batch.minuteStart, batch.minuteStart);
    }
  }

  function getPendingCandlePoints(symbol: string): CandlePoint[] {
    return [...pendingBatches].flatMap(({ minuteStart, candles }) => {
      const candle = candles.find((pendingCandle) => pendingCandle.symbol === symbol);
      if (!candle) return [];
      const { open, high, low, close } = candle;
      return [{ ts: minuteStart, open, high, low, close }];
    });
  }

  return {
    addClosedCandles: (batch) => {
      pendingBatches.add(batch);
      for (const droppedBatch of pendingBatches) {
        if (pendingBatches.size <= MAX_PENDING_BATCHES) break;
        pendingBatches.delete(droppedBatch);
        console.error(
          `dropped unsaved candles of ${new Date(droppedBatch.minuteStart).toISOString()}`,
        );
      }
      flushQueue = flushQueue.then(savePendingBatches);
      return flushQueue;
    },
    loadCandlePoints: async (symbol) => {
      const pendingPoints = getPendingCandlePoints(symbol);
      const openCandle = getOpenCandle(symbol);
      const savedPoints = await loadRecentCandlePoints(symbol);
      return mergeByTimestamp(pendingPoints, openCandle ? [openCandle] : [], savedPoints);
    },
    addMinutePoint: (point) => {
      closedMinutePoints = mergeLastHour(closedMinutePoints, [point]);
    },
    loadMarketOverview: async () => {
      overviewHistory ??= loadOverviewHistory().catch((error: unknown) => {
        overviewHistory = null;
        throw error;
      });
      const savedPoints = await overviewHistory;
      return mergeLastHour(savedPoints, closedMinutePoints);
    },
    getLastSavedMinuteStart: () => lastSavedMinuteStart,
  };
}
