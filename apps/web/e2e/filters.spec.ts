import { expect, test, type Page, type WebSocketRoute } from "@playwright/test";

const NOW = Date.now();

const QUOTES = [
  { symbol: "AAPL", price: 30, change: 1.5, volume: 1000, ts: NOW },
  { symbol: "BTC", price: 50, change: -2.1, volume: 5000, ts: NOW },
  { symbol: "BTCX", price: 70, change: 0.4, volume: 800, ts: NOW },
  { symbol: "ETH", price: 40, change: 3.2, volume: 4000, ts: NOW },
  { symbol: "MSFT", price: 20, change: 0, volume: 2000, ts: NOW },
];

const INSTRUMENT_NAMES = [
  { symbol: "AAPL", name: "Apple" },
  { symbol: "BTC", name: "Bitcoin" },
  { symbol: "BTCX", name: "Bitcoin Cash" },
  { symbol: "ETH", name: "Ethereum" },
  { symbol: "MSFT", name: "Microsoft" },
];

async function mockBackend(page: Page, onSocket?: (socket: WebSocketRoute) => void) {
  await page.routeWebSocket("**/ws", (socket) => {
    socket.send(JSON.stringify({ type: "snapshot", seq: 1, quotes: QUOTES }));
    onSocket?.(socket);
  });
  await page.route("**/api/instruments", (route) => route.fulfill({ json: INSTRUMENT_NAMES }));
  await page.route("**/api/market/overview", (route) =>
    route.fulfill({
      json: Array.from({ length: 30 }, (_, index) => ({
        ts: NOW - (30 - index) * 60_000,
        averageChange: (index % 7) / 10 - 0.3,
        advancers: 40 + (index % 5),
        decliners: 60 - (index % 5),
        instrumentCount: 100,
      })),
    }),
  );
  await page.route("**/api/candles/*", (route) =>
    route.fulfill({
      json: Array.from({ length: 30 }, (_, index) => {
        const open = 40 + ((index + 6) % 7);
        const close = 40 + (index % 7);
        return {
          ts: NOW - (30 - index) * 60_000,
          open,
          high: Math.max(open, close) + 0.5,
          low: Math.min(open, close) - 0.5,
          close,
        };
      }),
    }),
  );
}

function getRowSymbols(page: Page) {
  return page.locator("tbody tr th");
}

test("filters from the URL survive a page refresh", async ({ page }) => {
  await mockBackend(page);
  await page.goto("/?q=BTC&sort=price&dir=desc&sortMode=live&symbol=BTC");
  await page.reload();

  await expect(getRowSymbols(page)).toHaveText(["BTCX", "BTC"]);
  await expect(page.getByTestId("active-sort")).toHaveText("price desc");
  await expect(page.getByTestId("active-query")).toHaveText("BTC");
  await expect(
    page.getByRole("group", { name: "Row order" }).getByRole("button", { name: "Live" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("img", { name: /^Candlestick chart of BTC /u })).toBeVisible();
  await expect(page.locator("tbody tr[class*='bg-accent-soft'] th")).toHaveText("BTC");
});

test("invalid filters in the URL fall back to defaults", async ({ page }) => {
  await mockBackend(page);
  await page.goto("/?sort=nope&dir=sideways&sortMode=nope&symbol=not-a-symbol");

  await expect(getRowSymbols(page)).toHaveText(["AAPL", "BTC", "BTCX", "ETH", "MSFT"]);
  await expect(page.getByTestId("active-sort")).toHaveText("symbol asc");
  await expect(
    page.getByRole("group", { name: "Row order" }).getByRole("button", { name: "Live" }),
  ).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("img", { name: /^Candlestick chart of AAPL /u })).toBeVisible();
});

test("frozen order updates only after Re-sort", async ({ page }) => {
  let socketRoute: WebSocketRoute | null = null;
  await mockBackend(page, (socket) => {
    socketRoute = socket;
  });
  await page.goto("/?sort=price&dir=desc");

  await expect(getRowSymbols(page)).toHaveText(["BTCX", "BTC", "ETH", "AAPL", "MSFT"]);

  socketRoute!.send(
    JSON.stringify({
      type: "delta",
      seq: 2,
      quotes: [{ symbol: "MSFT", price: 99, change: 0, volume: 2000, ts: NOW + 1000 }],
    }),
  );

  await expect(page.locator("tbody tr[data-symbol='MSFT']")).toContainText("99.00");
  await expect(getRowSymbols(page)).toHaveText(["BTCX", "BTC", "ETH", "AAPL", "MSFT"]);

  await page.getByRole("button", { name: "Re-sort" }).click();
  await expect(getRowSymbols(page)).toHaveText(["MSFT", "BTCX", "BTC", "ETH", "AAPL"]);
});

test("instrument names appear after a failed request is retried", async ({ page }) => {
  await mockBackend(page);
  let shouldFailInstruments = true;
  await page.route("**/api/instruments", (route) =>
    shouldFailInstruments
      ? route.fulfill({ status: 500, json: { error: "internal_error" } })
      : route.fulfill({ json: INSTRUMENT_NAMES }),
  );
  await page.goto("/");

  const failureMessage = page.getByText(
    "Instrument names could not be loaded. Retrying automatically.",
  );
  await expect(failureMessage).toBeVisible();
  shouldFailInstruments = false;

  await expect(page.locator("tbody tr[data-symbol='AAPL']")).toContainText("Apple", {
    timeout: 15_000,
  });
  await expect(failureMessage).toBeHidden();
});
