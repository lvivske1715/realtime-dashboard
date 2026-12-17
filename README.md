# Real-time big data dashboard

Real-time market dashboard: price stream over WebSockets, live charts and a virtualized table for 100k rows. Filters live in the URL and survive a page refresh.

## Stack

| Part              | Tech                                                                     |
| ----------------- | ------------------------------------------------------------------------ |
| `apps/web`        | Frontend: Next.js (App Router), React                                    |
| `apps/server`     | Backend: Node.js, Fastify, `ws` price stream, PostgreSQL through Drizzle |
| `packages/shared` | Stream message types                                                     |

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

| Service       | URL                          |
| ------------- | ---------------------------- |
| Dashboard     | http://localhost:3200        |
| Server health | http://localhost:4000/health |
| Price stream  | ws://localhost:4000/ws       |
| PostgreSQL    | localhost:54329              |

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
| `yarn db:up` / `yarn db:down`       | Starts or stops PostgreSQL in Docker                           |
| `yarn db:generate`                  | Generates a SQL migration from changes in the schema           |
| `yarn db:migrate`                   | Applies pending migrations                                     |
| `yarn db:seed`                      | Fills the database with 100k instruments and 6M candles        |
| `yarn db:studio`                    | Opens Drizzle Studio for the local database                    |

## Database

The schema lives in `apps/server/src/db/schema.ts`

`yarn db:seed` clears both tables and loads 100,000 instruments (symbols `AAAA` to `FRYD`, with unique generated names) with 60 one-minute candles each, 6,000,000 candle rows in total, through `COPY`. The data is deterministic apart from candle timestamps (the last 60 whole minutes). It takes about 90 seconds on a local machine and can be rerun.

After changing the schema, run `yarn db:generate` and commit the new file in `apps/server/migrations`, then `yarn db:migrate`. Drizzle has no down migrations: to undo a change, edit the schema and generate a new migration.

Regular queries go through the typed Drizzle client from `createDatabase` in `apps/server/src/db/client.ts`. Bulk writes and heavy aggregations use raw SQL (`sql` template or `COPY` on the same `pg` pool).

## Stream protocol

On connect the server sends a `snapshot` with the current quotes and a sequence number `seq`. Message types are in `packages/shared/src/messages.ts`.

The server pings every 30 s and drops clients that miss a pong. Clients may not send messages yet: any incoming message closes the socket with `1008`, frames over 4 KB with `1009`. On shutdown clients get `1001`.

## URL filters

Supported query params: `q`, `sort` (`symbol`, `price`, `change`, `volume`), `dir` (`asc`, `desc`). Invalid values fall back to defaults. Parsing is in `apps/web/src/lib/filters.ts`.

## Performance

Measurements before and after optimization will go here.

| Metric                         | Before | After |
| ------------------------------ | ------ | ----- |
| Scroll FPS (avg / min)         |        |       |
| Long tasks over 50 ms per 10 s |        |       |
| React commits per second       |        |       |
| JS heap                        |        |       |
| DOM nodes in table             |        |       |
| Time to first data             |        |       |

Load profile and machine specs will be listed with the results.
