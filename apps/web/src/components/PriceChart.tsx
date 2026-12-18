"use client";

import { useEffect, useState } from "react";
import type { CandlePoint, Quote } from "@dash/shared";
import { useElementWidth } from "@/hooks/use-element-width";
import type { LiveTick } from "@/hooks/use-price-stream";
import {
  formatClockMinutes,
  formatPrice,
  formatSignedPercent,
  getChangeTextClass,
} from "@/lib/format";

const CHART_HEIGHT = 270;
const AXIS_WIDTH = 56;
const PLOT_TOP = 22;
const PLOT_BOTTOM = 244;
const TICK_SLOTS = 60;
const GRID_LINES = 5;
const LABEL_INTERVAL_MINUTES = 15;
const MILLISECONDS_PER_MINUTE = 60_000;
const CANDLE_REFETCH_MARGIN_MS = 1_000;

type PriceChartProps = {
  symbol: string | null;
  instrumentName: string | undefined;
  quote: Quote | undefined;
  ticks: LiveTick[];
  panelMessage: string | null;
  isStale: boolean;
};

type CandleState = {
  symbol: string;
  hasFailed: boolean;
  points: CandlePoint[];
};

function useCandlePoints(symbol: string | null) {
  const [candles, setCandles] = useState<CandleState | null>(null);

  useEffect(() => {
    if (!symbol) return;
    const controller = new AbortController();
    let refetchTimer: ReturnType<typeof setTimeout> | undefined;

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
        })
        .finally(() => {
          if (controller.signal.aborted) return;
          const now = Date.now();
          const nextMinuteStart =
            (Math.floor(now / MILLISECONDS_PER_MINUTE) + 1) * MILLISECONDS_PER_MINUTE;
          refetchTimer = setTimeout(loadCandles, nextMinuteStart - now + CANDLE_REFETCH_MARGIN_MS);
        });
    };

    loadCandles();
    return () => {
      controller.abort();
      clearTimeout(refetchTimer);
    };
  }, [symbol]);

  return candles?.symbol === symbol ? candles : null;
}

function PanelMessage({ text }: { text: string }) {
  return (
    <p className="flex h-[270px] items-center justify-center px-4 text-center text-sm text-muted">
      {text}
    </p>
  );
}

export function PriceChart({
  symbol,
  instrumentName,
  quote,
  ticks,
  panelMessage,
  isStale,
}: PriceChartProps) {
  const candles = useCandlePoints(symbol);
  const { ref, width } = useElementWidth<HTMLDivElement>();

  const candlePoints = candles?.points ?? [];
  const liveTicks = ticks.slice(-TICK_SLOTS);
  const lastPrice = quote?.price ?? liveTicks.at(-1)?.price ?? candlePoints.at(-1)?.close ?? null;

  let message = panelMessage;
  if (!message && symbol && !candles) message = `Loading candles for ${symbol}…`;
  if (!message && candles?.hasFailed)
    message = `Could not load candles for ${symbol}. The server returned an error.`;
  if (!message && candles && candlePoints.length === 0)
    message = `No candles for ${symbol} in the last hour`;

  const prices = [
    ...candlePoints.map((point) => point.close),
    ...liveTicks.map((tick) => tick.price),
    ...(lastPrice === null ? [] : [lastPrice]),
  ];
  const minPrice = prices.length ? Math.min(...prices) : 0;
  const maxPrice = prices.length ? Math.max(...prices) : 1;
  const padding = (maxPrice - minPrice || 1) * 0.08;
  const lowBound = minPrice - padding;
  const highBound = maxPrice + padding;

  const plotWidth = Math.max(0, width - AXIS_WIDTH);
  const slotWidth = plotWidth / (candlePoints.length + TICK_SLOTS);
  const getX = (index: number) => (index + 0.5) * slotWidth;
  const getY = (price: number) =>
    PLOT_BOTTOM - ((price - lowBound) / (highBound - lowBound)) * (PLOT_BOTTOM - PLOT_TOP);

  const plotted = [
    ...candlePoints.map((point, index) => ({
      x: getX(index),
      y: getY(point.close),
      ts: point.ts,
      price: point.close,
    })),
    ...liveTicks.map((tick, index) => ({
      x: getX(candlePoints.length + index),
      y: getY(tick.price),
      ts: tick.ts,
      price: tick.price,
    })),
  ];
  const linePath = plotted
    .map((point, index) => `${index === 0 ? "M" : "L"}${point.x},${point.y}`)
    .join(" ");
  const first = plotted[0];
  const last = plotted.at(-1);
  const areaPath =
    first && last ? `${linePath} L${last.x},${PLOT_BOTTOM} L${first.x},${PLOT_BOTTOM} Z` : "";
  const boundaryX = candlePoints.length * slotWidth;
  const lastY = lastPrice === null ? null : getY(lastPrice);
  const timeLabels = candlePoints
    .map((point, index) => ({ point, index }))
    .filter(({ point }) => new Date(point.ts).getMinutes() % LABEL_INTERVAL_MINUTES === 0);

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
        <div ref={ref} className="min-w-0 overflow-hidden">
          {message ? (
            <PanelMessage text={message} />
          ) : (
            width > 0 &&
            lastY !== null &&
            last && (
              <svg
                width={width}
                height={CHART_HEIGHT}
                viewBox={`0 0 ${width} ${CHART_HEIGHT}`}
                className="block max-w-full"
                role="img"
                aria-label={`Price of ${symbol} over the last hour and live ticks`}
              >
                <rect
                  x={boundaryX}
                  y={PLOT_TOP - 10}
                  width={plotWidth - boundaryX}
                  height={PLOT_BOTTOM - PLOT_TOP + 10}
                  className="fill-accent-live"
                />
                <line
                  x1={boundaryX}
                  x2={boundaryX}
                  y1={PLOT_TOP - 10}
                  y2={PLOT_BOTTOM}
                  strokeDasharray="4 4"
                  className="stroke-muted"
                  strokeOpacity={0.6}
                />
                <text x={6} y={14} fontSize={11} className="fill-muted">
                  candles · close
                </text>
                <text x={boundaryX + 6} y={14} fontSize={11} className="fill-muted">
                  live ticks
                </text>
                {Array.from({ length: GRID_LINES }, (_, index) => {
                  const y = PLOT_TOP + ((PLOT_BOTTOM - PLOT_TOP) * index) / (GRID_LINES - 1);
                  const price = highBound - ((highBound - lowBound) * index) / (GRID_LINES - 1);
                  const isNearLastPrice = lastY !== null && Math.abs(y - lastY) < 12;
                  return (
                    <g key={index}>
                      <line
                        x1={0}
                        x2={plotWidth}
                        y1={y}
                        y2={y}
                        strokeDasharray="3 4"
                        className="stroke-divider"
                      />
                      {!isNearLastPrice && (
                        <text
                          x={plotWidth + 8}
                          y={y + 4}
                          fontSize={11}
                          className="fill-muted font-mono"
                        >
                          {formatPrice(price)}
                        </text>
                      )}
                    </g>
                  );
                })}
                <path d={areaPath} className="fill-accent" fillOpacity={0.07} />
                <path
                  d={linePath}
                  fill="none"
                  strokeWidth={2}
                  strokeLinejoin="round"
                  className="stroke-accent"
                />
                <line
                  x1={0}
                  x2={plotWidth}
                  y1={lastY}
                  y2={lastY}
                  strokeOpacity={0.35}
                  className="stroke-accent"
                />
                <rect
                  x={plotWidth + 2}
                  y={lastY - 9}
                  width={AXIS_WIDTH - 2}
                  height={18}
                  rx={3}
                  className="fill-accent"
                />
                <text
                  x={plotWidth + 8}
                  y={lastY + 4}
                  fontSize={11}
                  className="fill-white font-mono"
                >
                  {lastPrice === null ? "" : formatPrice(lastPrice)}
                </text>
                <circle cx={last.x} cy={last.y} r={5} className="end-dot-pulse fill-accent" />
                <circle
                  cx={last.x}
                  cy={last.y}
                  r={5}
                  strokeWidth={2}
                  className="fill-accent stroke-white"
                />
                {plotted.map((point, index) => (
                  <circle key={index} cx={point.x} cy={point.y} r={6} fill="transparent">
                    <title>{`${formatClockMinutes(point.ts)} · ${formatPrice(point.price)}`}</title>
                  </circle>
                ))}
                {timeLabels.map(({ point, index }) => (
                  <text
                    key={point.ts}
                    x={getX(index)}
                    y={CHART_HEIGHT - 6}
                    fontSize={11}
                    textAnchor="middle"
                    className="fill-muted font-mono"
                  >
                    {formatClockMinutes(point.ts)}
                  </text>
                ))}
              </svg>
            )
          )}
        </div>
      </div>
    </section>
  );
}
