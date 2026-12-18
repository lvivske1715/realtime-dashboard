import { defineConfig, devices } from "@playwright/test";

const WEB_PORT = 3300;
const SERVER_PORT = 4000;
export const LOAD_PROFILE = { tickIntervalMs: 100, quotesPerTick: 1000 };

const webUrl = `http://localhost:${WEB_PORT}`;
const serverUrl = `http://localhost:${SERVER_PORT}`;

export default defineConfig({
  testDir: "./perf",
  testMatch: "*.perf.ts",
  outputDir: "./perf/test-results",
  workers: 1,
  fullyParallel: false,
  reporter: "list",
  timeout: 60 * 60 * 1000,
  use: {
    baseURL: webUrl,
    headless: process.env.PERF_HEADLESS === "1",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "yarn build && yarn start",
      cwd: "../server",
      url: `${serverUrl}/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        SERVER_PORT: String(SERVER_PORT),
        TICK_INTERVAL_MS: String(LOAD_PROFILE.tickIntervalMs),
        QUOTES_PER_TICK: String(LOAD_PROFILE.quotesPerTick),
      },
    },
    {
      command: `yarn build && yarn next start --port ${WEB_PORT}`,
      url: webUrl,
      reuseExistingServer: false,
      timeout: 300_000,
      env: {
        API_URL: serverUrl,
        NEXT_PUBLIC_STREAM_URL: `ws://localhost:${SERVER_PORT}/ws`,
      },
    },
  ],
});
