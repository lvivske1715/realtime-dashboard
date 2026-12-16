import Fastify from "fastify";
import type { AddressInfo } from "node:net";
import type { Duplex } from "node:stream";
import { WebSocket, WebSocketServer } from "ws";
import type { SnapshotMessage } from "@dash/shared";

const WS_PATH = "/ws";
const CLOSE_GOING_AWAY = 1001;
const CLOSE_POLICY_VIOLATION = 1008;

export type ServerOptions = {
  heartbeatMs?: number;
  maxPayloadBytes?: number;
  shutdownGraceMs?: number;
};

export type AppServer = {
  port: number;
  close: () => Promise<void>;
};

function rejectUpgrade(socket: Duplex, status: string) {
  socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
  socket.destroy();
}

export async function startServer(port: number, options: ServerOptions = {}): Promise<AppServer> {
  const { heartbeatMs = 30_000, maxPayloadBytes = 4 * 1024, shutdownGraceMs = 1_000 } = options;

  const app = Fastify();
  app.get("/health", async () => ({ status: "ok" }));
  app.setNotFoundHandler(async (_req, reply) => reply.code(404).send({ error: "not_found" }));

  const wss = new WebSocketServer({ noServer: true, maxPayload: maxPayloadBytes });
  const alive = new WeakMap<WebSocket, boolean>();

  app.server.on("upgrade", (req, socket, head) => {
    const { pathname } = new URL(req.url ?? "", "http://localhost");
    if (pathname !== WS_PATH) {
      rejectUpgrade(socket, "404 Not Found");
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
  });

  wss.on("connection", (ws: WebSocket) => {
    alive.set(ws, true);
    ws.on("pong", () => alive.set(ws, true));
    ws.on("message", () => ws.close(CLOSE_POLICY_VIOLATION, "client messages are not accepted"));
    ws.on("error", () => ws.terminate());

    const snapshot: SnapshotMessage = { type: "snapshot", seq: 0, quotes: [] };
    ws.send(JSON.stringify(snapshot));
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.get(ws)) {
        ws.terminate();
        continue;
      }
      alive.set(ws, false);
      ws.ping();
    }
  }, heartbeatMs);

  await app.listen({ port, host: "::" });

  return {
    port: (app.server.address() as AddressInfo).port,
    close: async () => {
      clearInterval(heartbeat);
      const closing = [...wss.clients].map(
        (ws) =>
          new Promise<void>((resolve) => {
            const timer = setTimeout(() => {
              ws.terminate();
              resolve();
            }, shutdownGraceMs);
            ws.once("close", () => {
              clearTimeout(timer);
              resolve();
            });
            ws.close(CLOSE_GOING_AWAY, "server shutting down");
          }),
      );
      await Promise.all(closing);
      await new Promise<void>((resolve, reject) =>
        wss.close((err) => (err ? reject(err) : resolve())),
      );
      await app.close();
    },
  };
}
