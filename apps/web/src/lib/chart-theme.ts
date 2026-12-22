import { ColorType, createChart, type IChartApi, type UTCTimestamp } from "lightweight-charts";
import {
  AXIS_FONT_SIZE_PX,
  MILLISECONDS_PER_SECOND,
  SECONDS_PER_MINUTE,
} from "../constants/chart-theme.constants";

export function toChartTime(timestamp: number): UTCTimestamp {
  const offsetSeconds = new Date(timestamp).getTimezoneOffset() * SECONDS_PER_MINUTE;
  return (timestamp / MILLISECONDS_PER_SECOND - offsetSeconds) as UTCTimestamp;
}

export function readCssColor(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export function withAlpha(hexColor: string, alpha: number): string {
  const red = parseInt(hexColor.slice(1, 3), 16);
  const green = parseInt(hexColor.slice(3, 5), 16);
  const blue = parseInt(hexColor.slice(5, 7), 16);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

export function createThemedChart(container: HTMLElement, height: number): IChartApi {
  const borderColor = readCssColor("--color-border");
  const gridColor = readCssColor("--color-divider");
  return createChart(container, {
    autoSize: true,
    height,
    layout: {
      attributionLogo: false,
      background: { type: ColorType.Solid, color: readCssColor("--color-panel") },
      textColor: readCssColor("--color-muted"),
      fontFamily: getComputedStyle(container).fontFamily,
      fontSize: AXIS_FONT_SIZE_PX,
    },
    grid: { vertLines: { color: gridColor }, horzLines: { color: gridColor } },
    rightPriceScale: { borderColor },
    timeScale: { borderColor, timeVisible: true, secondsVisible: false },
  });
}
