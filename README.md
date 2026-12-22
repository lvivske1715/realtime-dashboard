# Real-time big data dashboard

A live market dashboard, like the ones traders use. Prices change on screen every moment, and you can search, sort and scroll through 100,000 instruments without the page freezing.

Click any instrument to see its price chart for the last hour. Other panels show the biggest gainers and losers and how the whole market is moving.

Table filters, sorting and the selected symbol live in the URL and survive a page refresh.

## Demo

[![Market dashboard with live charts, the quotes table and the top 10 gainers](docs/recordings/dashboard-demo.png)](docs/recordings/dashboard-demo.mp4)

## What the charts show

- **Price chart**: how the price of the selected instrument moved over the last hour. Each candle is one minute: green means the price went up during that minute, red means it went down, and the thin lines show the highest and lowest price. The blue and orange lines are the average price over the last 7 and 25 minutes. They smooth out the noise, so the overall direction is easier to see.
- **Change distribution**: how many instruments rose or fell, and by how much. Each bar counts the instruments whose change falls into the same 0.5% step; the outer bars collect everything beyond ±6%. A marker shows where the selected instrument stands compared with the rest.
- **Market index**: the average change of all 100,000 instruments as one line. It answers "is the market as a whole going up or down?".
- **Market breadth**: the share of instruments that are up and the share that are down. It shows whether most of the market is moving or only a few instruments pull the average.
- **Top 10 gainers and losers**: the instruments that rose and fell the most. Click one to open its price chart.

## Stack

| Part              | Tech                                                                     |
| ----------------- | ------------------------------------------------------------------------ |
| `apps/web`        | Frontend: Next.js (App Router), React                                    |
| `apps/server`     | Backend: Node.js, Fastify, `ws` price stream, PostgreSQL through Drizzle |
| `packages/shared` | Stream message types and the market helper shared by server and web      |

## Requirements

- Node.js 22 (`nvm use` reads `.nvmrc`)
- Yarn 4 through Corepack: `corepack enable`
- Docker

## Getting started

```bash
corepack enable
yarn install
cp .env.example .env
yarn db:up
yarn db:migrate
yarn db:seed
yarn dev
```

## Scripts

| Command                             | What it does                                                   |
| ----------------------------------- | -------------------------------------------------------------- |
| `yarn dev`                          | Runs web and server in watch mode                              |
| `yarn build`                        | Builds web and server                                          |
| `yarn start`                        | Runs the built web and server                                  |
| `yarn typecheck`                    | Type-checks every workspace                                    |
| `yarn lint`                         | ESLint                                                         |
| `yarn format` / `yarn format:check` | Prettier                                                       |
| `yarn test`                         | Unit and integration tests (Vitest)                            |
| `yarn test:e2e`                     | Browser tests (Playwright), starts its own server on port 3400 |
| `yarn perf`                         | Performance run, see [Performance](#performance)               |
| `yarn db:up` / `yarn db:down`       | Starts or stops PostgreSQL in Docker                           |
| `yarn db:generate`                  | Generates a SQL migration from changes in the schema           |
| `yarn db:migrate`                   | Applies pending migrations                                     |
| `yarn db:seed`                      | Fills the database with 100k instruments and 6M candles        |
| `yarn db:studio`                    | Opens Drizzle Studio for the local database                    |

## Database

The schema lives in `apps/server/src/db/schema.ts`.

`yarn db:seed` clears both tables and loads 100,000 instruments (symbols `AAAA` to `FRYD`, with unique generated names) with 60 one-minute candles each, 6,000,000 candle rows in total, through `COPY`. The data is deterministic apart from candle timestamps (the last 60 whole minutes). It takes about 90 seconds on a local machine and can be rerun.

After changing the schema, run `yarn db:generate` and commit the new file in `apps/server/migrations`, then `yarn db:migrate`. Drizzle has no down migrations: to undo a change, edit the schema and generate a new migration.

Regular queries go through the typed Drizzle client from `createDatabase` in `apps/server/src/db/client.ts`. Bulk writes and heavy aggregations use raw SQL (`sql` template or `COPY` on the same `pg` pool).

## How live updates work

The browser keeps one WebSocket connection open, and the server pushes new prices through it:

1. **Full picture first.** Right after connecting, the browser gets a `snapshot`: the current quotes of all 100,000 instruments.
2. **Then only the changes.** Every 100 ms the server sends a `delta` with the 1,000 quotes that have just changed, so the full list is never sent again on the same connection.
3. **Nothing gets lost unnoticed.** Every `delta` has a sequence number, `seq`, that grows by one. If the browser sees a gap, it reconnects and starts again from a fresh `snapshot`.

Both the interval and the number of quotes can be changed, see [Configuration](#configuration). Messages are JSON; their types are in `packages/shared/src/stream-message.types.ts`.

### What the numbers mean

- `price` is simulated: every update moves it up or down by a small random step. After a restart, prices continue from the last saved candle.
- `change` is the difference in percent between the current price and a starting price. The starting price is taken once, when the server starts, from the instrument's first candle of the previous hour. It stays the same until the next restart, so `change` is not a rolling "last hour" value.

## REST API

| Endpoint               | Returns                                                                                   |
| ---------------------- | ----------------------------------------------------------------------------------------- |
| `GET /instruments`     | Symbol and name of every instrument                                                       |
| `GET /candles/:symbol` | One-minute candles of the last hour, including the current minute                         |
| `GET /market/overview` | Per minute of the last hour: `averageChange`, `advancers`, `decliners`, `instrumentCount` |

## Configuration

Copy `.env.example` to `.env` in the repository root; the server and the web app both read it. Restart after a change, and rebuild the web app for production, because `NEXT_PUBLIC_STREAM_URL` and `API_URL` are fixed at build time. If you change `SERVER_PORT`, update both of them too. Variables:

| Variable                                            | Default                  | Used by                             |
| --------------------------------------------------- | ------------------------ | ----------------------------------- |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | `dash`                   | Docker Compose                      |
| `POSTGRES_PORT`                                     | `54329`                  | Docker Compose                      |
| `DATABASE_URL`                                      | local `dash` database    | Server, migrations, seed            |
| `SERVER_PORT`                                       | `4000`                   | Server                              |
| `TICK_INTERVAL_MS`                                  | `100`                    | Server: time between deltas         |
| `QUOTES_PER_TICK`                                   | `1000`                   | Server: quotes changed per delta    |
| `CANDLE_RETENTION_HOURS`                            | `3`                      | Server: how long candles are kept   |
| `NEXT_PUBLIC_STREAM_URL`                            | `ws://localhost:4000/ws` | Web: WebSocket URL                  |
| `API_URL`                                           | `http://localhost:4000`  | Web: target of the `/api/*` rewrite |

## URL filters

Supported query params: `q`, `sort` (`symbol`, `price`, `change`, `volume`), `dir` (`asc`, `desc`), `sortMode` (`live`, `freeze`), `symbol` (the selected instrument). Invalid values fall back to defaults. Parsing is in `apps/web/src/lib/filters.ts`.

## Project structure

```text
apps/server/src
  main.ts            startup: config, database, market, candle cleanup
  server.ts          Fastify app, routes, WebSocket upgrade
  price-stream.ts    WebSocket stream: snapshot, deltas, heartbeat, backpressure
  market.ts          in-memory prices, minute candles, per-minute market point
  market-history.ts  unsaved candles, write retries, market overview series
  routes/            *.routes.ts: health, instruments, candles, market overview
  db/                schema.ts, client.ts, <table>.queries.ts, seed.ts
apps/web/src
  components/        Dashboard, PriceChart, ChangeHistogram, MarketOverviewCharts,
                     QuotesTable, FilterBar, TopMovers
  hooks/             price stream, URL filters, market overview, element width
  lib/               quote store (rAF batching), stream client, top-movers,
                     live-candles, filters, chart theme, formatting
  constants/         constants and shared class names per feature
apps/web/e2e         Playwright tests (backend mocked)
apps/web/perf        performance run and its results
packages/shared/src  stream message types, candle and overview types, market helper
```

## Chart rendering

The price chart, the market index and the market breadth charts use [Lightweight Charts](https://github.com/tradingview/lightweight-charts) by TradingView, licensed under Apache 2.0. The library draws on canvas and handles redrawing; live data is appended with `series.update`. The in-chart TradingView logo is turned off because the dashboard is not deployed publicly; the library is credited here instead. The change histogram is plain SVG: it has 24 bins, so it is not a bottleneck.

## Performance

Run with `PERF_LABEL=after yarn perf`. It builds and starts the server and the web app in production mode (web on port 3300, server on port 4000, both must be free), so PostgreSQL has to be running and seeded. The run opens headed Chromium and writes `apps/web/perf/results/<PERF_LABEL>.json`. Optional variables: `PERF_RUNS` (default 5), `PERF_HEADLESS=1`, `PERF_CPU_THROTTLE` (default 1, no throttling) and `PERF_TRACE_DIR` (saves Chromium traces).

Each scenario is run once as a warmup and then five times; the table shows medians. Load: the server ticks every 100 ms with 1,000 changed quotes, which is 10,000 quotes per second, over 100,000 instruments. The scenarios are:

- Load: time until the first data and until the first table rows are on screen.
- Stream: 10 seconds of live updates with the page idle, after 2 seconds of settling.
- Scroll: the quotes table is scrolled 20,000 px at 2,000 px/s, which is 10 seconds, while the stream keeps running.

| Metric                                           | Before         | After    |
| ------------------------------------------------ | -------------- | -------- |
| Time to first data                               | 210 ms         | 224 ms   |
| Time to first table rows                         | 5,069 ms       | 315 ms   |
| Long tasks per 10 s of stream (count / blocking) | 14 / 7,467 ms  | 0 / 0 ms |
| Script time per 10 s of stream                   | 3.42 s         | 1.13 s   |
| Scroll: rAF FPS                                  | 0.97           | 59.8     |
| Scroll: missed rAF frames                        | 24             | 1        |
| Scroll: all frames dropped or partial            | 89.5 %         | 6.1 %    |
| Scroll: long tasks (count / blocking)            | 38 / 23,172 ms | 0 / 0 ms |
| JS heap after scroll and GC                      | 375.0 MB       | 29.7 MB  |
| DOM nodes after scroll                           | 1,400,523      | 1,220    |
| React commits per 10 s of stream                 | 7              | 109      |
| React commits during scroll                      | 13             | 631      |

Machine: Apple M1, 8 cores, 16 GB, macOS (Darwin 24.6.0), Chrome 160.0.8195.19, display refresh 59.9 Hz, headed mode, no CPU throttling.

React commits go up after the change, and that is expected. Before, a delta re-rendered the whole table in one huge commit that blocked the main thread for seconds. After, a commit re-renders the dashboard panels and the visible rows whose quotes changed, at most once per frame, and changes only a small part of the DOM.

What made it faster:

- **Only visible rows are drawn**: a few dozen instead of all 100,000 (TanStack Virtual).
- **Only changed rows are updated**: each row listens to its own instrument (`useSyncExternalStore`).
- **Updates are grouped**: new prices are shown together, at most once per screen frame (`requestAnimationFrame`).
- **Sorting runs less often**: on request, or every 3 seconds in Live mode with a pause while you scroll.
- **Charts are cheaper**: the price chart is drawn on canvas (Lightweight Charts), and the histogram finds its median without sorting all values (quickselect).

Notes on reading the numbers:

- "All frames dropped or partial during smooth scroll" stays at 100 % in both runs and says nothing about a virtualized list. In the After run all the affected frames are partial and none are dropped (Before, a median of 122 were dropped): the compositor scrolls immediately and the new virtual rows are painted one frame later. For this reason rAF FPS and the share over all frames are the headline numbers.
- Before, the time to first rows was bimodal: about 1.1 s in one run and about 5.1 s in the other four. After, it is stable between 290 and 322 ms.
- `apps/web/perf/results/after-virtualization.json` is an intermediate measurement taken after virtualization only. The final After also includes the top-10 cards and the market charts, which cost about 0.2 s of script per 10 s of stream and about 2 MB of heap compared with virtualization alone.
