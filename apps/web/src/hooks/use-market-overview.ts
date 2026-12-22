"use client";

import { useEffect, useState } from "react";
import { computeMarketPoint, type MarketOverviewPoint } from "@dash/shared";
import type { QuoteStore } from "@/lib/quote-store";
import {
  LIVE_POINT_INTERVAL_MS,
  MARKET_OVERVIEW_RETRY_DELAY_MS,
} from "@/constants/market-overview.constants";

export type MarketOverviewState = {
  points: MarketOverviewPoint[] | null;
  hasFailed: boolean;
};

export function useMarketOverview(snapshotId: number): MarketOverviewState {
  const [state, setState] = useState<MarketOverviewState>({ points: null, hasFailed: false });

  useEffect(() => {
    const controller = new AbortController();
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    const loadOverview = () => {
      fetch("/api/market/overview", { signal: controller.signal })
        .then((response) => {
          if (!response.ok) throw new Error(`overview request failed with ${response.status}`);
          return response.json() as Promise<MarketOverviewPoint[]>;
        })
        .then((points) => setState({ points, hasFailed: false }))
        .catch(() => {
          if (controller.signal.aborted) return;
          setState((current) => ({ points: current.points, hasFailed: current.points === null }));
          retryTimer = setTimeout(loadOverview, MARKET_OVERVIEW_RETRY_DELAY_MS);
        });
    };
    loadOverview();

    return () => {
      controller.abort();
      clearTimeout(retryTimer);
    };
  }, [snapshotId]);

  return state;
}

export function useLiveMarketPoint(
  store: QuoteStore,
  onPoint: (point: MarketOverviewPoint) => void,
  isPaused: boolean,
) {
  useEffect(() => {
    if (isPaused) return;
    const publish = () => {
      const point = computeMarketPoint(store.getState().quotes, Date.now());
      if (point) onPoint(point);
    };
    publish();
    const timer = setInterval(publish, LIVE_POINT_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [store, onPoint, isPaused]);
}
