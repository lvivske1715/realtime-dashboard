import { getMinuteStart } from "./get-minute-start";
import type { MarketOverviewPoint } from "./market-overview.types";
import type { Quote } from "./stream-message.types";

export function computeMarketPoint(quotes: Quote[], timestamp: number): MarketOverviewPoint | null {
  if (quotes.length === 0) return null;
  let changeTotal = 0;
  let advancers = 0;
  let decliners = 0;
  for (const quote of quotes) {
    changeTotal += quote.change;
    if (quote.change > 0) advancers += 1;
    else if (quote.change < 0) decliners += 1;
  }
  return {
    ts: getMinuteStart(timestamp),
    averageChange: changeTotal / quotes.length,
    advancers,
    decliners,
    instrumentCount: quotes.length,
  };
}
