import { expect, test, type Page, type WebSocketRoute } from "@playwright/test";

const NOW = Date.now();
const QUOTE_COUNT = 100_000;

const QUOTES = Array.from({ length: QUOTE_COUNT }, (_, index) => ({
  symbol: `S${String(index).padStart(6, "0")}`,
  price: 10 + (index % 90),
  change: ((index % 200) - 100) / 10,
  volume: 1000 + index,
  ts: NOW,
}));

async function mockBackend(page: Page, onSocket: (socket: WebSocketRoute) => void) {
  await page.routeWebSocket("**/ws", (socket) => {
    socket.send(JSON.stringify({ type: "snapshot", seq: 1, quotes: QUOTES }));
    onSocket(socket);
  });
  await page.route("**/api/instruments", (route) =>
    route.fulfill({
      json: QUOTES.map((quote) => ({ symbol: quote.symbol, name: `Instrument ${quote.symbol}` })),
    }),
  );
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
  await page.route("**/api/candles/*", (route) => route.fulfill({ json: [] }));
}

function getRow(page: Page, symbol: string) {
  return page.locator(`tbody tr[data-symbol='${symbol}']`);
}

test("renders only visible rows of a 100k snapshot and applies deltas to them", async ({
  page,
}) => {
  let socketRoute: WebSocketRoute | null = null;
  await mockBackend(page, (socket) => {
    socketRoute = socket;
  });
  await page.goto("/");

  await expect(getRow(page, "S000000")).toContainText("10.00");
  const renderedRowCount = await page.locator("tbody tr").count();
  expect(renderedRowCount).toBeGreaterThan(0);
  expect(renderedRowCount).toBeLessThan(100);

  socketRoute!.send(
    JSON.stringify({
      type: "delta",
      seq: 2,
      quotes: [{ ...QUOTES[0], price: 77.77, ts: NOW + 1000 }],
    }),
  );
  await expect(getRow(page, "S000000")).toContainText("77.77");
});

test("a delta with a gap in seq is not applied", async ({ page }) => {
  let socketRoute: WebSocketRoute | null = null;
  await mockBackend(page, (socket) => {
    socketRoute = socket;
  });
  await page.goto("/");

  await expect(getRow(page, "S000000")).toContainText("10.00");

  socketRoute!.send(
    JSON.stringify({
      type: "delta",
      seq: 5,
      quotes: [{ ...QUOTES[0], price: 88.88, ts: NOW + 1000 }],
    }),
  );
  await expect(page.getByTestId("stream-status")).toContainText("Reconnecting");
  await expect(getRow(page, "S000000")).toContainText("10.00");
  await expect(getRow(page, "S000000")).not.toContainText("88.88");
});
