import dotenv from 'dotenv';
dotenv.config();

import Fastify from 'fastify';
import fastifyCookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createStore } from './db';
import { EventHub } from './events';
import { registerRoutes } from './routes';

export interface BuildServerOptions {
  dbPath?: string;
  serveStatic?: boolean;
  logger?: boolean;
}

export async function buildServer(options: BuildServerOptions = {}) {
  const app = Fastify({
    logger: options.logger ?? true,
    bodyLimit: 8 * 1024 * 1024,
  });

  await app.register(fastifyCookie, {
    secret: process.env.SESSION_SECRET ?? 'cambia_este_secreto_en_desarrollo',
  });

  const databasePath =
    options.dbPath ?? process.env.DATABASE_PATH ?? './data/tournaments.sqlite';
  const store = createStore(databasePath);
  const hub = new EventHub();

  registerRoutes(app, store, hub);

  const serveStatic = options.serveStatic ?? true;
  const distDir = resolve(process.cwd(), 'dist');
  const indexFile = resolve(distDir, 'index.html');

  if (serveStatic && existsSync(indexFile)) {
    await app.register(fastifyStatic, {
      root: distDir,
      prefix: '/',
    });

    app.setNotFoundHandler((request, reply) => {
      if (request.raw.url?.startsWith('/api')) {
        return reply.code(404).send({
          error: 'not_found',
          message: 'Ruta no encontrada.',
        });
      }
      return reply.sendFile('index.html');
    });
  } else if (serveStatic) {
    app.log.warn(`No se encontró ${indexFile}; no se sirve la SPA.`);
  }

  app.addHook('onClose', async () => {
    hub.close();
    store.close();
  });

  return app;
}

const entry = process.argv[1];
const isMain = Boolean(entry) && import.meta.url === pathToFileURL(entry).href;

if (isMain) {
  const port = Number(process.env.PORT ?? 8080);
  const host = process.env.HOST ?? '0.0.0.0';

  buildServer()
    .then((app) => app.listen({ port, host }))
    .then((address) => {
      console.log(`Servidor de torneos escuchando en ${address}`);
    })
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
}
