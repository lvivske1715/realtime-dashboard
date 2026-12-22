import type { SortDirection, SortKey } from "@/lib/filters";

export const ROW_HEIGHT_PX = 40;
export const ROW_OVERSCAN = 10;
export const COLUMN_COUNT = 6;
export const HEADER_ROW_COUNT = 1;
export const RESORT_INTERVAL_MS = 3_000;
export const SCROLL_IDLE_MS = 1_000;
export const INSTRUMENT_NAMES_RETRY_DELAY_MS = 10_000;
export const ROW_ANIMATION_MS = 300;
export const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "symbol", label: "Symbol" },
  { value: "price", label: "Price" },
  { value: "change", label: "Change" },
  { value: "volume", label: "Volume" },
];
export const DIRECTION_OPTIONS: { value: SortDirection; label: string }[] = [
  { value: "asc", label: "Asc" },
  { value: "desc", label: "Desc" },
];
export const SYMBOL_ORDER_HINT = "Symbol order never changes";
