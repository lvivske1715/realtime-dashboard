"use client";

import { useMemo } from "react";
import type { Quote } from "@dash/shared";
import { useElementWidth } from "@/hooks/use-element-width";
import { formatSignedPercent, formatWholeNumber, getChangeTextClass } from "@/lib/format";
import {
  BAR_GAP,
  BAR_RADIUS,
  BIN_COUNT,
  BIN_STEP_PERCENT,
  CHART_HEIGHT,
  PLOT_BOTTOM,
  PLOT_TOP,
  RANGE_PERCENT,
} from "@/constants/change-histogram.constants";

type ChangeHistogramProps = {
  quotes: Quote[];
  selectedQuote: Quote | undefined;
  panelMessage: string | null;
  isStale: boolean;
};

function getBinPosition(change: number): number {
  const clamped = Math.min(RANGE_PERCENT, Math.max(-RANGE_PERCENT, change));
  return (clamped + RANGE_PERCENT) / BIN_STEP_PERCENT;
}

function getBinIndex(change: number): number {
  return Math.min(BIN_COUNT - 1, Math.floor(getBinPosition(change)));
}

function buildBarPath(x: number, y: number, width: number, height: number): string {
  const radius = Math.min(BAR_RADIUS, width / 2, height);
  return `M${x},${y + height} V${y + radius} Q${x},${y} ${x + radius},${y} H${x + width - radius} Q${x + width},${y} ${x + width},${y + radius} V${y + height} Z`;
}

function formatBinBound(percent: number): string {
  return `${percent > 0 ? "+" : ""}${percent}%`;
}

function selectKthSmallest(values: Float64Array, targetIndex: number): number {
  let low = 0;
  let high = values.length - 1;
  while (low < high) {
    const pivot = values[(low + high) >> 1]!;
    let left = low;
    let right = high;
    while (left <= right) {
      while (values[left]! < pivot) left += 1;
      while (values[right]! > pivot) right -= 1;
      if (left <= right) {
        const swapped = values[left]!;
        values[left] = values[right]!;
        values[right] = swapped;
        left += 1;
        right -= 1;
      }
    }
    if (targetIndex <= right) high = right;
    else if (targetIndex >= left) low = left;
    else break;
  }
  return values[targetIndex]!;
}

function summarizeChanges(quotes: Quote[]) {
  const binCounts = new Array<number>(BIN_COUNT).fill(0);
  const changes = new Float64Array(quotes.length);
  let risingCount = 0;
  let fallingCount = 0;
  quotes.forEach((quote, index) => {
    const binIndex = getBinIndex(quote.change);
    binCounts[binIndex] = (binCounts[binIndex] ?? 0) + 1;
    if (quote.change > 0) risingCount += 1;
    if (quote.change < 0) fallingCount += 1;
    changes[index] = quote.change;
  });
  const middleIndex = Math.floor(changes.length / 2);
  let medianChange = 0;
  if (changes.length) {
    const upperMiddle = selectKthSmallest(changes, middleIndex);
    if (changes.length % 2 === 0) {
      let lowerMiddle = -Infinity;
      for (let index = 0; index < middleIndex; index += 1) {
        if (changes[index]! > lowerMiddle) lowerMiddle = changes[index]!;
      }
      medianChange = (lowerMiddle + upperMiddle) / 2;
    } else {
      medianChange = upperMiddle;
    }
  }
  return { binCounts, risingCount, fallingCount, medianChange };
}

export function ChangeHistogram({
  quotes,
  selectedQuote,
  panelMessage,
  isStale,
}: ChangeHistogramProps) {
  const { ref, width } = useElementWidth<HTMLDivElement>();

  const { binCounts, risingCount, fallingCount, medianChange } = useMemo(
    () => summarizeChanges(quotes),
    [quotes],
  );

  const maxCount = Math.max(1, ...binCounts);
  const binWidth = width / BIN_COUNT;
  const markerX = selectedQuote ? (getBinPosition(selectedQuote.change) * width) / BIN_COUNT : null;
  const markerLabel = selectedQuote
    ? `${selectedQuote.symbol} ${formatSignedPercent(selectedQuote.change)}`
    : "";
  const markerLabelWidth = markerLabel.length * 6.6 + 8;
  const markerLabelX =
    markerX === null
      ? 0
      : Math.min(Math.max(markerX - markerLabelWidth / 2, 0), width - markerLabelWidth);

  const axisLabels = [
    { text: "≤ −6%", position: 0, anchor: "start" as const },
    { text: "−3%", position: 6, anchor: "middle" as const },
    { text: "0", position: 12, anchor: "middle" as const },
    { text: "+3%", position: 18, anchor: "middle" as const },
    { text: "≥ +6%", position: 24, anchor: "end" as const },
  ];

  return (
    <section
      aria-label="Change distribution"
      aria-busy={isStale}
      className="min-w-0 flex-[1_1_380px] rounded-xl border border-border bg-panel p-5"
    >
      <div className={`transition-opacity ${isStale ? "opacity-50" : ""}`}>
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">Change distribution</h2>
            <p className="text-xs font-medium text-muted">
              % change since the server-start baseline, all {formatWholeNumber(quotes.length)}{" "}
              instruments · live
            </p>
          </div>
          <span className="rounded-full bg-divider px-2 py-1 font-mono text-xs text-muted">
            0.5% bins
          </span>
        </div>
        <div ref={ref}>
          {panelMessage ? (
            <p className="flex h-[190px] items-center justify-center px-4 text-center text-sm text-muted">
              {panelMessage}
            </p>
          ) : (
            <>
              <dl className="mb-2 flex gap-6 text-xs font-medium text-muted">
                <div>
                  <dt>Median</dt>
                  <dd
                    className={`font-mono text-sm font-semibold ${getChangeTextClass(medianChange)}`}
                  >
                    {formatSignedPercent(medianChange)}
                  </dd>
                </div>
                <div>
                  <dt>Rising</dt>
                  <dd className="font-mono text-sm font-semibold text-up">
                    {formatWholeNumber(risingCount)}
                  </dd>
                </div>
                <div>
                  <dt>Falling</dt>
                  <dd className="font-mono text-sm font-semibold text-down">
                    {formatWholeNumber(fallingCount)}
                  </dd>
                </div>
              </dl>
              <div>
                {width > 0 && (
                  <svg
                    width={width}
                    height={CHART_HEIGHT}
                    role="img"
                    aria-label="Histogram of percent change across all instruments"
                  >
                    {binCounts.map((count, index) => {
                      const barHeight = (count / maxCount) * (PLOT_BOTTOM - PLOT_TOP);
                      const lowerBound = index * BIN_STEP_PERCENT - RANGE_PERCENT;
                      return (
                        <path
                          key={index}
                          d={buildBarPath(
                            index * binWidth + BAR_GAP / 2,
                            PLOT_BOTTOM - barHeight,
                            Math.max(1, binWidth - BAR_GAP),
                            barHeight,
                          )}
                          className={index < BIN_COUNT / 2 ? "fill-down-bar" : "fill-up-bar"}
                        >
                          <title>{`${formatBinBound(lowerBound)} to ${formatBinBound(lowerBound + BIN_STEP_PERCENT)}: ${formatWholeNumber(count)}`}</title>
                        </path>
                      );
                    })}
                    <line x1={0} x2={width} y1={PLOT_BOTTOM} y2={PLOT_BOTTOM} stroke="#d5d9e0" />
                    {markerX !== null && (
                      <g>
                        <line
                          x1={markerX}
                          x2={markerX}
                          y1={PLOT_TOP - 4}
                          y2={PLOT_BOTTOM}
                          strokeWidth={1.5}
                          className="stroke-accent"
                        />
                        <rect
                          x={markerLabelX}
                          y={2}
                          width={markerLabelWidth}
                          height={18}
                          rx={3}
                          className="fill-accent"
                        />
                        <text
                          x={markerLabelX + 4}
                          y={15}
                          fontSize={11}
                          className="fill-white font-mono"
                        >
                          {markerLabel}
                        </text>
                      </g>
                    )}
                    {axisLabels.map((label) => (
                      <text
                        key={label.text}
                        x={(label.position * width) / BIN_COUNT}
                        y={CHART_HEIGHT - 8}
                        fontSize={11}
                        textAnchor={label.anchor}
                        className="fill-muted font-mono"
                      >
                        {label.text}
                      </text>
                    ))}
                  </svg>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
