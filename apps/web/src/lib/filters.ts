import { z } from "zod";

const filtersSchema = z.object({
  q: z.string().trim().max(32).catch(""),
  sort: z.enum(["symbol", "price", "change", "volume"]).catch("symbol"),
  dir: z.enum(["asc", "desc"]).catch("asc"),
  sortMode: z.enum(["freeze", "live"]).catch("freeze"),
  symbol: z
    .string()
    .regex(/^[A-Z0-9.]{1,16}$/)
    .catch(""),
});

export type Filters = z.infer<typeof filtersSchema>;
export type SortKey = Filters["sort"];
export type SortDirection = Filters["dir"];
export type SortMode = Filters["sortMode"];

export const DEFAULT_FILTERS: Filters = {
  q: "",
  sort: "symbol",
  dir: "asc",
  sortMode: "freeze",
  symbol: "",
};

type SearchParams = Record<string, string | string[] | undefined>;

function first(params: SearchParams, key: string): string | undefined {
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
}

export function parseFilters(params: SearchParams): Filters {
  return filtersSchema.parse({
    q: first(params, "q"),
    sort: first(params, "sort"),
    dir: first(params, "dir"),
    sortMode: first(params, "sortMode"),
    symbol: first(params, "symbol"),
  });
}

export function buildQueryString(filters: Filters): string {
  const params = new URLSearchParams();
  (Object.keys(DEFAULT_FILTERS) as (keyof Filters)[]).forEach((key) => {
    if (filters[key] !== DEFAULT_FILTERS[key]) params.set(key, filters[key]);
  });
  return params.toString();
}
