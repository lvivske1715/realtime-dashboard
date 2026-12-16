import { z } from "zod";

const filtersSchema = z.object({
  q: z.string().trim().max(32).catch(""),
  sort: z.enum(["symbol", "price", "change", "volume"]).catch("symbol"),
  dir: z.enum(["asc", "desc"]).catch("asc"),
});

type SearchParams = Record<string, string | string[] | undefined>;

function first(params: SearchParams, key: string): string | undefined {
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
}

export function parseFilters(params: SearchParams) {
  return filtersSchema.parse({
    q: first(params, "q"),
    sort: first(params, "sort"),
    dir: first(params, "dir"),
  });
}
