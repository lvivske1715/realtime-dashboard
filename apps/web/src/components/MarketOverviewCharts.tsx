"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  AreaSeries,
  LineSeries,
  type IChartApi,
  type ISeriesApi,
  type MouseEventParams,
  type UTCTimestamp,
} from "lightweight-charts";
import type { MarketOverviewPoint } from "@dash/shared";
import { useLiveMarketPoint, type MarketOverviewState } from "@/hooks/use-market-overview";
import { createThemedChart, readCssColor, toChartTime, withAlpha } from "@/lib/chart-theme";
import type { QuoteStore } from "@/lib/quote-store";
import { MARKET_CHART_HEIGHT_PX } from "@/constants/market-overview.constants";

type MarketChartsProps = {
  store: QuoteStore;
  overview: MarketOverviewState;
  panelMessage: string | null;
  isStale: boolean;
};

type MarketChartPanelProps = Omit<MarketChartsProps, "store"> & {
  label: string;
  title: string;
  subtitle: string;
  children: (points: MarketOverviewPoint[]) => ReactNode;
};

function MarketChartPanel({
  label,
  title,
  subtitle,
  overview,
  panelMessage,
  isStale,
  children,
}: MarketChartPanelProps) {
  let message = panelMessage;
  if (!message && overview.hasFailed)
    message = "Could not load market history. Retrying automatically.";
  if (!message && !overview.points) message = "Loading market history…";

  return (
    <section
      aria-label={label}
      aria-busy={isStale}
      className="min-w-0 flex-[1_1_360px] rounded-xl border border-border bg-panel p-5"
    >
      <div className={`transition-opacity ${isStale ? "opacity-50" : ""}`}>
        <div className="mb-3">
          <h2 className="text-sm font-semibold">{title}</h2>
          <p className="text-xs font-medium text-muted">{subtitle}</p>
        </div>
        {message || !overview.points ? (
          <p className="flex h-[240px] items-center justify-center px-4 text-center text-sm text-muted">
            {message}
          </p>
        ) : (
          children(overview.points)
        )}
      </div>
    </section>
  );
}

const INDEX_DECIMALS = 3;
const INDEX_MIN_MOVE = 0.001;

function formatIndexChange(percent: number): string {
  const rounded = Number(percent.toFixed(INDEX_DECIMALS));
  if (rounded === 0) return `${(0).toFixed(INDEX_DECIMALS)}%`;
  return `${rounded > 0 ? "+" : ""}${rounded.toFixed(INDEX_DECIMALS)}%`;
}

type IndexChartApi = {
  chart: IChartApi;
  series: ISeriesApi<"Line">;
};

function IndexSeries({
  store,
  points,
  isStale,
}: {
  store: QuoteStore;
  points: MarketOverviewPoint[];
  isStale: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartApiRef = useRef<IndexChartApi | null>(null);
  const lastTimeRef = useRef<UTCTimestamp | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const chart = createThemedChart(container, MARKET_CHART_HEIGHT_PX);
    const series = chart.addSeries(LineSeries, {
      color: readCssColor("--color-accent"),
      lineWidth: 2,
      priceLineVisible: false,
      priceFormat: { type: "custom", formatter: formatIndexChange, minMove: INDEX_MIN_MOVE },
    });
    const data = points.map((point) => ({
      time: toChartTime(point.ts),
      value: point.averageChange,
    }));
    series.setData(data);
    lastTimeRef.current = data.at(-1)?.time ?? null;
    chart.timeScale().fitContent();
    chartApiRef.current = { chart, series };
    return () => {
      chart.remove();
      chartApiRef.current = null;
    };
  }, [points]);

  const handleLivePoint = useCallback((point: MarketOverviewPoint) => {
    const chartApi = chartApiRef.current;
    if (!chartApi) return;
    const time = toChartTime(point.ts);
    if (lastTimeRef.current !== null && time < lastTimeRef.current) return;
    lastTimeRef.current = time;
    chartApi.series.update({ time, value: point.averageChange });
  }, []);
  useLiveMarketPoint(store, handleLivePoint, isStale);

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label="Line chart of the average percent change across all instruments over the last hour"
      style={{ height: MARKET_CHART_HEIGHT_PX }}
      className="min-w-0 font-mono"
    />
  );
}

type BreadthChartApi = {
  chart: IChartApi;
  advancersSeries: ISeriesApi<"Area">;
  declinersSeries: ISeriesApi<"Area">;
};

type BreadthReadout = {
  advancers: number;
  decliners: number;
};

function formatShare(share: number): string {
  return `${share.toFixed(1)}%`;
}

function toShare(count: number, instrumentCount: number): number {
  return instrumentCount > 0 ? (count / instrumentCount) * 100 : 0;
}

function addBreadthSeries(chart: IChartApi, colorVariable: string): ISeriesApi<"Area"> {
  const color = readCssColor(colorVariable);
  return chart.addSeries(AreaSeries, {
    lineColor: color,
    lineWidth: 2,
    topColor: withAlpha(color, 0.18),
    bottomColor: withAlpha(color, 0),
    priceLineVisible: false,
    lastValueVisible: false,
    priceFormat: { type: "custom", formatter: formatShare, minMove: 0.01 },
  });
}

function LegendItem({
  label,
  value,
  swatchClassName,
}: {
  label: string;
  value: number | null;
  swatchClassName: string;
}) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className={`inline-block h-0.5 w-3 ${swatchClassName}`} />
      <span className="text-muted">{label}</span>
      <span className="text-fg">{value === null ? "—" : formatShare(value)}</span>
    </span>
  );
}

function BreadthSeries({
  store,
  points,
  isStale,
}: {
  store: QuoteStore;
  points: MarketOverviewPoint[];
  isStale: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartApiRef = useRef<BreadthChartApi | null>(null);
  const lastTimeRef = useRef<UTCTimestamp | null>(null);
  const isHoveringRef = useRef(false);
  const [readout, setReadout] = useState<BreadthReadout | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const chart = createThemedChart(container, MARKET_CHART_HEIGHT_PX);
    const advancersSeries = addBreadthSeries(chart, "--color-up-strong");
    const declinersSeries = addBreadthSeries(chart, "--color-down-strong");
    advancersSeries.setData(
      points.map((point) => ({
        time: toChartTime(point.ts),
        value: toShare(point.advancers, point.instrumentCount),
      })),
    );
    declinersSeries.setData(
      points.map((point) => ({
        time: toChartTime(point.ts),
        value: toShare(point.decliners, point.instrumentCount),
      })),
    );
    lastTimeRef.current = points.length ? toChartTime(points[points.length - 1]!.ts) : null;
    chart.timeScale().fitContent();
    chartApiRef.current = { chart, advancersSeries, declinersSeries };

    const handleCrosshairMove = (params: MouseEventParams) => {
      isHoveringRef.current = params.time !== undefined;
      const advancers = params.seriesData.get(advancersSeries);
      const decliners = params.seriesData.get(declinersSeries);
      if (advancers && decliners && "value" in advancers && "value" in decliners) {
        setReadout({ advancers: advancers.value, decliners: decliners.value });
      }
    };
    chart.subscribeCrosshairMove(handleCrosshairMove);

    return () => {
      chart.unsubscribeCrosshairMove(handleCrosshairMove);
      chart.remove();
      chartApiRef.current = null;
    };
  }, [points]);

  const handleLivePoint = useCallback((point: MarketOverviewPoint) => {
    const chartApi = chartApiRef.current;
    if (!chartApi) return;
    const time = toChartTime(point.ts);
    if (lastTimeRef.current !== null && time < lastTimeRef.current) return;
    lastTimeRef.current = time;
    const advancersShare = toShare(point.advancers, point.instrumentCount);
    const declinersShare = toShare(point.decliners, point.instrumentCount);
    chartApi.advancersSeries.update({ time, value: advancersShare });
    chartApi.declinersSeries.update({ time, value: declinersShare });
    if (!isHoveringRef.current) {
      setReadout({ advancers: advancersShare, decliners: declinersShare });
    }
  }, []);
  useLiveMarketPoint(store, handleLivePoint, isStale);

  return (
    <>
      <p className="mb-2 flex min-h-5 flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs">
        <LegendItem
          label="Advancers"
          value={readout?.advancers ?? null}
          swatchClassName="bg-up-strong"
        />
        <LegendItem
          label="Decliners"
          value={readout?.decliners ?? null}
          swatchClassName="bg-down-strong"
        />
      </p>
      <div
        ref={containerRef}
        role="img"
        aria-label="Area chart of advancing and declining instruments over the last hour"
        style={{ height: MARKET_CHART_HEIGHT_PX }}
        className="min-w-0 font-mono"
      />
    </>
  );
}

export function MarketIndexChart({ store, isStale, ...panelProps }: MarketChartsProps) {
  return (
    <MarketChartPanel
      label="Market index"
      title="Market index"
      subtitle="average % change since the server-start baseline · last hour · live"
      isStale={isStale}
      {...panelProps}
    >
      {(points) => <IndexSeries store={store} points={points} isStale={isStale} />}
    </MarketChartPanel>
  );
}

export function MarketBreadthChart({ store, isStale, ...panelProps }: MarketChartsProps) {
  return (
    <MarketChartPanel
      label="Market breadth"
      title="Market breadth"
      subtitle="advancing vs declining · last hour · live"
      isStale={isStale}
      {...panelProps}
    >
      {(points) => <BreadthSeries store={store} points={points} isStale={isStale} />}
    </MarketChartPanel>
  );
}
