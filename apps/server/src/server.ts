import Fastify from "fastify";
import type { AddressInfo } from "node:net";
import type { Duplex } from "node:stream";
import type { CandlePoint, InstrumentName, MarketOverviewPoint } from "@dash/shared";
import { createPriceStream, type PriceStreamOptions } from "./price-stream";
import { candleRoutes } from "./routes/candle.routes";
import { healthRoutes } from "./routes/health.routes";
import { instrumentRoutes } from "./routes/instrument.routes";
import { marketRoutes } from "./routes/market.routes";

const WS_PATH = "/ws";

export type ServerOptions = PriceStreamOptions & {
  loadCandlePoints: (symbol: string) => Promise<CandlePoint[]>;
  loadMarketOverview: () => Promise<MarketOverviewPoint[]>;
  instrumentNames: InstrumentName[];
};

export type AppServer = {
  port: number;
  close: () => Promise<void>;
};

function rejectUpgrade(socket: Duplex, status: string) {
  socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
  socket.destroy();
}

export async function startServer(port: number, options: ServerOptions): Promise<AppServer> {
  const { loadCandlePoints, loadMarketOverview, instrumentNames, ...streamOptions } = options;
  const app = Fastify();
  app.setErrorHandler((error, _req, reply) => {
    const statusCode = (error as { statusCode?: number }).statusCode ?? 500;
    if (statusCode >= 500) {
      console.error(error);
      return reply.code(500).send({ error: "internal_error" });
    }
    return reply.send(error);
  });
  app.register(healthRoutes);
  app.register(candleRoutes, { loadCandlePoints });
  app.register(marketRoutes, { loadMarketOverview });
  app.register(instrumentRoutes, { instrumentNames });
  app.setNotFoundHandler(async (_req, reply) => reply.code(404).send({ error: "not_found" }));

  const stream = createPriceStream(streamOptions);

  app.server.on("upgrade", (req, socket, head) => {
    const { pathname } = new URL(req.url ?? "", "http://localhost");
    if (pathname !== WS_PATH) {
      rejectUpgrade(socket, "404 Not Found");
      return;
    }
    stream.handleUpgrade(req, socket, head);
  });

  await app.listen({ port, host: "::" });

  return {
    port: (app.server.address() as AddressInfo).port,
    close: async () => {
      await stream.close();
      await app.close();
    },
  };
}
