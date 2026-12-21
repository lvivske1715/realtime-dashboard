"use client";

import type { Quote } from "@dash/shared";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useQuote, useQuoteState } from "@/hooks/use-price-stream";
import type { Filters, SortKey } from "@/lib/filters";
import type { QuoteStore } from "@/lib/quote-store";
import {
  formatClockMilliseconds,
  formatPrice,
  formatSignedPercent,
  formatWholeNumber,
  getChangeTextClass,
} from "@/lib/format";
import { FilterBar } from "./FilterBar";
import {
  COLUMN_COUNT,
  HEADER_ROW_COUNT,
  RESORT_INTERVAL_MS,
  ROW_ANIMATION_MS,
  ROW_HEIGHT_PX,
  ROW_OVERSCAN,
  SCROLL_IDLE_MS,
} from "@/constants/quotes-table.constants";
import { HEADER_CELL, NUMBER_CELL } from "@/constants/quotes-table.styles";

type QuotesTableProps = {
  store: QuoteStore;
  instrumentNames: Map<string, string> | null;
  hasInstrumentNamesFailed: boolean;
  selectedSymbol: string | null;
  panelMessage: string | null;
  isStale: boolean;
  filters: Filters;
  onFiltersChange: (patch: Partial<Filters>) => void;
  onFiltersReset: () => void;
};

const symbolCollator = new Intl.Collator();

function buildSymbolList(
  allQuotes: Quote[],
  { q, sort, dir }: Pick<Filters, "q" | "sort" | "dir">,
  instrumentNames: Map<string, string> | null,
): string[] {
  const needle = q.toLowerCase();
  const matchingQuotes = needle
    ? allQuotes.filter(
        (quote) =>
          quote.symbol.toLowerCase().includes(needle) ||
          (instrumentNames?.get(quote.symbol) ?? "").toLowerCase().includes(needle),
      )
    : allQuotes;
  const directionFactor = dir === "asc" ? 1 : -1;
  const order = Array.from(matchingQuotes.keys());

  if (sort === "symbol") {
    order.sort(
      (left, right) =>
        symbolCollator.compare(matchingQuotes[left]!.symbol, matchingQuotes[right]!.symbol) *
        directionFactor,
    );
  } else {
    const sortKeys = Float64Array.from(matchingQuotes, (quote) => quote[sort]);
    order.sort((left, right) => (sortKeys[left]! - sortKeys[right]!) * directionFactor);
  }
  return order.map((index) => matchingQuotes[index]!.symbol);
}

function readRenderedRowIndexes(scrollContainer: HTMLElement): Map<string, number> {
  const rowIndexes = new Map<string, number>();
  scrollContainer.querySelectorAll<HTMLElement>("tbody tr[data-symbol]").forEach((rowElement) => {
    rowIndexes.set(rowElement.dataset.symbol!, Number(rowElement.dataset.index));
  });
  return rowIndexes;
}

function animateRenderedRows(
  scrollContainer: HTMLElement,
  previousRowIndexes: Map<string, number>,
) {
  const maxShiftPx = scrollContainer.clientHeight + ROW_OVERSCAN * ROW_HEIGHT_PX;
  scrollContainer.querySelectorAll<HTMLElement>("tbody tr[data-symbol]").forEach((rowElement) => {
    const previousIndex = previousRowIndexes.get(rowElement.dataset.symbol!);
    const shiftPx =
      previousIndex === undefined
        ? 0
        : (previousIndex - Number(rowElement.dataset.index)) * ROW_HEIGHT_PX;
    if (previousIndex === undefined || Math.abs(shiftPx) > maxShiftPx) {
      rowElement.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: ROW_ANIMATION_MS,
        easing: "ease-out",
      });
      return;
    }
    if (shiftPx === 0) return;
    rowElement.animate(
      [{ transform: `translateY(${shiftPx}px)` }, { transform: "translateY(0)" }],
      { duration: ROW_ANIMATION_MS, easing: "ease-out" },
    );
  });
}

type QuoteRowProps = {
  store: QuoteStore;
  symbol: string;
  name: string;
  rowIndex: number;
  isSelected: boolean;
  onSelect: (patch: Partial<Filters>) => void;
};

const QuoteRow = memo(function QuoteRow({
  store,
  symbol,
  name,
  rowIndex,
  isSelected,
  onSelect,
}: QuoteRowProps) {
  const quote = useQuote(store, symbol);
  if (!quote) return null;

  return (
    <tr
      data-symbol={symbol}
      data-index={rowIndex}
      aria-rowindex={rowIndex + HEADER_ROW_COUNT + 1}
      onClick={() => onSelect({ symbol })}
      style={{ height: ROW_HEIGHT_PX }}
      className={`cursor-pointer border-b border-divider ${isSelected ? "bg-accent-soft" : ""}`}
    >
      <th scope="row" className="px-4 text-left font-mono font-semibold">
        <button type="button" aria-pressed={isSelected}>
          {symbol}
        </button>
      </th>
      <td className="truncate px-4 text-fg-soft">{name}</td>
      <td className={NUMBER_CELL}>{formatPrice(quote.price)}</td>
      <td className={`${NUMBER_CELL} ${getChangeTextClass(quote.change)}`}>
        {formatSignedPercent(quote.change)}
      </td>
      <td className={`${NUMBER_CELL} text-fg-soft`}>{formatWholeNumber(quote.volume)}</td>
      <td className={`${NUMBER_CELL} text-muted`}>{formatClockMilliseconds(quote.ts)}</td>
    </tr>
  );
});

function SpacerRow({ heightPx }: { heightPx: number }) {
  if (heightPx <= 0) return null;
  return (
    <tr aria-hidden="true" style={{ height: heightPx }}>
      <td colSpan={COLUMN_COUNT} className="p-0" />
    </tr>
  );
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
  store,
  instrumentNames,
  hasInstrumentNamesFailed,
  selectedSymbol,
  panelMessage,
  isStale,
  filters,
  onFiltersChange,
  onFiltersReset,
}: QuotesTableProps) {
  const { quotes, snapshotId } = useQuoteState(store);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const lastScrollAtRef = useRef(0);
  const shouldAnimateNextOrderRef = useRef(false);
  const previousRowIndexesRef = useRef<Map<string, number>>(new Map());
  const [resortCount, setResortCount] = useState(0);
  const isNumericSort = filters.sort !== "symbol";
  const isLiveSort = filters.sortMode === "live";
  const { q, sort, dir } = filters;

  const orderSnapshot = useMemo(() => {
    void snapshotId;
    void resortCount;
    void q;
    void sort;
    void dir;
    return {
      quotes: store.getState().quotes,
      orderComputedAt: snapshotId === 0 ? null : Date.now(),
    };
  }, [store, snapshotId, resortCount, q, sort, dir]);
  const { orderComputedAt } = orderSnapshot;

  const visibleSymbols = useMemo(
    () => buildSymbolList(orderSnapshot.quotes, { q, sort, dir }, instrumentNames),
    [orderSnapshot, q, sort, dir, instrumentNames],
  );

  const requestAnimatedResort = () => {
    shouldAnimateNextOrderRef.current = true;
    setResortCount((count) => count + 1);
  };

  useEffect(() => {
    if (!isNumericSort || !isLiveSort) return;
    const timer = setInterval(() => {
      if (Date.now() - lastScrollAtRef.current < SCROLL_IDLE_MS) return;
      shouldAnimateNextOrderRef.current = true;
      setResortCount((count) => count + 1);
    }, RESORT_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [isNumericSort, isLiveSort]);

  useLayoutEffect(() => {
    if (!shouldAnimateNextOrderRef.current) return;
    shouldAnimateNextOrderRef.current = false;
    const scrollContainer = scrollContainerRef.current;
    if (!scrollContainer || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    animateRenderedRows(scrollContainer, previousRowIndexesRef.current);
  }, [visibleSymbols]);

  useLayoutEffect(() => {
    const scrollContainer = scrollContainerRef.current;
    previousRowIndexesRef.current = scrollContainer
      ? readRenderedRowIndexes(scrollContainer)
      : new Map();
  });

  useEffect(() => {
    scrollContainerRef.current?.scrollTo({ top: 0 });
  }, [q, sort, dir]);

  const virtualizer = useVirtualizer({
    count: visibleSymbols.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => ROW_HEIGHT_PX,
    overscan: ROW_OVERSCAN,
  });
  const virtualRows = virtualizer.getVirtualItems();
  const topSpacerPx = virtualRows[0]?.start ?? 0;
  const bottomSpacerPx = virtualRows.length
    ? virtualizer.getTotalSize() - virtualRows[virtualRows.length - 1]!.end
    : 0;

  const rowCount = formatWholeNumber(visibleSymbols.length);
  const totalCount = formatWholeNumber(quotes.length);

  return (
    <section
      aria-label="Quotes table"
      aria-busy={isStale}
      className="min-w-0 overflow-hidden rounded-xl border border-border bg-panel"
    >
      <FilterBar
        filters={filters}
        matchCount={visibleSymbols.length}
        totalCount={quotes.length}
        orderComputedAt={orderComputedAt}
        onResort={requestAnimatedResort}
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
      ) : visibleSymbols.length === 0 ? (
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
        <div
          ref={scrollContainerRef}
          onScroll={() => {
            lastScrollAtRef.current = Date.now();
          }}
          className={`max-h-[560px] overflow-auto transition-opacity ${isStale ? "opacity-50" : ""}`}
        >
          <table
            aria-rowcount={visibleSymbols.length + HEADER_ROW_COUNT}
            className="w-full min-w-[820px] table-fixed border-collapse text-[13px]"
          >
            <thead className="sticky top-0 z-10 bg-subtle">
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
              <SpacerRow heightPx={topSpacerPx} />
              {virtualRows.map((virtualRow) => {
                const symbol = visibleSymbols[virtualRow.index]!;
                return (
                  <QuoteRow
                    key={symbol}
                    store={store}
                    symbol={symbol}
                    name={instrumentNames?.get(symbol) ?? ""}
                    rowIndex={virtualRow.index}
                    isSelected={symbol === selectedSymbol}
                    onSelect={onFiltersChange}
                  />
                );
              })}
              <SpacerRow heightPx={bottomSpacerPx} />
            </tbody>
          </table>
        </div>
      )}
      <p className="border-t border-border bg-subtle px-4 py-3 text-xs text-muted">
        {visibleSymbols.length === 0
          ? `Rows 0 of ${totalCount}`
          : `Rows 1–${rowCount} of ${totalCount}`}
      </p>
    </section>
  );
}
