import type { FastifyInstance } from "fastify";
import type { MarketOverviewPoint } from "@dash/shared";

export type MarketRoutesOptions = {
  loadMarketOverview: () => Promise<MarketOverviewPoint[]>;
};

export async function marketRoutes(app: FastifyInstance, options: MarketRoutesOptions) {
  app.get("/market/overview", async () => options.loadMarketOverview());
}
