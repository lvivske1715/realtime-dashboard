export function formatPrice(price: number): string {
  return price.toFixed(2);
}

export function formatSignedPercent(percent: number): string {
  return `${percent > 0 ? "+" : ""}${percent.toFixed(2)}%`;
}

export function formatWholeNumber(value: number): string {
  return value.toLocaleString("en-US");
}

function padNumber(value: number, length = 2): string {
  return String(value).padStart(length, "0");
}

export function formatClockMinutes(ts: number): string {
  const date = new Date(ts);
  return `${padNumber(date.getHours())}:${padNumber(date.getMinutes())}`;
}

export function formatClockMilliseconds(ts: number): string {
  const date = new Date(ts);
  return `${formatClockMinutes(ts)}:${padNumber(date.getSeconds())}.${padNumber(date.getMilliseconds(), 3)}`;
}

export function getChangeTextClass(change: number): string {
  if (change > 0) return "text-up";
  if (change < 0) return "text-down";
  return "text-muted";
}
