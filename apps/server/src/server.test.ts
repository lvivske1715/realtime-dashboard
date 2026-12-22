import { afterAll, beforeAll, describe, expect, it } from "vitest";
import WebSocket from "ws";
import type { DeltaMessage, SnapshotMessage, StreamMessage } from "@dash/shared";
import { createMarket } from "./market";
import { startServer, type AppServer } from "./server";

describe("server", () => {
  let server: AppServer;
  let shouldFailMarketOverview = false;

  beforeAll(async () => {
    const market = createMarket(
      [
        { symbol: "AAAA", referencePrice: 10, price: 10, volume: 1000 },
        { symbol: "AAAB", referencePrice: 20, price: 20, volume: 2000 },
        { symbol: "AAAC", referencePrice: 30, price: 30, volume: 3000 },
      ],
      { quotesPerTick: 2 },
    );
    server = await startServer(0, {
      market,
      tickIntervalMs: 20,
      loadCandlePoints: async (symbol) =>
        symbol === "AAAA"
          ? [
              { ts: 1000, open: 10, high: 12, low: 9, close: 10 },
              { ts: 2000, open: 10, high: 12, low: 10, close: 11 },
            ]
          : symbol === "FAIL"
            ? Promise.reject(new Error("Failed query: SELECT secret"))
            : [],
      loadMarketOverview: async () => {
        if (shouldFailMarketOverview) throw new Error("Failed query: SELECT secret");
        return [{ ts: 1000, averageChange: 0.5, advancers: 2, decliners: 1, instrumentCount: 3 }];
      },
      instrumentNames: [{ symbol: "AAAA", name: "Alpha" }],
    });
  });

  afterAll(async () => {
    await server.close();
  });

  it("answers the health check", async () => {
    const res = await fetch(`http://localhost:${server.port}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  it("returns 404 for unknown HTTP routes", async () => {
    const res = await fetch(`http://localhost:${server.port}/missing`);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_found" });
  });

  it("returns candle points for a valid symbol", async () => {
    const res = await fetch(`http://localhost:${server.port}/candles/AAAA`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([
      { ts: 1000, open: 10, high: 12, low: 9, close: 10 },
      { ts: 2000, open: 10, high: 12, low: 10, close: 11 },
    ]);
  });

  it("rejects an invalid candle symbol with 400", async () => {
    const res = await fetch(`http://localhost:${server.port}/candles/bad-symbol`);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_symbol" });
  });

  it("hides internal errors behind a generic 500", async () => {
    const res = await fetch(`http://localhost:${server.port}/candles/FAIL`);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "internal_error" });
  });

  it("returns the market overview series from the loader", async () => {
    const res = await fetch(`http://localhost:${server.port}/market/overview`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([
      { ts: 1000, averageChange: 0.5, advancers: 2, decliners: 1, instrumentCount: 3 },
    ]);
  });

  it("hides market overview loader failures behind a generic 500", async () => {
    shouldFailMarketOverview = true;
    const res = await fetch(`http://localhost:${server.port}/market/overview`);
    shouldFailMarketOverview = false;
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "internal_error" });
  });

  it("sends a snapshot and then a delta with the next seq", async () => {
    const socket = new WebSocket(`ws://localhost:${server.port}/ws`);
    const messages = await new Promise<StreamMessage[]>((resolve, reject) => {
      const received: StreamMessage[] = [];
      socket.on("message", (raw) => {
        received.push(JSON.parse(String(raw)) as StreamMessage);
        if (received.length === 2) resolve(received);
      });
      socket.once("error", reject);
    });
    socket.close();
    const [snapshot, delta] = messages as [SnapshotMessage, DeltaMessage];
    expect(snapshot.type).toBe("snapshot");
    expect(snapshot.quotes).toHaveLength(3);
    expect(delta.type).toBe("delta");
    expect(delta.seq).toBe(snapshot.seq + 1);
    const snapshotSymbols = snapshot.quotes.map((quote) => quote.symbol);
    for (const quote of delta.quotes) expect(snapshotSymbols).toContain(quote.symbol);
  });

  it("closes the socket when a client sends a message", async () => {
    const socket = new WebSocket(`ws://localhost:${server.port}/ws`);
    const closeCode = await new Promise<number>((resolve) => {
      socket.once("open", () => socket.send("hello"));
      socket.once("close", (code) => resolve(code));
    });
    expect(closeCode).toBe(1008);
  });

  it("rejects WebSocket upgrades on unknown paths", async () => {
    const socket = new WebSocket(`ws://localhost:${server.port}/unknown`);
    const failed = await new Promise<boolean>((resolve) => {
      socket.once("open", () => resolve(false));
      socket.once("error", () => resolve(true));
    });
    expect(failed).toBe(true);
  });
});
