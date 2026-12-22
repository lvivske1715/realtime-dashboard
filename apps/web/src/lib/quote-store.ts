import type { DeltaMessage, Quote, SnapshotMessage } from "@dash/shared";
import { MAX_LIVE_TICKS } from "../constants/quote-store.constants";
import { buildTopMovers, EMPTY_TOP_MOVERS, updateTopMovers, type TopMovers } from "./top-movers";

export type LiveTick = {
  ts: number;
  price: number;
};

export type SymbolTicks = {
  symbol: string | null;
  points: LiveTick[];
};

const NO_TICKS: SymbolTicks = { symbol: null, points: [] };

export type QuoteStoreState = {
  seq: number | null;
  quotes: Quote[];
  snapshotId: number;
};

export type QuoteStoreOptions = {
  requestFrame?: (callback: () => void) => unknown;
};

type Listener = () => void;

export type QuoteStore = ReturnType<typeof createQuoteStore>;

export function createQuoteStore({
  requestFrame = (callback) => requestAnimationFrame(callback),
}: QuoteStoreOptions = {}) {
  let state: QuoteStoreState = { seq: null, quotes: [], snapshotId: 0 };
  let indexBySymbol = new Map<string, number>();
  let defaultSymbol: string | null = null;
  let pickedSymbol: string | null = null;

  const pendingQuotes = new Map<string, Quote>();
  let pendingSeq = 0;
  let isFlushScheduled = false;

  let tickSymbol: string | null = null;
  let tickPoints: LiveTick[] = [];
  let publishedTicks: SymbolTicks = NO_TICKS;
  let hasPendingTicks = false;

  let topMovers: TopMovers = EMPTY_TOP_MOVERS;

  const listeners = new Set<Listener>();
  const listenersBySymbol = new Map<string, Set<Listener>>();

  function addSymbolListener(symbol: string, listener: Listener) {
    let group = listenersBySymbol.get(symbol);
    if (!group) {
      group = new Set();
      listenersBySymbol.set(symbol, group);
    }
    group.add(listener);
    return () => {
      group.delete(listener);
      if (group.size === 0) listenersBySymbol.delete(symbol);
    };
  }

  function notifyGeneral() {
    for (const listener of listeners) listener();
  }

  function notifySymbols(symbols: Iterable<string>) {
    for (const symbol of symbols) {
      const group = listenersBySymbol.get(symbol);
      if (group) for (const listener of group) listener();
    }
  }

  function resolveTrackedSymbol(): string | null {
    return pickedSymbol && indexBySymbol.has(pickedSymbol) ? pickedSymbol : defaultSymbol;
  }

  function resetTicks(symbol: string | null) {
    tickSymbol = symbol;
    tickPoints = [];
    hasPendingTicks = false;
    publishedTicks = NO_TICKS;
  }

  function collectTick(message: DeltaMessage) {
    const symbol = resolveTrackedSymbol();
    if (!symbol) return;
    const trackedQuote = message.quotes.find((quote) => quote.symbol === symbol);
    if (!trackedQuote) return;
    if (tickSymbol !== symbol) resetTicks(symbol);
    tickPoints.push({ ts: trackedQuote.ts, price: trackedQuote.price });
    if (tickPoints.length > MAX_LIVE_TICKS) tickPoints.shift();
    hasPendingTicks = true;
  }

  function flush() {
    isFlushScheduled = false;
    if (pendingQuotes.size === 0) return;

    const quotes = state.quotes.slice();
    const changedSymbols = Array.from(pendingQuotes.keys());
    const changedQuotes = Array.from(pendingQuotes.values());
    for (const [symbol, quote] of pendingQuotes) {
      const index = indexBySymbol.get(symbol);
      if (index === undefined) continue;
      quotes[index] = quote;
    }
    pendingQuotes.clear();
    if (hasPendingTicks) {
      publishedTicks = { symbol: tickSymbol, points: tickPoints.slice() };
      hasPendingTicks = false;
    }
    state = { ...state, seq: pendingSeq, quotes };
    const gainers = updateTopMovers(topMovers.gainers, changedQuotes, quotes, "gainers");
    const losers = updateTopMovers(topMovers.losers, changedQuotes, quotes, "losers");
    if (gainers !== topMovers.gainers || losers !== topMovers.losers) {
      topMovers = { gainers, losers };
    }

    notifyGeneral();
    notifySymbols(changedSymbols);
  }

  function applySnapshot(message: SnapshotMessage) {
    pendingQuotes.clear();
    indexBySymbol = new Map(message.quotes.map((quote, index) => [quote.symbol, index]));
    defaultSymbol = message.quotes[0]?.symbol ?? null;
    resetTicks(resolveTrackedSymbol());
    topMovers = {
      gainers: buildTopMovers(message.quotes, "gainers"),
      losers: buildTopMovers(message.quotes, "losers"),
    };
    state = {
      seq: message.seq,
      quotes: message.quotes,
      snapshotId: state.snapshotId + 1,
    };
    notifyGeneral();
    notifySymbols(Array.from(listenersBySymbol.keys()));
  }

  function applyDelta(message: DeltaMessage) {
    if (state.seq === null) return;
    collectTick(message);
    let hasKnownSymbol = false;
    for (const quote of message.quotes) {
      if (!indexBySymbol.has(quote.symbol)) continue;
      pendingQuotes.set(quote.symbol, quote);
      hasKnownSymbol = true;
    }
    if (!hasKnownSymbol) return;
    pendingSeq = message.seq;
    if (isFlushScheduled) return;
    isFlushScheduled = true;
    requestFrame(flush);
  }

  function setTrackedSymbol(symbol: string | null) {
    pickedSymbol = symbol;
    const resolved = resolveTrackedSymbol();
    if (resolved === tickSymbol) return;
    const hadTicks = publishedTicks.points.length > 0;
    resetTicks(resolved);
    if (hadTicks) notifyGeneral();
  }

  return {
    applySnapshot,
    applyDelta,
    setTrackedSymbol,
    subscribe: (listener: Listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    subscribeToSymbol: addSymbolListener,
    getState: () => state,
    getQuote: (symbol: string) => {
      const index = indexBySymbol.get(symbol);
      return index === undefined ? undefined : state.quotes[index];
    },
    getTicks: () => publishedTicks,
    getTopMovers: () => topMovers,
  };
}
