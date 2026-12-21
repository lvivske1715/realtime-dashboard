"use client";

import { useEffect, useRef, useState } from "react";
import {
  CandlestickSeries,
  ColorType,
  LineSeries,
  createChart,
  type CandlestickData,
  type IChartApi,
  type ISeriesApi,
  type LineData,
  type MouseEventParams,
  type UTCTimestamp,
} from "lightweight-charts";
import type { CandlePoint, Quote } from "@dash/shared";
import type { LiveTick } from "@/lib/quote-store";
import { applyTickToCandles, calculateMovingAverage } from "@/lib/live-candles";
import { formatPrice, formatSignedPercent, getChangeTextClass } from "@/lib/format";
import {
  AXIS_FONT_SIZE_PX,
  CANDLES_RETRY_DELAY_MS,
  CHART_HEIGHT_PX,
  MILLISECONDS_PER_SECOND,
  MOVING_AVERAGES,
  SECONDS_PER_MINUTE,
} from "@/constants/price-chart.constants";

type PriceChartProps = {
  symbol: string | null;
  instrumentName: string | undefined;
  quote: Quote | undefined;
  ticks: LiveTick[];
  snapshotId: number;
  panelMessage: string | null;
  isStale: boolean;
};

type CandleState = {
  symbol: string;
  hasFailed: boolean;
  points: CandlePoint[];
};

type CandleReadout = {
  candle: CandlePoint;
  averages: (number | null)[];
};

type ReadoutForCandles = {
  candles: CandlePoint[];
  readout: CandleReadout;
};

type CandleChartApi = {
  chart: IChartApi;
  candleSeries: ISeriesApi<"Candlestick">;
  averageSeries: ISeriesApi<"Line">[];
};

function useCandlePoints(symbol: string | null, snapshotId: number) {
  const [candles, setCandles] = useState<CandleState | null>(null);

  useEffect(() => {
    if (!symbol) return;
    const controller = new AbortController();
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    const loadCandles = () => {
      fetch(`/api/candles/${symbol}`, { signal: controller.signal })
        .then((response) => {
          if (!response.ok) throw new Error(`candles request failed with ${response.status}`);
          return response.json() as Promise<CandlePoint[]>;
        })
        .then((points) => setCandles({ symbol, hasFailed: false, points }))
        .catch(() => {
          if (controller.signal.aborted) return;
          setCandles((current) =>
            current?.symbol === symbol && !current.hasFailed
              ? current
              : { symbol, hasFailed: true, points: [] },
          );
          retryTimer = setTimeout(loadCandles, CANDLES_RETRY_DELAY_MS);
        });
    };
    loadCandles();

    return () => {
      controller.abort();
      clearTimeout(retryTimer);
    };
  }, [symbol, snapshotId]);

  return candles?.symbol === symbol ? candles : null;
}

function toChartTime(timestamp: number): UTCTimestamp {
  const offsetSeconds = new Date(timestamp).getTimezoneOffset() * SECONDS_PER_MINUTE;
  return (timestamp / MILLISECONDS_PER_SECOND - offsetSeconds) as UTCTimestamp;
}

function toCandlestickData(candle: CandlePoint): CandlestickData<UTCTimestamp> {
  return {
    time: toChartTime(candle.ts),
    open: candle.open,
    high: candle.high,
    low: candle.low,
    close: candle.close,
  };
}

function buildReadout(candles: CandlePoint[], index: number): CandleReadout {
  return {
    candle: candles[index]!,
    averages: MOVING_AVERAGES.map(({ period }) => calculateMovingAverage(candles, period, index)),
  };
}

function buildAverageData(candles: CandlePoint[], period: number): LineData<UTCTimestamp>[] {
  const points: LineData<UTCTimestamp>[] = [];
  candles.forEach((candle, index) => {
    const value = calculateMovingAverage(candles, period, index);
    if (value !== null) points.push({ time: toChartTime(candle.ts), value });
  });
  return points;
}

function readCssColor(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function setChartCandles(chartApi: CandleChartApi, candles: CandlePoint[]): void {
  chartApi.candleSeries.setData(candles.map(toCandlestickData));
  MOVING_AVERAGES.forEach(({ period }, averageIndex) =>
    chartApi.averageSeries[averageIndex]!.setData(buildAverageData(candles, period)),
  );
}

function createCandleChart(container: HTMLElement): CandleChartApi {
  const mutedColor = readCssColor("--color-muted");
  const gridColor = readCssColor("--color-divider");
  const borderColor = readCssColor("--color-border");
  const upColor = readCssColor("--color-up-strong");
  const downColor = readCssColor("--color-down-strong");

  const chart = createChart(container, {
    autoSize: true,
    layout: {
      background: { type: ColorType.Solid, color: readCssColor("--color-panel") },
      textColor: mutedColor,
      fontFamily: getComputedStyle(container).fontFamily,
      fontSize: AXIS_FONT_SIZE_PX,
    },
    grid: { vertLines: { color: gridColor }, horzLines: { color: gridColor } },
    rightPriceScale: { borderColor },
    timeScale: { borderColor, timeVisible: true, secondsVisible: false },
  });
  const candleSeries = chart.addSeries(CandlestickSeries, {
    upColor,
    downColor,
    wickUpColor: upColor,
    wickDownColor: downColor,
    borderVisible: false,
  });
  const averageOptions = {
    lineWidth: 2,
    priceLineVisible: false,
    lastValueVisible: false,
    crosshairMarkerVisible: false,
  } as const;
  const averageSeries = MOVING_AVERAGES.map(({ colorVariable }) =>
    chart.addSeries(LineSeries, { ...averageOptions, color: readCssColor(colorVariable) }),
  );
  return { chart, candleSeries, averageSeries };
}

function PanelMessage({ text }: { text: string }) {
  return (
    <p className="flex h-[270px] items-center justify-center px-4 text-center text-sm text-muted">
      {text}
    </p>
  );
}

function LegendItem({
  label,
  value,
  swatchClassName,
}: {
  label: string;
  value: number | null;
  swatchClassName?: string;
}) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {swatchClassName && (
        <span aria-hidden="true" className={`inline-block h-0.5 w-3 ${swatchClassName}`} />
      )}
      <span className="text-muted">{label}</span>
      <span className="text-fg">{value === null ? "—" : formatPrice(value)}</span>
    </span>
  );
}

function CandleChart({
  candles,
  ticks,
  symbol,
}: {
  candles: CandlePoint[];
  ticks: LiveTick[];
  symbol: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartApiRef = useRef<CandleChartApi | null>(null);
  const liveCandlesRef = useRef<CandlePoint[]>([]);
  const loadedCandlesRef = useRef<CandlePoint[] | null>(null);
  const lastTickTsRef = useRef(0);
  const isHoveringRef = useRef(false);
  const [readoutForCandles, setReadoutForCandles] = useState<ReadoutForCandles | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const chartApi = createCandleChart(container);
    chartApiRef.current = chartApi;

    const handleCrosshairMove = (params: MouseEventParams) => {
      const loadedCandles = loadedCandlesRef.current;
      const liveCandles = liveCandlesRef.current;
      const isOverCandle =
        params.time !== undefined && params.seriesData.has(chartApi.candleSeries);
      isHoveringRef.current = isOverCandle;
      const index = isOverCandle
        ? liveCandles.findIndex((candle) => toChartTime(candle.ts) === params.time)
        : liveCandles.length - 1;
      if (loadedCandles && index >= 0)
        setReadoutForCandles({
          candles: loadedCandles,
          readout: buildReadout(liveCandles, index),
        });
    };
    chartApi.chart.subscribeCrosshairMove(handleCrosshairMove);

    return () => {
      chartApi.chart.unsubscribeCrosshairMove(handleCrosshairMove);
      chartApi.chart.remove();
      chartApiRef.current = null;
      loadedCandlesRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chartApi = chartApiRef.current;
    if (!chartApi) return;
    loadedCandlesRef.current = candles;
    liveCandlesRef.current = candles;
    lastTickTsRef.current = 0;
    setChartCandles(chartApi, candles);
    chartApi.chart.timeScale().fitContent();
  }, [candles]);

  useEffect(() => {
    const chartApi = chartApiRef.current;
    if (!chartApi) return;
    const newTicks = ticks.filter((tick) => tick.ts > lastTickTsRef.current);
    if (newTicks.length === 0) return;
    lastTickTsRef.current = newTicks[newTicks.length - 1]!.ts;

    const previousCandles = liveCandlesRef.current;
    let liveCandles = previousCandles;
    for (const tick of newTicks) liveCandles = applyTickToCandles(liveCandles, tick);
    liveCandlesRef.current = liveCandles;

    const lastIndex = liveCandles.length - 1;
    const lastCandle = liveCandles[lastIndex]!;
    const time = toChartTime(lastCandle.ts);
    const readout = buildReadout(liveCandles, lastIndex);
    if (liveCandles[0] !== previousCandles[0]) {
      setChartCandles(chartApi, liveCandles);
    } else {
      chartApi.candleSeries.update(toCandlestickData(lastCandle));
      readout.averages.forEach((value, averageIndex) => {
        if (value !== null) chartApi.averageSeries[averageIndex]!.update({ time, value });
      });
    }
    if (!isHoveringRef.current) setReadoutForCandles({ candles, readout });
  }, [candles, ticks]);

  const shownReadout =
    readoutForCandles?.candles === candles
      ? readoutForCandles.readout
      : candles.length > 0
        ? buildReadout(candles, candles.length - 1)
        : null;

  return (
    <>
      <p
        className="mb-2 flex min-h-5 flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs"
        aria-label={`Candle values for ${symbol}`}
      >
        {shownReadout && (
          <>
            <LegendItem label="O" value={shownReadout.candle.open} />
            <LegendItem label="H" value={shownReadout.candle.high} />
            <LegendItem label="L" value={shownReadout.candle.low} />
            <LegendItem label="C" value={shownReadout.candle.close} />
            {MOVING_AVERAGES.map(({ period, swatchClassName }, averageIndex) => (
              <LegendItem
                key={period}
                label={`MA(${period})`}
                value={shownReadout.averages[averageIndex] ?? null}
                swatchClassName={swatchClassName}
              />
            ))}
          </>
        )}
      </p>
      <div
        ref={containerRef}
        role="img"
        aria-label={`Candlestick chart of ${symbol} over the last hour`}
        style={{ height: CHART_HEIGHT_PX }}
        className="min-w-0 font-mono"
      />
    </>
  );
}

export function PriceChart({
  symbol,
  instrumentName,
  quote,
  ticks,
  snapshotId,
  panelMessage,
  isStale,
}: PriceChartProps) {
  const candles = useCandlePoints(symbol, snapshotId);

  const candlePoints = candles?.points ?? [];
  const lastPrice = quote?.price ?? ticks.at(-1)?.price ?? candlePoints.at(-1)?.close ?? null;

  let message = panelMessage;
  if (!message && symbol && !candles) message = `Loading candles for ${symbol}…`;
  if (!message && candles?.hasFailed)
    message = `Could not load candles for ${symbol}. The server returned an error.`;
  if (!message && candles && candlePoints.length === 0)
    message = `No candles for ${symbol} in the last hour`;

  return (
    <section
      aria-label="Price chart"
      aria-busy={isStale}
      className="min-w-0 flex-[999_1_640px] rounded-xl border border-border bg-panel p-5"
    >
      <div className={`transition-opacity ${isStale ? "opacity-50" : ""}`}>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="flex items-baseline gap-2 text-sm font-semibold">
              <span className="font-mono text-[15px]">{symbol ?? "—"}</span>
              {symbol && (
                <span className="text-xs font-medium text-muted">
                  {instrumentName ?? "name unavailable"} · last hour
                </span>
              )}
            </h2>
          </div>
          {lastPrice !== null && (
            <p className="flex items-baseline gap-3">
              <span className="font-mono text-[28px] font-semibold tracking-[-0.02em]">
                {formatPrice(lastPrice)}
              </span>
              {quote && (
                <span
                  className={`font-mono text-sm font-semibold ${getChangeTextClass(quote.change)}`}
                >
                  {quote.change > 0 ? "▲" : quote.change < 0 ? "▼" : ""}{" "}
                  {formatSignedPercent(quote.change)}
                </span>
              )}
            </p>
          )}
        </div>
        {message ? (
          <PanelMessage text={message} />
        ) : (
          symbol && (
            <CandleChart key={symbol} candles={candlePoints} ticks={ticks} symbol={symbol} />
          )
        )}
      </div>
    </section>
  );
}
