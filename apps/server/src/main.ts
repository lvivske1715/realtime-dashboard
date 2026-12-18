import { performance } from "node:perf_hooks";
import { loadConfig } from "./config";
import { createDatabase } from "./db/client";
import { loadRecentCandlePoints } from "./db/candle.queries";
import { loadInitialQuotes, loadInstrumentNames } from "./db/instrument.queries";
import { createMarket } from "./market";
import { startServer } from "./server";

const config = loadConfig();

const database = createDatabase(config.databaseUrl);
const loadStartedAt = performance.now();
const initialQuotes = await loadInitialQuotes(database.db);
console.log(
  `loaded ${initialQuotes.length} quotes in ${Math.round(performance.now() - loadStartedAt)} ms`,
);

const instrumentNames = await loadInstrumentNames(database.db);

const market = createMarket(initialQuotes, { quotesPerTick: config.quotesPerTick });
const server = await startServer(config.port, {
  market,
  tickIntervalMs: config.tickIntervalMs,
  loadCandlePoints: (symbol) => loadRecentCandlePoints(database.db, symbol),
  instrumentNames,
});
console.log(`server listening on :${server.port}`);

const shutdown = () => {
  server
    .close()
    .then(() => database.close())
    .finally(() => process.exit(0));
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
