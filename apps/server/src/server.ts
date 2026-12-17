import Fastify from "fastify";
import type { AddressInfo } from "node:net";
import type { Duplex } from "node:stream";
import { createPriceStream, type PriceStreamOptions } from "./price-stream";
import { healthRoutes } from "./routes/health.routes";

const WS_PATH = "/ws";

export type ServerOptions = PriceStreamOptions;

export type AppServer = {
  port: number;
  close: () => Promise<void>;
};

function rejectUpgrade(socket: Duplex, status: string) {
  socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
  socket.destroy();
}

export async function startServer(port: number, options: ServerOptions): Promise<AppServer> {
  const app = Fastify();
  app.register(healthRoutes);
  app.setNotFoundHandler(async (_req, reply) => reply.code(404).send({ error: "not_found" }));

  const stream = createPriceStream(options);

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
