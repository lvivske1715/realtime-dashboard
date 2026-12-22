import { performance } from "node:perf_hooks";
import { loadConfig } from "./config";
import { createDatabase } from "./db/client";
import {
  deleteCandlesBefore,
  loadMarketOverview,
  loadRecentCandlePoints,
  saveCandles,
} from "./db/candle.queries";
import { loadInitialQuotes, loadInstrumentNames } from "./db/instrument.queries";
import { createMarket } from "./market";
import { createMarketHistory } from "./market-history";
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

const history = createMarketHistory({
  saveCandles: (batch) => saveCandles(database.pool, batch),
  loadRecentCandlePoints: (symbol) => loadRecentCandlePoints(database.db, symbol),
  loadOverviewHistory: () => loadMarketOverview(database.db),
  getOpenCandle: (symbol) => market.getOpenCandle(symbol),
});

const market = createMarket(initialQuotes, {
  quotesPerTick: config.quotesPerTick,
  onMinuteClosed: history.addMinutePoint,
  onCandlesClosed: history.addClosedCandles,
});

history.loadMarketOverview().catch((error) => {
  console.error("failed to load market overview history", error);
});

const candleCleanupTimer = setInterval(() => {
  const lastSavedMinuteStart = history.getLastSavedMinuteStart();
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
  loadCandlePoints: history.loadCandlePoints,
  loadMarketOverview: history.loadMarketOverview,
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
