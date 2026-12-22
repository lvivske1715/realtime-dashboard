export const CHART_HEIGHT_PX = 270;
export const CANDLES_RETRY_DELAY_MS = 10_000;
export const MOVING_AVERAGES = [
  { period: 7, colorVariable: "--color-accent", swatchClassName: "bg-accent" },
  { period: 25, colorVariable: "--color-average-slow", swatchClassName: "bg-average-slow" },
] as const;
