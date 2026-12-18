"use client";

import { buildQueryString, type Filters, type SortDirection, type SortKey } from "@/lib/filters";
import { formatWholeNumber } from "@/lib/format";

type FilterBarProps = {
  filters: Filters;
  matchCount: number;
  totalCount: number;
  onFiltersChange: (patch: Partial<Filters>) => void;
  onFiltersReset: () => void;
};

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "symbol", label: "Symbol" },
  { value: "price", label: "Price" },
  { value: "change", label: "Change" },
  { value: "volume", label: "Volume" },
];

const DIRECTION_OPTIONS: { value: SortDirection; label: string }[] = [
  { value: "asc", label: "Asc" },
  { value: "desc", label: "Desc" },
];

const FIELD_LABEL = "text-xs font-medium text-muted";
const FIELD_CONTROL =
  "h-10 rounded-lg border border-input-border bg-panel text-sm text-fg outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/30";

export function FilterBar({
  filters,
  matchCount,
  totalCount,
  onFiltersChange,
  onFiltersReset,
}: FilterBarProps) {
  const query = buildQueryString(filters);

  return (
    <div
      role="search"
      aria-label="Filters"
      className="flex flex-wrap items-end gap-x-4 gap-y-3 border-b border-border px-4 py-4"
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
      <button
        type="button"
        onClick={onFiltersReset}
        className="h-10 rounded-lg border border-input-border bg-panel px-4 text-[13px] font-medium text-fg-soft focus-visible:outline-2 focus-visible:outline-accent"
      >
        Reset
      </button>
      <div className="ml-auto flex flex-wrap items-center gap-3">
        <span className="max-w-[320px] truncate rounded-md bg-divider px-2 py-1 font-mono text-xs text-muted">
          {query ? `?${query}` : "no filters"}
        </span>
        <p className="text-[13px] text-muted" aria-live="polite">
          <strong className="font-mono font-semibold text-fg">
            {formatWholeNumber(matchCount)}
          </strong>{" "}
          of {formatWholeNumber(totalCount)} match
        </p>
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
