"use client";

import { useCallback, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { buildQueryString, DEFAULT_FILTERS, parseFilters, type Filters } from "@/lib/filters";

export function useUrlFilters() {
  const searchParams = useSearchParams();
  const [filters, setFilters] = useState<Filters>(() =>
    parseFilters(Object.fromEntries(searchParams)),
  );
  const currentFiltersRef = useRef(filters);

  const applyFilters = useCallback((next: Filters) => {
    currentFiltersRef.current = next;
    setFilters(next);
    const query = buildQueryString(next);
    window.history.replaceState(
      window.history.state,
      "",
      query ? `?${query}` : window.location.pathname,
    );
  }, []);

  const updateFilters = useCallback(
    (patch: Partial<Filters>) => applyFilters({ ...currentFiltersRef.current, ...patch }),
    [applyFilters],
  );
  const resetFilters = useCallback(() => applyFilters(DEFAULT_FILTERS), [applyFilters]);

  return { filters, updateFilters, resetFilters };
}
