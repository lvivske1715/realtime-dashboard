"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { buildQueryString, DEFAULT_FILTERS, parseFilters, type Filters } from "@/lib/filters";

export function useUrlFilters() {
  const searchParams = useSearchParams();
  const [filters, setFilters] = useState<Filters>(() =>
    parseFilters(Object.fromEntries(searchParams)),
  );

  const applyFilters = (next: Filters) => {
    setFilters(next);
    const query = buildQueryString(next);
    window.history.replaceState(
      window.history.state,
      "",
      query ? `?${query}` : window.location.pathname,
    );
  };

  const updateFilters = (patch: Partial<Filters>) => applyFilters({ ...filters, ...patch });
  const resetFilters = () => applyFilters(DEFAULT_FILTERS);

  return { filters, updateFilters, resetFilters };
}
