import { afterAll, beforeAll, describe, expect, it } from "vitest";
import WebSocket from "ws";
import type { DeltaMessage, SnapshotMessage, StreamMessage } from "@dash/shared";
import { createMarket } from "./market";
import { startServer, type AppServer } from "./server";

describe("server", () => {
  let server: AppServer;

  beforeAll(async () => {
    const market = createMarket(
      [
        { symbol: "AAAA", basePrice: 10, price: 10, volume: 1000 },
        { symbol: "AAAB", basePrice: 20, price: 20, volume: 2000 },
        { symbol: "AAAC", basePrice: 30, price: 30, volume: 3000 },
      ],
      { quotesPerTick: 2 },
    );
    server = await startServer(0, { market, tickIntervalMs: 20 });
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
