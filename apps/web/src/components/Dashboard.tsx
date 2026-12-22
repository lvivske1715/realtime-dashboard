"use client";

import { useCallback, useEffect, useState } from "react";
import type { InstrumentName } from "@dash/shared";
import { usePriceStream, useQuote, useQuoteState, useTicks } from "@/hooks/use-price-stream";
import { useMarketOverview } from "@/hooks/use-market-overview";
import { useUrlFilters } from "@/hooks/use-url-filters";
import type { LiveTick } from "@/lib/quote-store";
import { INSTRUMENT_NAMES_RETRY_DELAY_MS } from "@/constants/quotes-table.constants";
import { ChangeHistogram } from "./ChangeHistogram";
import { ConnectionStatus } from "./ConnectionStatus";
import { MarketBreadthChart, MarketIndexChart } from "./MarketOverviewCharts";
import { PriceChart } from "./PriceChart";
import { QuotesTable } from "./QuotesTable";
import { TopMovers } from "./TopMovers";

type InstrumentNamesState = {
  names: Map<string, string> | null;
  hasFailed: boolean;
};

function useInstrumentNames(): InstrumentNamesState {
  const [state, setState] = useState<InstrumentNamesState>({ names: null, hasFailed: false });

  useEffect(() => {
    const controller = new AbortController();
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    const loadInstrumentNames = () => {
      fetch("/api/instruments", { signal: controller.signal })
        .then((response) => {
          if (!response.ok) throw new Error(`instruments request failed with ${response.status}`);
          return response.json() as Promise<InstrumentName[]>;
        })
        .then((instruments) =>
          setState({
            names: new Map(instruments.map((instrument) => [instrument.symbol, instrument.name])),
            hasFailed: false,
          }),
        )
        .catch(() => {
          if (controller.signal.aborted) return;
          setState({ names: null, hasFailed: true });
          retryTimer = setTimeout(loadInstrumentNames, INSTRUMENT_NAMES_RETRY_DELAY_MS);
        });
    };
    loadInstrumentNames();

    return () => {
      controller.abort();
      clearTimeout(retryTimer);
    };
  }, []);

  return state;
}

const NO_TICKS: LiveTick[] = [];

export function Dashboard() {
  const { filters, updateFilters, resetFilters } = useUrlFilters();
  const instruments = useInstrumentNames();
  const pickedSymbol = filters.symbol || null;
  const { status, store } = usePriceStream(pickedSymbol);
  const { seq, quotes, snapshotId } = useQuoteState(store);
  const marketOverview = useMarketOverview(snapshotId);
  const handleSymbolSelect = useCallback(
    (symbol: string) => updateFilters({ symbol }),
    [updateFilters],
  );
  const symbolTicks = useTicks(store);
  const selectedSymbol =
    pickedSymbol !== null && store.getQuote(pickedSymbol)
      ? pickedSymbol
      : (quotes[0]?.symbol ?? null);

  const hasSnapshot = seq !== null;
  const isConnected = status.state === "open";
  const isStale = hasSnapshot && !isConnected;
  const isServerUnreachable = status.state === "reconnecting" || status.state === "closed";
  let panelMessage: string | null = null;
  if (!hasSnapshot) {
    panelMessage = isServerUnreachable
      ? "The price server is unreachable. Retrying automatically."
      : "Waiting for the first snapshot…";
  }

  const ticks = symbolTicks.symbol === selectedSymbol ? symbolTicks.points : NO_TICKS;
  const selectedQuote = useQuote(store, selectedSymbol);
  const instrumentName = selectedSymbol ? instruments.names?.get(selectedSymbol) : undefined;

  return (
    <div className="mx-auto flex max-w-[1440px] flex-col gap-4 p-5 md:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <svg width={32} height={32} viewBox="0 0 32 32" aria-hidden="true">
            <rect width={32} height={32} rx={8} className="fill-accent" />
            <polyline
              points="7,21 13,14 18,18 25,10"
              fill="none"
              stroke="white"
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polyline
              points="20,10 25,10 25,15"
              fill="none"
              stroke="white"
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <h1 className="text-lg font-semibold leading-tight">Market dashboard</h1>
        </div>
        <ConnectionStatus status={status} />
      </header>
      <div className="flex flex-wrap gap-4">
        <PriceChart
          symbol={selectedSymbol}
          instrumentName={instrumentName}
          quote={selectedQuote}
          ticks={ticks}
          snapshotId={snapshotId}
          panelMessage={panelMessage}
          isStale={isStale}
        />
        <ChangeHistogram
          quotes={quotes}
          selectedQuote={selectedQuote}
          panelMessage={panelMessage}
          isStale={isStale}
        />
      </div>
      <div className="flex flex-wrap gap-4">
        <MarketIndexChart
          store={store}
          overview={marketOverview}
          panelMessage={panelMessage}
          isStale={isStale}
        />
        <MarketBreadthChart
          store={store}
          overview={marketOverview}
          panelMessage={panelMessage}
          isStale={isStale}
        />
      </div>
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-[999_1_720px]">
          <QuotesTable
            store={store}
            instrumentNames={instruments.names}
            hasInstrumentNamesFailed={instruments.hasFailed}
            selectedSymbol={selectedSymbol}
            panelMessage={panelMessage}
            isStale={isStale}
            filters={filters}
            onFiltersChange={updateFilters}
            onFiltersReset={resetFilters}
          />
        </div>
        <TopMovers
          store={store}
          instrumentNames={instruments.names}
          isStale={isStale}
          onSymbolSelect={handleSymbolSelect}
        />
      </div>
    </div>
  );
}
