import type { FastifyInstance } from "fastify";
import type { InstrumentName } from "@dash/shared";

export type InstrumentRoutesOptions = {
  instrumentNames: InstrumentName[];
};

export async function instrumentRoutes(app: FastifyInstance, options: InstrumentRoutesOptions) {
  app.get("/instruments", async (_req, reply) => {
    reply.header("Cache-Control", "public, max-age=300");
    return options.instrumentNames;
  });
}
