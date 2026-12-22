import type { Quote } from "@dash/shared";
import { TOP_MOVERS_SIZE } from "../constants/top-movers.constants";

export type MoverDirection = "gainers" | "losers";

export type TopMovers = {
  gainers: Quote[];
  losers: Quote[];
};

export const EMPTY_TOP_MOVERS: TopMovers = { gainers: [], losers: [] };

function compareRank(direction: MoverDirection, left: Quote, right: Quote): number {
  const difference =
    direction === "gainers" ? right.change - left.change : left.change - right.change;
  if (difference !== 0) return difference;
  return left.symbol < right.symbol ? -1 : left.symbol > right.symbol ? 1 : 0;
}

function insertRanked(
  ranked: Quote[],
  quote: Quote,
  direction: MoverDirection,
  size: number,
): void {
  if (ranked.length === size && compareRank(direction, quote, ranked[size - 1]!) >= 0) return;
  let position = ranked.length;
  while (position > 0 && compareRank(direction, quote, ranked[position - 1]!) < 0) position -= 1;
  ranked.splice(position, 0, quote);
  if (ranked.length > size) ranked.pop();
}

export function buildTopMovers(
  quotes: Quote[],
  direction: MoverDirection,
  size = TOP_MOVERS_SIZE,
): Quote[] {
  const ranked: Quote[] = [];
  for (const quote of quotes) insertRanked(ranked, quote, direction, size);
  return ranked;
}

export function updateTopMovers(
  current: Quote[],
  changedQuotes: Quote[],
  allQuotes: Quote[],
  direction: MoverDirection,
  size = TOP_MOVERS_SIZE,
): Quote[] {
  const threshold = current.length === size ? current[size - 1]! : null;
  const currentSymbols = new Set(current.map((quote) => quote.symbol));
  const changedBySymbol = new Map(changedQuotes.map((quote) => [quote.symbol, quote]));

  let hasMemberFallenBelowThreshold = false;
  const candidates: Quote[] = [];
  for (const member of current) {
    const updated = changedBySymbol.get(member.symbol) ?? member;
    if (threshold && compareRank(direction, updated, threshold) > 0) {
      hasMemberFallenBelowThreshold = true;
    }
    candidates.push(updated);
  }

  if (hasMemberFallenBelowThreshold) return buildTopMovers(allQuotes, direction, size);

  for (const quote of changedQuotes) {
    if (currentSymbols.has(quote.symbol)) continue;
    if (threshold && compareRank(direction, quote, threshold) >= 0) continue;
    candidates.push(quote);
  }

  const ranked: Quote[] = [];
  for (const quote of candidates) insertRanked(ranked, quote, direction, size);

  const isUnchanged =
    ranked.length === current.length && ranked.every((quote, index) => quote === current[index]);
  return isUnchanged ? current : ranked;
}
