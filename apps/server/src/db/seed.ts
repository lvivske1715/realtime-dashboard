import { performance } from "node:perf_hooks";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { PoolClient } from "pg";
import { from as copyFrom } from "pg-copy-streams";
import { loadConfig } from "../config";
import { createDatabase } from "./client";

const INSTRUMENT_COUNT = 100_000;
const CANDLES_PER_INSTRUMENT = 60;
const ROWS_PER_CHUNK = 5_000;
const RANDOM_SEED = 20261221;
const MILLISECONDS_PER_MINUTE = 60_000;
const SYMBOL_LENGTH = 4;
const LETTERS_IN_ALPHABET = 26;
const FIRST_LETTER_CODE = "A".charCodeAt(0);
const MIN_BASE_PRICE = 5;
const BASE_PRICE_RANGE = 495;
const MIN_VOLUME = 100_000;
const VOLUME_RANGE = 50_000_000;
const MAX_PRICE_STEP = 0.004;
const MAX_WICK = 0.002;

const BRAND_WORDS = [
  "Northwind",
  "Bluepeak",
  "Silverline",
  "Redwood",
  "Goldcrest",
  "Ironbridge",
  "Stonehaven",
  "Clearwater",
  "Brightfield",
  "Oakridge",
  "Highmark",
  "Riverbend",
  "Falconwood",
  "Sunrise",
  "Evergreen",
  "Lakeshore",
  "Crownpoint",
  "Westbrook",
  "Eastgate",
  "Southfield",
  "Pinecrest",
  "Maplewood",
  "Harborview",
  "Cedarpoint",
  "Ashford",
  "Thornton",
  "Bellmont",
  "Kingsway",
  "Rosewell",
  "Windmere",
  "Starlight",
  "Moonrise",
  "Foxglove",
  "Blackrock",
  "Whitecliff",
  "Greenvale",
  "Amberlight",
  "Coralbay",
  "Duskfield",
  "Elmstead",
  "Fairhaven",
  "Glenmore",
  "Hillcrest",
  "Ivorygate",
  "Juniper",
  "Kestrel",
  "Larkspur",
  "Meridian",
  "Nightingale",
  "Orchard",
];

const SECOND_WORDS = [
  "Capital",
  "Global",
  "United",
  "National",
  "Premier",
  "Allied",
  "Pacific",
  "Atlantic",
  "Continental",
  "Summit",
  "Pioneer",
  "Frontier",
  "Heritage",
  "Liberty",
  "Sterling",
  "Dynamic",
  "Strategic",
  "Integrated",
  "Advanced",
  "Applied",
  "General",
  "Standard",
  "Universal",
  "Prime",
  "Apex",
  "Vertex",
  "Zenith",
  "Horizon",
  "Vanguard",
  "Keystone",
  "Cornerstone",
  "Landmark",
  "Paramount",
  "Sovereign",
  "Crescent",
  "Radiant",
  "Nimbus",
  "Catalyst",
  "Momentum",
  "Odyssey",
  "Beacon",
  "Anchor",
  "Compass",
  "Lantern",
  "Harvest",
  "Fusion",
  "Quantum",
  "Nova",
  "Titan",
  "Atlas",
];

const SECTOR_WORDS = [
  "Energy",
  "Technologies",
  "Holdings",
  "Industries",
  "Logistics",
  "Pharmaceuticals",
  "Financial",
  "Materials",
  "Utilities",
  "Software",
  "Networks",
  "Systems",
  "Foods",
  "Retail",
  "Mining",
  "Aerospace",
  "Biotech",
  "Semiconductors",
  "Media",
  "Telecom",
  "Insurance",
  "Realty",
  "Motors",
  "Robotics",
  "Chemicals",
  "Healthcare",
  "Shipping",
  "Airlines",
  "Steel",
  "Paper",
  "Water",
  "Solar",
  "Wind Power",
  "Gas",
  "Oil",
  "Construction",
  "Education",
  "Entertainment",
  "Hospitality",
  "Agriculture",
];

function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function buildSymbol(instrumentIndex: number): string {
  let remaining = instrumentIndex;
  let symbol = "";
  for (let position = 0; position < SYMBOL_LENGTH; position += 1) {
    symbol = String.fromCharCode(FIRST_LETTER_CODE + (remaining % LETTERS_IN_ALPHABET)) + symbol;
    remaining = Math.floor(remaining / LETTERS_IN_ALPHABET);
  }
  return symbol;
}

function buildInstrumentName(instrumentIndex: number): string {
  const sector = SECTOR_WORDS[instrumentIndex % SECTOR_WORDS.length];
  const withoutSector = Math.floor(instrumentIndex / SECTOR_WORDS.length);
  const second = SECOND_WORDS[withoutSector % SECOND_WORDS.length];
  const brand = BRAND_WORDS[Math.floor(withoutSector / SECOND_WORDS.length) % BRAND_WORDS.length];
  return `${brand} ${second} ${sector}`;
}

function roundPrice(price: number): number {
  return Math.round(price * 10_000) / 10_000;
}

function createMarketRows(): {
  instrumentRows: () => Generator<string>;
  candleRows: () => Generator<string>;
} {
  const alignedNow = Math.floor(Date.now() / MILLISECONDS_PER_MINUTE) * MILLISECONDS_PER_MINUTE;
  const firstCandleTime = alignedNow - CANDLES_PER_INSTRUMENT * MILLISECONDS_PER_MINUTE;
  const candleTimestamps = Array.from({ length: CANDLES_PER_INSTRUMENT }, (_, minute) =>
    new Date(firstCandleTime + minute * MILLISECONDS_PER_MINUTE).toISOString(),
  );

  const randomInstruments = createRandom(RANDOM_SEED);
  const instruments = Array.from({ length: INSTRUMENT_COUNT }, (_, index) => ({
    symbol: buildSymbol(index),
    name: buildInstrumentName(index),
    basePrice: roundPrice(MIN_BASE_PRICE + randomInstruments() * BASE_PRICE_RANGE),
    volume: MIN_VOLUME + Math.floor(randomInstruments() * VOLUME_RANGE),
  }));

  function* instrumentRows() {
    for (const instrument of instruments) {
      yield `${instrument.symbol}\t${instrument.name}\t${instrument.basePrice}\t${instrument.volume}\n`;
    }
  }

  function* candleRows() {
    const random = createRandom(RANDOM_SEED + 1);
    for (const instrument of instruments) {
      let previousClose = instrument.basePrice;
      for (let minute = 0; minute < CANDLES_PER_INSTRUMENT; minute += 1) {
        const open = previousClose;
        const close = roundPrice(open * (1 + (random() * 2 - 1) * MAX_PRICE_STEP));
        const high = roundPrice(Math.max(open, close) * (1 + random() * MAX_WICK));
        const low = roundPrice(Math.min(open, close) * (1 - random() * MAX_WICK));
        yield `${instrument.symbol}\t${candleTimestamps[minute]}\t${open}\t${high}\t${low}\t${close}\n`;
        previousClose = close;
      }
    }
  }

  return { instrumentRows, candleRows };
}

async function copyRows(
  client: PoolClient,
  statement: string,
  rows: () => Generator<string>,
): Promise<void> {
  const copyStream = client.query(copyFrom(statement));
  const source = Readable.from(
    (function* () {
      let batch: string[] = [];
      for (const row of rows()) {
        batch.push(row);
        if (batch.length >= ROWS_PER_CHUNK) {
          yield batch.join("");
          batch = [];
        }
      }
      if (batch.length > 0) yield batch.join("");
    })(),
  );
  await pipeline(source, copyStream);
}

async function seedDatabase(): Promise<void> {
  const startedAt = performance.now();
  const { databaseUrl } = loadConfig();
  const { pool, close } = createDatabase(databaseUrl, 1);
  const { instrumentRows, candleRows } = createMarketRows();

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("TRUNCATE candles, instruments");
    await copyRows(
      client,
      "COPY instruments (symbol, name, base_price, volume) FROM STDIN",
      instrumentRows,
    );
    await copyRows(
      client,
      "COPY candles (symbol, ts, open, high, low, close) FROM STDIN",
      candleRows,
    );
    await client.query("COMMIT");
    await client.query("ANALYZE instruments, candles");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await close();
  }

  const elapsedSeconds = ((performance.now() - startedAt) / 1000).toFixed(1);
  console.log(
    `seeded ${INSTRUMENT_COUNT} instruments and ${INSTRUMENT_COUNT * CANDLES_PER_INSTRUMENT} candles in ${elapsedSeconds}s`,
  );
}

await seedDatabase();
