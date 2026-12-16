import { afterAll, beforeAll, describe, expect, it } from "vitest";
import WebSocket from "ws";
import type { SnapshotMessage } from "@dash/shared";
import { startServer, type AppServer } from "./server";

describe("server", () => {
  let server: AppServer;

  beforeAll(async () => {
    server = await startServer(0);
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

  it("sends a snapshot to a new WebSocket client", async () => {
    const socket = new WebSocket(`ws://localhost:${server.port}/ws`);
    const message = await new Promise<SnapshotMessage>((resolve, reject) => {
      socket.once("message", (data) => resolve(JSON.parse(String(data)) as SnapshotMessage));
      socket.once("error", reject);
    });
    socket.close();
    expect(message).toMatchObject({ type: "snapshot", seq: 0 });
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
