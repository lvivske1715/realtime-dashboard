"use client";

import type { Quote } from "@dash/shared";
import type { Filters, SortKey } from "@/lib/filters";
import {
  formatClockMilliseconds,
  formatPrice,
  formatSignedPercent,
  formatWholeNumber,
  getChangeTextClass,
} from "@/lib/format";
import { FilterBar } from "./FilterBar";

type QuotesTableProps = {
  quotes: Quote[];
  instrumentNames: Map<string, string> | null;
  hasInstrumentNamesFailed: boolean;
  selectedSymbol: string | null;
  panelMessage: string | null;
  isStale: boolean;
  filters: Filters;
  onFiltersChange: (patch: Partial<Filters>) => void;
  onFiltersReset: () => void;
};

const HEADER_CELL = "px-4 py-3 text-xs font-semibold text-muted";
const NUMBER_CELL = "px-4 text-right font-mono";

function getSortValue(quote: Quote, sort: SortKey): number {
  if (sort === "price") return quote.price;
  if (sort === "change") return quote.change;
  return quote.volume;
}

function SortableHeader({
  label,
  sortKey,
  filters,
  alignment,
  widthClass,
  onFiltersChange,
}: {
  label: string;
  sortKey: SortKey;
  filters: Filters;
  alignment: "left" | "right";
  widthClass: string;
  onFiltersChange: (patch: Partial<Filters>) => void;
}) {
  const isActive = filters.sort === sortKey;
  const handleSortClick = () =>
    onFiltersChange({
      sort: sortKey,
      dir: isActive && filters.dir === "asc" ? "desc" : "asc",
    });

  return (
    <th
      scope="col"
      aria-sort={isActive ? (filters.dir === "asc" ? "ascending" : "descending") : "none"}
      className={`${HEADER_CELL} ${widthClass} ${alignment === "left" ? "text-left" : "text-right"} ${
        isActive ? "text-accent" : ""
      }`}
    >
      <button
        type="button"
        onClick={handleSortClick}
        className="inline-flex items-center gap-1 font-semibold focus-visible:outline-2 focus-visible:outline-accent"
      >
        {label}
        <span aria-hidden="true" className="inline-block w-3 text-[11px]">
          {isActive ? (filters.dir === "asc" ? "▲" : "▼") : ""}
        </span>
      </button>
    </th>
  );
}

export function QuotesTable({
  quotes,
  instrumentNames,
  hasInstrumentNamesFailed,
  selectedSymbol,
  panelMessage,
  isStale,
  filters,
  onFiltersChange,
  onFiltersReset,
}: QuotesTableProps) {
  const needle = filters.q.toLowerCase();
  const matchingQuotes = quotes.filter(
    (quote) =>
      quote.symbol.toLowerCase().includes(needle) ||
      (instrumentNames?.get(quote.symbol) ?? "").toLowerCase().includes(needle),
  );
  const directionFactor = filters.dir === "asc" ? 1 : -1;
  const visibleQuotes = matchingQuotes.sort((left, right) =>
    filters.sort === "symbol"
      ? left.symbol.localeCompare(right.symbol) * directionFactor
      : (getSortValue(left, filters.sort) - getSortValue(right, filters.sort)) * directionFactor,
  );
  const rowCount = formatWholeNumber(visibleQuotes.length);
  const totalCount = formatWholeNumber(quotes.length);

  return (
    <section
      aria-label="Quotes table"
      aria-busy={isStale}
      className="min-w-0 overflow-hidden rounded-xl border border-border bg-panel"
    >
      <FilterBar
        filters={filters}
        matchCount={visibleQuotes.length}
        totalCount={quotes.length}
        onFiltersChange={onFiltersChange}
        onFiltersReset={onFiltersReset}
      />
      {hasInstrumentNamesFailed && (
        <p className="border-b border-border px-4 py-2 text-xs text-down">
          Instrument names could not be loaded. The Name column is empty.
        </p>
      )}
      {panelMessage ? (
        <p className="flex h-40 items-center justify-center px-4 text-center text-sm text-muted">
          {panelMessage}
        </p>
      ) : visibleQuotes.length === 0 ? (
        <div className="flex h-40 flex-col items-center justify-center gap-3 px-4 text-center text-sm text-muted">
          <p>No instruments match &quot;{filters.q}&quot;.</p>
          <button
            type="button"
            onClick={onFiltersReset}
            className="h-8 rounded-lg border border-input-border bg-panel px-3 text-[13px] font-medium text-fg-soft focus-visible:outline-2 focus-visible:outline-accent"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className={`overflow-x-auto transition-opacity ${isStale ? "opacity-50" : ""}`}>
          <table className="w-full min-w-[820px] table-fixed border-collapse text-[13px]">
            <thead className="bg-subtle">
              <tr className="border-b border-border">
                <SortableHeader
                  label="Symbol"
                  sortKey="symbol"
                  filters={filters}
                  alignment="left"
                  widthClass="w-[10%]"
                  onFiltersChange={onFiltersChange}
                />
                <th scope="col" className={`${HEADER_CELL} w-[30%] text-left`}>
                  Name
                </th>
                <SortableHeader
                  label="Price"
                  sortKey="price"
                  filters={filters}
                  alignment="right"
                  widthClass="w-[14%]"
                  onFiltersChange={onFiltersChange}
                />
                <SortableHeader
                  label="Change"
                  sortKey="change"
                  filters={filters}
                  alignment="right"
                  widthClass="w-[14%]"
                  onFiltersChange={onFiltersChange}
                />
                <SortableHeader
                  label="Volume"
                  sortKey="volume"
                  filters={filters}
                  alignment="right"
                  widthClass="w-[18%]"
                  onFiltersChange={onFiltersChange}
                />
                <th scope="col" className={`${HEADER_CELL} w-[14%] text-right`}>
                  Updated
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleQuotes.map((quote) => (
                <tr
                  key={quote.symbol}
                  onClick={() => onFiltersChange({ symbol: quote.symbol })}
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
        {visibleQuotes.length === 0
          ? `Rows 0 of ${totalCount}`
          : `Rows 1–${rowCount} of ${totalCount}`}
      </p>
    </section>
  );
}
