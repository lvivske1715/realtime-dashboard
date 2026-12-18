"use client";

import { useEffect, useRef, useState } from "react";
import type { Quote } from "@dash/shared";
import { STREAM_URL } from "@/lib/config";
import { createPriceStreamClient, type StreamStatus } from "@/lib/price-stream-client";

const MAX_LIVE_TICKS = 60;

export type LiveTick = {
  ts: number;
  price: number;
};

type SymbolTicks = {
  symbol: string;
  points: LiveTick[];
};

export function usePriceStream(pickedSymbol: string | null) {
  const [status, setStatus] = useState<StreamStatus>({ state: "connecting", nextAttemptAt: null });
  const [seq, setSeq] = useState<number | null>(null);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [symbolTicks, setSymbolTicks] = useState<SymbolTicks | null>(null);
  const pickedSymbolRef = useRef(pickedSymbol);

  useEffect(() => {
    pickedSymbolRef.current = pickedSymbol;
  }, [pickedSymbol]);

  useEffect(() => {
    let indexBySymbol = new Map<string, number>();
    let defaultSymbol: string | null = null;
    let hasMarkedFirstData = false;

    const client = createPriceStreamClient({
      url: STREAM_URL,
      onStatus: setStatus,
      onSnapshot: (message) => {
        if (!hasMarkedFirstData) {
          hasMarkedFirstData = true;
          performance.mark("dashboard:first-data");
        }
        indexBySymbol = new Map(message.quotes.map((quote, index) => [quote.symbol, index]));
        defaultSymbol = message.quotes[0]?.symbol ?? null;
        setSeq(message.seq);
        setQuotes(message.quotes);
        setSymbolTicks(null);
      },
      onDelta: (message) => {
        setSeq(message.seq);
        setQuotes((previous) => {
          const next = previous.slice();
          for (const quote of message.quotes) {
            const index = indexBySymbol.get(quote.symbol);
            if (index !== undefined) next[index] = quote;
          }
          return next;
        });
        const picked = pickedSymbolRef.current;
        const symbol = picked && indexBySymbol.has(picked) ? picked : defaultSymbol;
        const selectedQuote = message.quotes.find((quote) => quote.symbol === symbol);
        if (symbol && selectedQuote) {
          setSymbolTicks((previous) => {
            const kept = previous?.symbol === symbol ? previous.points : [];
            const points = [...kept, { ts: selectedQuote.ts, price: selectedQuote.price }];
            return { symbol, points: points.slice(-MAX_LIVE_TICKS) };
          });
        }
      },
    });

    return () => client.close();
  }, []);

  const selectedSymbol =
    pickedSymbol !== null && quotes.some((quote) => quote.symbol === pickedSymbol)
      ? pickedSymbol
      : (quotes[0]?.symbol ?? null);
  const ticks = symbolTicks?.symbol === selectedSymbol ? symbolTicks.points : [];

  return { status, seq, quotes, ticks, selectedSymbol };
}
