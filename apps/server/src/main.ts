import { performance } from "node:perf_hooks";
import { loadConfig } from "./config";
import { createDatabase } from "./db/client";
import { deleteCandlesBefore, loadRecentCandlePoints, saveCandles } from "./db/candle.queries";
import { loadInitialQuotes, loadInstrumentNames } from "./db/instrument.queries";
import { createMarket } from "./market";
import { startServer } from "./server";

const CANDLE_CLEANUP_INTERVAL_MS = 10 * 60_000;
const MILLISECONDS_PER_HOUR = 3_600_000;

const config = loadConfig();

const database = createDatabase(config.databaseUrl);
const loadStartedAt = performance.now();
const initialQuotes = await loadInitialQuotes(database.db);
console.log(
  `loaded ${initialQuotes.length} quotes in ${Math.round(performance.now() - loadStartedAt)} ms`,
);

const instrumentNames = await loadInstrumentNames(database.db);

let lastSavedMinuteStart: number | null = null;

const market = createMarket(initialQuotes, {
  quotesPerTick: config.quotesPerTick,
  onCandlesClosed: async (batch) => {
    await saveCandles(database.pool, batch);
    lastSavedMinuteStart = Math.max(lastSavedMinuteStart ?? batch.minuteStart, batch.minuteStart);
  },
});

const candleCleanupTimer = setInterval(() => {
  if (lastSavedMinuteStart === null) return;
  const cutoff = new Date(
    lastSavedMinuteStart - config.candleRetentionHours * MILLISECONDS_PER_HOUR,
  );
  deleteCandlesBefore(database.db, cutoff).catch((error) =>
    console.error("failed to delete old candles", error),
  );
}, CANDLE_CLEANUP_INTERVAL_MS);
const server = await startServer(config.port, {
  market,
  tickIntervalMs: config.tickIntervalMs,
  loadCandlePoints: async (symbol) => {
    const points = await loadRecentCandlePoints(database.db, symbol);
    const openCandle = market.getOpenCandle(symbol);
    return openCandle ? [...points, openCandle] : points;
  },
  instrumentNames,
});
console.log(`server listening on :${server.port}`);

const shutdown = () => {
  clearInterval(candleCleanupTimer);
  server
    .close()
    .then(() => database.close())
    .finally(() => process.exit(0));
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
