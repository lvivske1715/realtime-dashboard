import { afterEach, describe, expect, it, vi } from "vitest";
import type { MarketOverviewPoint } from "@dash/shared";
import type { ClosedCandlesBatch } from "./market";
import { createMarketHistory, type MarketHistoryOptions } from "./market-history";

const CANDLE_PRICES = { open: 10, high: 12, low: 9, close: 11 };
const CANDLE = { symbol: "AAAA", ...CANDLE_PRICES };
const FIRST_BATCH: ClosedCandlesBatch = { minuteStart: 60_000, candles: [CANDLE] };
const SECOND_BATCH: ClosedCandlesBatch = { minuteStart: 120_000, candles: [CANDLE] };

function makeMarketPoint(ts: number): MarketOverviewPoint {
  return { ts, averageChange: 1, advancers: 1, decliners: 0, instrumentCount: 1 };
}

function createHistory(overrides: Partial<MarketHistoryOptions>) {
  return createMarketHistory({
    saveCandles: async () => {},
    loadRecentCandlePoints: async () => [],
    loadOverviewHistory: async () => [],
    getOpenCandle: () => null,
    ...overrides,
  });
}

describe("market history", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns a closed candle while its save is still pending", async () => {
    const history = createHistory({ saveCandles: () => new Promise<void>(() => {}) });

    void history.addClosedCandles(FIRST_BATCH);

    expect(await history.loadCandlePoints("AAAA")).toEqual([{ ts: 60_000, ...CANDLE_PRICES }]);
    expect(history.getLastSavedMinuteStart()).toBeNull();
  });

  it("keeps a failed save and retries it when the next minute closes", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const saveCandles = vi
      .fn<MarketHistoryOptions["saveCandles"]>()
      .mockRejectedValueOnce(new Error("database is down"))
      .mockResolvedValue();
    const history = createHistory({ saveCandles });

    await history.addClosedCandles(FIRST_BATCH);

    expect(await history.loadCandlePoints("AAAA")).toEqual([{ ts: 60_000, ...CANDLE_PRICES }]);

    await history.addClosedCandles(SECOND_BATCH);

    expect(saveCandles.mock.calls.map(([batch]) => batch)).toEqual([
      FIRST_BATCH,
      FIRST_BATCH,
      SECOND_BATCH,
    ]);
    expect(await history.loadCandlePoints("AAAA")).toEqual([]);
    expect(history.getLastSavedMinuteStart()).toBe(120_000);
  });

  it("recovers the overview after a failed load and keeps closed minutes", async () => {
    const loadOverviewHistory = vi
      .fn<MarketHistoryOptions["loadOverviewHistory"]>()
      .mockRejectedValueOnce(new Error("database is down"))
      .mockResolvedValue([makeMarketPoint(60_000)]);
    const history = createHistory({ loadOverviewHistory });
    history.addMinutePoint(makeMarketPoint(120_000));

    await expect(history.loadMarketOverview()).rejects.toThrow("database is down");

    expect(await history.loadMarketOverview()).toEqual([
      makeMarketPoint(60_000),
      makeMarketPoint(120_000),
    ]);
  });
});
