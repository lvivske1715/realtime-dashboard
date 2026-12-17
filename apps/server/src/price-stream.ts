import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocket, WebSocketServer } from "ws";
import type { Market } from "./market";

const CLOSE_GOING_AWAY = 1001;
const CLOSE_POLICY_VIOLATION = 1008;
const CLOSE_TRY_AGAIN_LATER = 1013;

export type PriceStreamOptions = {
  market: Market;
  tickIntervalMs: number;
  maxBufferedBytes?: number;
  heartbeatMs?: number;
  maxPayloadBytes?: number;
  shutdownGraceMs?: number;
};

export type PriceStream = {
  handleUpgrade: (req: IncomingMessage, socket: Duplex, head: Buffer) => void;
  close: () => Promise<void>;
};

export function createPriceStream(options: PriceStreamOptions): PriceStream {
  const {
    market,
    tickIntervalMs,
    maxBufferedBytes = 32 * 1024 * 1024,
    heartbeatMs = 30_000,
    maxPayloadBytes = 4 * 1024,
    shutdownGraceMs = 1_000,
  } = options;

  const wss = new WebSocketServer({ noServer: true, maxPayload: maxPayloadBytes });
  const alive = new WeakMap<WebSocket, boolean>();

  wss.on("connection", (ws: WebSocket) => {
    alive.set(ws, true);
    ws.on("pong", () => alive.set(ws, true));
    ws.on("message", () => ws.close(CLOSE_POLICY_VIOLATION, "client messages are not accepted"));
    ws.on("error", () => ws.terminate());

    ws.send(JSON.stringify(market.getSnapshot()));
  });

  const ticker = setInterval(() => {
    const payload = JSON.stringify(market.tick());
    for (const ws of wss.clients) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      if (ws.bufferedAmount > maxBufferedBytes) {
        ws.close(CLOSE_TRY_AGAIN_LATER, "client is too slow");
        continue;
      }
      ws.send(payload);
    }
  }, tickIntervalMs);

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

  return {
    handleUpgrade: (req, socket, head) => {
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
    },
    close: async () => {
      clearInterval(ticker);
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
    },
  };
}
