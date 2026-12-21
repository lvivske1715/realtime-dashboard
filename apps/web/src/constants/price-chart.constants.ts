export const CHART_HEIGHT_PX = 270;
export const AXIS_FONT_SIZE_PX = 11;
export const CANDLES_RETRY_DELAY_MS = 10_000;
export const MILLISECONDS_PER_SECOND = 1_000;
export const SECONDS_PER_MINUTE = 60;
export const MOVING_AVERAGES = [
  { period: 7, colorVariable: "--color-accent", swatchClassName: "bg-accent" },
  { period: 25, colorVariable: "--color-average-slow", swatchClassName: "bg-average-slow" },
] as const;
