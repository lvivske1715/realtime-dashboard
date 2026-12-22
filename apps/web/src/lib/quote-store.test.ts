import { describe, expect, it, vi } from "vitest";
import type { Quote } from "@dash/shared";
import { createQuoteStore } from "./quote-store";

function makeQuote(symbol: string, price: number): Quote {
  return { symbol, price, change: 0, volume: 1, ts: 1 };
}

function startStore() {
  const frames: (() => void)[] = [];
  const store = createQuoteStore({ requestFrame: (callback) => frames.push(callback) });
  const runFrame = () => frames.splice(0).forEach((callback) => callback());
  return { store, frames, runFrame };
}

describe("quote store", () => {
  it("flushes deltas once per frame and notifies only changed symbols", () => {
    const { store, frames, runFrame } = startStore();
    store.applySnapshot({
      type: "snapshot",
      seq: 1,
      quotes: [makeQuote("AAA", 10), makeQuote("BBB", 20)],
    });
    const onGeneral = vi.fn();
    const onChanged = vi.fn();
    const onUnchanged = vi.fn();
    store.subscribe(onGeneral);
    store.subscribeToSymbol("AAA", onChanged);
    store.subscribeToSymbol("BBB", onUnchanged);

    store.applyDelta({ type: "delta", seq: 2, quotes: [makeQuote("AAA", 11)] });
    store.applyDelta({ type: "delta", seq: 3, quotes: [makeQuote("AAA", 12)] });
    expect(frames).toHaveLength(1);
    expect(onGeneral).not.toHaveBeenCalled();

    runFrame();
    expect(onGeneral).toHaveBeenCalledTimes(1);
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(onUnchanged).not.toHaveBeenCalled();
    expect(store.getState().seq).toBe(3);
    expect(store.getQuote("AAA")?.price).toBe(12);
    expect(store.getTicks().symbol).toBe("AAA");
    expect(store.getTicks().points.map((tick) => tick.price)).toEqual([11, 12]);
  });

  it("ignores unknown symbols and deltas that arrive before a snapshot", () => {
    const { store, frames } = startStore();
    const onGeneral = vi.fn();
    store.subscribe(onGeneral);

    store.applyDelta({ type: "delta", seq: 1, quotes: [makeQuote("AAA", 11)] });
    store.applySnapshot({ type: "snapshot", seq: 2, quotes: [makeQuote("AAA", 10)] });
    onGeneral.mockClear();
    store.applyDelta({ type: "delta", seq: 3, quotes: [makeQuote("ZZZ", 5)] });

    expect(frames).toHaveLength(0);
    expect(onGeneral).not.toHaveBeenCalled();
    expect(store.getState().seq).toBe(2);
    expect(store.getQuote("ZZZ")).toBeUndefined();
  });
});
