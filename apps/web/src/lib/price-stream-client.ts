import type { DeltaMessage, SnapshotMessage, StreamMessage } from "@dash/shared";
import {
  BASE_RECONNECT_DELAY_MS,
  MAX_RECONNECT_DELAY_MS,
  STABLE_CONNECTION_MS,
} from "../constants/price-stream-client.constants";

export type StreamState = "connecting" | "open" | "reconnecting" | "closed";

export type StreamStatus = {
  state: StreamState;
  nextAttemptAt: number | null;
};

export type SocketLike = {
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: (() => void) | null;
  onerror: (() => void) | null;
  close: () => void;
};

export type PriceStreamClientOptions = {
  url: string;
  onStatus: (status: StreamStatus) => void;
  onSnapshot: (message: SnapshotMessage) => void;
  onDelta: (message: DeltaMessage) => void;
  createSocket?: (url: string) => SocketLike;
};

export type PriceStreamClient = {
  close: () => void;
};

export function getReconnectDelayMs(attempt: number): number {
  return (
    Math.min(MAX_RECONNECT_DELAY_MS, BASE_RECONNECT_DELAY_MS * 2 ** attempt) *
    (0.5 + Math.random() / 2)
  );
}

export function parseStreamMessage(raw: unknown): StreamMessage | null {
  if (typeof raw !== "string") return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const message = parsed as Partial<StreamMessage>;
  if (message.type !== "snapshot" && message.type !== "delta") return null;
  if (typeof message.seq !== "number" || !Number.isFinite(message.seq)) return null;
  if (!Array.isArray(message.quotes)) return null;
  return message as StreamMessage;
}

export function createPriceStreamClient(options: PriceStreamClientOptions): PriceStreamClient {
  const {
    url,
    onStatus,
    onSnapshot,
    onDelta,
    createSocket = (socketUrl) => new WebSocket(socketUrl) as SocketLike,
  } = options;

  let socket: SocketLike | null = null;
  let attempt = 0;
  let lastSeq: number | null = null;
  let isDisposed = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  let stableTimer: ReturnType<typeof setTimeout> | undefined;

  function detach(target: SocketLike) {
    target.onopen = null;
    target.onmessage = null;
    target.onclose = null;
    target.onerror = null;
  }

  function scheduleReconnect() {
    clearTimeout(stableTimer);
    socket = null;
    lastSeq = null;
    if (isDisposed) return;
    const delayMs = getReconnectDelayMs(attempt);
    attempt += 1;
    onStatus({ state: "reconnecting", nextAttemptAt: Date.now() + delayMs });
    reconnectTimer = setTimeout(connect, delayMs);
  }

  function dropSocket(target: SocketLike) {
    detach(target);
    target.close();
    scheduleReconnect();
  }

  function connect() {
    if (isDisposed) return;
    lastSeq = null;
    onStatus({ state: "connecting", nextAttemptAt: null });
    const current = createSocket(url);
    socket = current;

    current.onopen = () => {
      onStatus({ state: "open", nextAttemptAt: null });
      stableTimer = setTimeout(() => {
        attempt = 0;
      }, STABLE_CONNECTION_MS);
    };

    current.onmessage = (event) => {
      const message = parseStreamMessage(event.data);
      if (!message) return;
      if (message.type === "snapshot") {
        lastSeq = message.seq;
        onSnapshot(message);
        return;
      }
      if (lastSeq === null) return;
      if (message.seq !== lastSeq + 1) {
        dropSocket(current);
        return;
      }
      lastSeq = message.seq;
      onDelta(message);
    };

    current.onclose = () => scheduleReconnect();
    current.onerror = () => current.close();
  }

  connect();

  return {
    close: () => {
      isDisposed = true;
      clearTimeout(reconnectTimer);
      clearTimeout(stableTimer);
      if (socket) {
        detach(socket);
        socket.close();
        socket = null;
      }
      onStatus({ state: "closed", nextAttemptAt: null });
    },
  };
}
