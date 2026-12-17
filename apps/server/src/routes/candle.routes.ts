import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { CandlePoint } from "@dash/shared";

const symbolParamsSchema = z.object({
  symbol: z.string().regex(/^[A-Z]{1,8}$/),
});

export type CandleRoutesOptions = {
  loadCandlePoints: (symbol: string) => Promise<CandlePoint[]>;
};

export async function candleRoutes(app: FastifyInstance, options: CandleRoutesOptions) {
  app.get("/candles/:symbol", async (req, reply) => {
    const params = symbolParamsSchema.safeParse(req.params);
    if (!params.success) return reply.code(400).send({ error: "invalid_symbol" });
    return options.loadCandlePoints(params.data.symbol);
  });
}
