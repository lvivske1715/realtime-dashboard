"use client";

import type { Quote } from "@dash/shared";
import { useTopMovers } from "@/hooks/use-price-stream";
import type { QuoteStore } from "@/lib/quote-store";
import { formatPrice, formatSignedPercent, getChangeTextClass } from "@/lib/format";
import { TOP_MOVER_ROW_HEIGHT_PX } from "@/constants/top-movers.constants";

type TopMoversProps = {
  store: QuoteStore;
  instrumentNames: Map<string, string> | null;
  isStale: boolean;
  onSymbolSelect: (symbol: string) => void;
};

type MoversCardProps = {
  title: string;
  quotes: Quote[];
  instrumentNames: Map<string, string> | null;
  isStale: boolean;
  onSymbolSelect: (symbol: string) => void;
};

function MoversCard({ title, quotes, instrumentNames, isStale, onSymbolSelect }: MoversCardProps) {
  return (
    <section
      aria-label={title}
      aria-busy={isStale}
      className={`rounded-xl border border-border bg-panel py-3 transition-opacity ${isStale ? "opacity-50" : ""}`}
    >
      <div className="flex items-baseline justify-between gap-2 px-4 pb-2">
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="text-xs text-muted">incremental top-N</p>
      </div>
      {quotes.length === 0 ? (
        <p className="px-4 py-2 text-xs text-muted">Waiting for data…</p>
      ) : (
        <ol>
          {quotes.map((quote, index) => (
            <li key={quote.symbol}>
              <button
                type="button"
                onClick={() => onSymbolSelect(quote.symbol)}
                style={{ height: TOP_MOVER_ROW_HEIGHT_PX }}
                className="grid w-full grid-cols-[20px_64px_minmax(0,1fr)_auto_72px] items-center gap-2 border-t border-divider px-4 text-left text-[13px] hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent"
              >
                <span className="font-mono text-[11px] text-muted">{index + 1}</span>
                <span className="font-mono font-semibold">{quote.symbol}</span>
                <span className="truncate text-fg-soft">
                  {instrumentNames?.get(quote.symbol) ?? ""}
                </span>
                <span className="font-mono tabular-nums">{formatPrice(quote.price)}</span>
                <span
                  className={`text-right font-mono tabular-nums ${getChangeTextClass(quote.change)}`}
                >
                  {formatSignedPercent(quote.change)}
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function TopMovers({ store, instrumentNames, isStale, onSymbolSelect }: TopMoversProps) {
  const { gainers, losers } = useTopMovers(store);

  return (
    <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-4 self-start">
      <MoversCard
        title="Top 10 gainers"
        quotes={gainers}
        instrumentNames={instrumentNames}
        isStale={isStale}
        onSymbolSelect={onSymbolSelect}
      />
      <MoversCard
        title="Top 10 losers"
        quotes={losers}
        instrumentNames={instrumentNames}
        isStale={isStale}
        onSymbolSelect={onSymbolSelect}
      />
    </div>
  );
}
