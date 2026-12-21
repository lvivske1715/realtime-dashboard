export const MILLISECONDS_PER_MINUTE = 60_000;

export function getMinuteStart(timestamp: number): number {
  return Math.floor(timestamp / MILLISECONDS_PER_MINUTE) * MILLISECONDS_PER_MINUTE;
}
