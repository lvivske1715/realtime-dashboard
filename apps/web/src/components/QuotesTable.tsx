"use client";

import type { Quote } from "@dash/shared";
import {
  formatClockMilliseconds,
  formatPrice,
  formatSignedPercent,
  formatWholeNumber,
  getChangeTextClass,
} from "@/lib/format";

type QuotesTableProps = {
  quotes: Quote[];
  instrumentNames: Map<string, string> | null;
  hasInstrumentNamesFailed: boolean;
  selectedSymbol: string | null;
  panelMessage: string | null;
  isStale: boolean;
  onSymbolSelected: (symbol: string) => void;
};

const HEADER_CELL = "px-4 py-3 text-xs font-semibold text-muted";
const NUMBER_CELL = "px-4 text-right font-mono";

export function QuotesTable({
  quotes,
  instrumentNames,
  hasInstrumentNamesFailed,
  selectedSymbol,
  panelMessage,
  isStale,
  onSymbolSelected,
}: QuotesTableProps) {
  const rowCount = formatWholeNumber(quotes.length);

  return (
    <section
      aria-label="Quotes table"
      aria-busy={isStale}
      className="min-w-0 overflow-hidden rounded-xl border border-border bg-panel"
    >
      {hasInstrumentNamesFailed && (
        <p className="border-b border-border px-4 py-2 text-xs text-down">
          Instrument names could not be loaded. The Name column is empty.
        </p>
      )}
      {panelMessage ? (
        <p className="flex h-40 items-center justify-center px-4 text-center text-sm text-muted">
          {panelMessage}
        </p>
      ) : (
        <div className={`overflow-x-auto transition-opacity ${isStale ? "opacity-50" : ""}`}>
          <table className="w-full min-w-[820px] table-fixed border-collapse text-[13px]">
            <thead className="bg-subtle">
              <tr className="border-b border-border">
                <th scope="col" className={`${HEADER_CELL} w-[10%] text-left`}>
                  Symbol
                </th>
                <th scope="col" className={`${HEADER_CELL} w-[30%] text-left`}>
                  Name
                </th>
                <th scope="col" className={`${HEADER_CELL} w-[14%] text-right`}>
                  Price
                </th>
                <th scope="col" className={`${HEADER_CELL} w-[14%] text-right`}>
                  Change
                </th>
                <th scope="col" className={`${HEADER_CELL} w-[18%] text-right`}>
                  Volume
                </th>
                <th scope="col" className={`${HEADER_CELL} w-[14%] text-right`}>
                  Updated
                </th>
              </tr>
            </thead>
            <tbody>
              {quotes.map((quote) => (
                <tr
                  key={quote.symbol}
                  onClick={() => onSymbolSelected(quote.symbol)}
                  className={`h-10 cursor-pointer border-b border-divider ${
                    quote.symbol === selectedSymbol ? "bg-accent-soft" : ""
                  }`}
                >
                  <th scope="row" className="px-4 text-left font-mono font-semibold">
                    <button type="button" aria-pressed={quote.symbol === selectedSymbol}>
                      {quote.symbol}
                    </button>
                  </th>
                  <td className="truncate px-4 text-fg-soft">
                    {instrumentNames?.get(quote.symbol) ?? ""}
                  </td>
                  <td className={NUMBER_CELL}>{formatPrice(quote.price)}</td>
                  <td className={`${NUMBER_CELL} ${getChangeTextClass(quote.change)}`}>
                    {formatSignedPercent(quote.change)}
                  </td>
                  <td className={`${NUMBER_CELL} text-fg-soft`}>
                    {formatWholeNumber(quote.volume)}
                  </td>
                  <td className={`${NUMBER_CELL} text-muted`}>
                    {formatClockMilliseconds(quote.ts)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="border-t border-border bg-subtle px-4 py-3 text-xs text-muted">
        {quotes.length === 0 ? "Rows 0 of 0" : `Rows 1–${rowCount} of ${rowCount}`}
      </p>
    </section>
  );
}
