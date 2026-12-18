import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeltaMessage, Quote, SnapshotMessage } from "@dash/shared";
import { createPriceStreamClient, type SocketLike } from "./price-stream-client";

class FakeSocket implements SocketLike {
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  isClosed = false;

  close() {
    this.isClosed = true;
  }

  receive(message: SnapshotMessage | DeltaMessage) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
}

const quote: Quote = { symbol: "AAAA", price: 10, change: 0, volume: 1, ts: 1 };

describe("price stream client", () => {
  const sockets: FakeSocket[] = [];

  function startClient() {
    const onSnapshot = vi.fn();
    const onDelta = vi.fn();
    createPriceStreamClient({
      url: "ws://test",
      onStatus: vi.fn(),
      onSnapshot,
      onDelta,
      createSocket: () => {
        const socket = new FakeSocket();
        sockets.push(socket);
        return socket;
      },
    });
    return { onSnapshot, onDelta };
  }

  beforeEach(() => {
    vi.useFakeTimers();
    sockets.length = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("applies a delta that follows the snapshot in order", () => {
    const { onSnapshot, onDelta } = startClient();
    sockets[0]!.receive({ type: "snapshot", seq: 5, quotes: [quote] });
    sockets[0]!.receive({ type: "delta", seq: 6, quotes: [quote] });
    expect(onSnapshot).toHaveBeenCalledTimes(1);
    expect(onDelta).toHaveBeenCalledTimes(1);
  });

  it("closes the socket and reconnects when seq has a gap", () => {
    const { onDelta } = startClient();
    sockets[0]!.receive({ type: "snapshot", seq: 5, quotes: [quote] });
    sockets[0]!.receive({ type: "delta", seq: 7, quotes: [quote] });
    expect(onDelta).not.toHaveBeenCalled();
    expect(sockets[0]!.isClosed).toBe(true);
    vi.advanceTimersByTime(1_000);
    expect(sockets).toHaveLength(2);
  });
});
