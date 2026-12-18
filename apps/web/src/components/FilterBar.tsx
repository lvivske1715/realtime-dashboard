"use client";

import { buildQueryString, type Filters, type SortKey } from "@/lib/filters";
import { formatClockMilliseconds, formatWholeNumber } from "@/lib/format";
import {
  DIRECTION_OPTIONS,
  SORT_OPTIONS,
  SYMBOL_ORDER_HINT,
} from "@/constants/quotes-table.constants";
import {
  FIELD_CONTROL,
  FIELD_LABEL,
  ROW_ORDER_ACTIVE,
  ROW_ORDER_BUTTON,
  ROW_ORDER_INACTIVE,
} from "@/constants/quotes-table.styles";

type FilterBarProps = {
  filters: Filters;
  matchCount: number;
  totalCount: number;
  orderComputedAt: number | null;
  onResort: () => void;
  onFiltersChange: (patch: Partial<Filters>) => void;
  onFiltersReset: () => void;
};

export function FilterBar({
  filters,
  matchCount,
  totalCount,
  orderComputedAt,
  onResort,
  onFiltersChange,
  onFiltersReset,
}: FilterBarProps) {
  const query = buildQueryString(filters);
  const isLiveSort = filters.sortMode === "live";
  const isSymbolSort = filters.sort === "symbol";
  const canResort = !isSymbolSort && !isLiveSort && orderComputedAt !== null;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 pt-3.5">
        <div className="flex items-baseline gap-2.5">
          <h2 className="text-sm font-semibold">Quotes</h2>
          <p className="text-xs text-muted" aria-live="polite">
            <strong className="font-mono font-semibold text-fg">
              {formatWholeNumber(matchCount)}
            </strong>{" "}
            of {formatWholeNumber(totalCount)} match
          </p>
        </div>
        <span className="max-w-[320px] truncate rounded-md bg-divider px-2 py-1 font-mono text-xs text-muted">
          {query ? `?${query}` : "no filters"}
        </span>
      </div>
      <div
        role="search"
        aria-label="Filters"
        className="flex flex-wrap items-end gap-x-4 gap-y-3 border-b border-border px-4 pb-3.5 pt-3"
      >
        <label className="flex min-w-[220px] max-w-[360px] flex-1 flex-col gap-1.5">
          <span className={FIELD_LABEL}>Search symbol or name</span>
          <span className="relative block">
            <svg
              width={16}
              height={16}
              viewBox="0 0 16 16"
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
            >
              <circle cx={7} cy={7} r={4.5} fill="none" stroke="currentColor" strokeWidth={1.6} />
              <line
                x1={10.5}
                y1={10.5}
                x2={14}
                y2={14}
                stroke="currentColor"
                strokeWidth={1.6}
                strokeLinecap="round"
              />
            </svg>
            <input
              type="search"
              value={filters.q}
              maxLength={32}
              placeholder="Symbol or name"
              onChange={(event) => onFiltersChange({ q: event.target.value })}
              className={`${FIELD_CONTROL} w-full pl-9 pr-3`}
            />
          </span>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className={FIELD_LABEL}>Sort by</span>
          <select
            value={filters.sort}
            onChange={(event) => onFiltersChange({ sort: event.target.value as SortKey })}
            className={`${FIELD_CONTROL} min-w-[130px] px-3`}
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-col gap-1.5">
          <span id="sort-order-label" className={FIELD_LABEL}>
            Order
          </span>
          <div
            role="group"
            aria-labelledby="sort-order-label"
            className="flex h-10 items-center gap-0.5 rounded-lg bg-divider p-[3px]"
          >
            {DIRECTION_OPTIONS.map((option) => {
              const isActive = filters.dir === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => onFiltersChange({ dir: option.value })}
                  className={`h-8 rounded-md px-3 text-[13px] focus-visible:outline-2 focus-visible:outline-accent ${
                    isActive
                      ? "bg-panel font-semibold text-fg shadow-[0_1px_2px_rgba(17,24,39,0.08)]"
                      : "font-medium text-muted"
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <span id="row-order-label" className={FIELD_LABEL}>
            Row order
          </span>
          <div
            role="group"
            aria-labelledby="row-order-label"
            className={`flex h-10 items-center gap-0.5 rounded-lg bg-divider p-[3px] ${
              isSymbolSort ? "opacity-50" : ""
            }`}
          >
            <button
              type="button"
              aria-pressed={isLiveSort}
              disabled={isSymbolSort}
              title={isSymbolSort ? SYMBOL_ORDER_HINT : "Rows move as prices change"}
              onClick={() => onFiltersChange({ sortMode: "live" })}
              className={`${ROW_ORDER_BUTTON} ${isLiveSort ? ROW_ORDER_ACTIVE : ROW_ORDER_INACTIVE}`}
            >
              <span
                aria-hidden="true"
                className={`size-[7px] rounded-full ${
                  isLiveSort ? "live-order-dot bg-up-strong" : "bg-[#9aa3af]"
                }`}
              />
              Live
            </button>
            <button
              type="button"
              aria-pressed={!isLiveSort}
              disabled={isSymbolSort}
              title={
                isSymbolSort ? SYMBOL_ORDER_HINT : "Rows keep their place; prices still update"
              }
              onClick={() => onFiltersChange({ sortMode: "freeze" })}
              className={`${ROW_ORDER_BUTTON} ${!isLiveSort ? ROW_ORDER_ACTIVE : ROW_ORDER_INACTIVE}`}
            >
              <svg
                width={12}
                height={12}
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <rect x={6} y={4} width={4} height={16} rx={1} />
                <rect x={14} y={4} width={4} height={16} rx={1} />
              </svg>
              Frozen
            </button>
          </div>
        </div>
        {canResort && (
          <div className="flex flex-col gap-1.5">
            <span className={FIELD_LABEL}>
              Order as of{" "}
              <span className="font-mono text-fg">
                {formatClockMilliseconds(orderComputedAt).slice(0, 8)}
              </span>
            </span>
            <button
              type="button"
              onClick={onResort}
              className="inline-flex h-10 items-center gap-[7px] rounded-lg border border-accent bg-accent-soft px-3.5 text-[13px] font-semibold text-accent focus-visible:outline-2 focus-visible:outline-accent"
            >
              <svg
                width={14}
                height={14}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.2}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M20 12a8 8 0 1 1-2.34-5.66" />
                <polyline points="20 4 20 9 15 9" />
              </svg>
              Re-sort
            </button>
          </div>
        )}
        <button
          type="button"
          onClick={onFiltersReset}
          className="inline-flex h-10 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-muted focus-visible:outline-2 focus-visible:outline-accent"
        >
          <svg
            width={14}
            height={14}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2.2}
            strokeLinecap="round"
            aria-hidden="true"
          >
            <line x1={6} y1={6} x2={18} y2={18} />
            <line x1={18} y1={6} x2={6} y2={18} />
          </svg>
          Reset
        </button>
      </div>
      <span className="sr-only" data-testid="active-sort">
        {filters.sort} {filters.dir}
      </span>
      {filters.q && (
        <span className="sr-only" data-testid="active-query">
          {filters.q}
        </span>
      )}
    </div>
  );
}
