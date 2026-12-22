"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { STREAM_URL } from "@/lib/config";
import { createPriceStreamClient, type StreamStatus } from "@/lib/price-stream-client";
import { createQuoteStore, type QuoteStore } from "@/lib/quote-store";

export function usePriceStream(pickedSymbol: string | null) {
  const [status, setStatus] = useState<StreamStatus>({ state: "connecting", nextAttemptAt: null });
  const [store] = useState(() => createQuoteStore());

  useEffect(() => {
    store.setTrackedSymbol(pickedSymbol);
  }, [store, pickedSymbol]);

  useEffect(() => {
    let hasMarkedFirstData = false;
    const client = createPriceStreamClient({
      url: STREAM_URL,
      onStatus: setStatus,
      onSnapshot: (message) => {
        if (!hasMarkedFirstData) {
          hasMarkedFirstData = true;
          performance.mark("dashboard:first-data");
        }
        store.applySnapshot(message);
      },
      onDelta: store.applyDelta,
    });
    return () => client.close();
  }, [store]);

  return { status, store };
}

export function useQuoteState(store: QuoteStore) {
  return useSyncExternalStore(store.subscribe, store.getState, store.getState);
}

export function useQuote(store: QuoteStore, symbol: string | null) {
  const subscribe = useCallback(
    (listener: () => void) => (symbol ? store.subscribeToSymbol(symbol, listener) : () => {}),
    [store, symbol],
  );
  const getQuote = useCallback(
    () => (symbol ? store.getQuote(symbol) : undefined),
    [store, symbol],
  );
  return useSyncExternalStore(subscribe, getQuote, getQuote);
}

export function useTicks(store: QuoteStore) {
  return useSyncExternalStore(store.subscribe, store.getTicks, store.getTicks);
}

export function useTopMovers(store: QuoteStore) {
  return useSyncExternalStore(store.subscribe, store.getTopMovers, store.getTopMovers);
}
