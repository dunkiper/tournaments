import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createReadStream } from 'node:fs';
import { validateTournamentRecord } from '../core/validate';
import type { TournamentRecord } from '../core/types';
import { ConflictError, NotFoundError, type TournamentStore } from './db';
import type { EventHub } from './events';

const PUBLIC_PATHS = new Set([
  '/api/health',
  '/api/login',
  '/api/session',
  '/api/logout',
]);

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Middleware de autenticación. Requiere una sesión activa para acceder a las
 * rutas protegidas. Las rutas públicas (health, login, session, logout) se
 * dejan pasar.
 */
async function requireAuth(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const url = request.raw.url ?? '';

  // Solo las rutas de la API requieren autenticación. El resto (SPA estática,
  // assets, etc.) se sirve sin sesión; el cliente decidirá si mostrar el login.
  if (!url.startsWith('/api/')) return;

  if (PUBLIC_PATHS.has(url)) return;

  // El id de sesión puede venir por cookie o por query param (usado por SSE
  // ya que EventSource no permite cabeceras personalizadas).
  const sessionId =
    (request.query as { session?: string })?.session ??
    request.cookies?.['session-id'];

  if (!sessionId) {
    return reply.code(401).send({
      error: 'unauthenticated',
      message: 'No hay una sesión activa. Inicia sesión.',
    });
  }

  const store = (request.server as unknown as { store: TournamentStore }).store;
  const session = store.getSession(sessionId);
  if (!session) {
    return reply.code(401).send({
      error: 'unauthenticated',
      message: 'Sesión inválida o expirada. Inicia sesión de nuevo.',
    });
  }
}

/**
 * Acepta `If-Match: "3"`, `If-Match: 3` y `If-Match: W/"3"`. Devuelve null si
 * la cabecera no contiene una versión concreta.
 */
function parseIfMatch(value: string | string[] | undefined): number | null {
  if (!value) return null;
  const raw = Array.isArray(value) ? value[0] : value;
  const cleaned = raw.replace(/^W\//, '').replace(/"/g, '').trim();
  if (!cleaned || cleaned === '*') return null;
  const version = Number(cleaned);
  return Number.isInteger(version) && version >= 0 ? version : null;
}

function openEventStream(
  request: FastifyRequest,
  reply: FastifyReply,
  hub: EventHub,
  tournamentId?: string,
): void {
  reply.hijack();

  const response = reply.raw;
  response.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  response.write(': connected\n\n');

  const unsubscribe = hub.subscribe(response, tournamentId);
  const heartbeat = setInterval(() => {
    try {
      response.write(': ping\n\n');
    } catch {
      // La conexión se ha cerrado; el handler de close la limpiará.
    }
  }, 20_000);

  const close = () => {
    clearInterval(heartbeat);
    unsubscribe();
  };

  request.raw.on('close', close);
  request.raw.on('error', close);
}

export function registerRoutes(
  app: FastifyInstance,
  store: TournamentStore,
  hub: EventHub,
): void {
  // Hacer el store accesible desde los middlewares de auth
  app.decorate('store', store);

  // Middleware de autenticación para todas las rutas de la API
  app.addHook('onRequest', requireAuth);

  app.get('/api/health', async () => ({
    ok: true,
    service: 'tournaments',
    time: new Date().toISOString(),
  }));

  app.post('/api/login', async (request, reply) => {
    const { user, password } = request.body as {
      user?: string;
      password?: string;
    };

    if (!user || !password) {
      return reply.code(400).send({
        error: 'invalid_credentials',
        message: 'Usuario y contraseña son obligatorios.',
      });
    }

    const valid = await store.validateAdminCredentials(user, password);
    if (!valid) {
      return reply.code(401).send({
        error: 'invalid_credentials',
        message: 'Usuario o contraseña incorrectos.',
      });
    }

    const maxAgeMs = Number(process.env.SESSION_MAX_AGE ?? 86_400_000);
    const sessionId = await store.createSession(user, maxAgeMs);

    const secure = process.env.SESSION_SECURE === 'true';
    const sameSite = (process.env.SESSION_SAME_SITE ?? 'lax') as
      | 'lax'
      | 'strict'
      | 'none'
      | undefined;

    reply.setCookie('session-id', sessionId, {
      path: process.env.SESSION_PATH ?? '/',
      domain: process.env.SESSION_DOMAIN || undefined,
      httpOnly: true,
      secure,
      sameSite,
      maxAge: maxAgeMs / 1000,
    });

    return reply.code(200).send({ ok: true, user });
  });

  app.get('/api/session', async (request, reply) => {
    const sessionId = request.cookies?.['session-id'];
    if (!sessionId) {
      return reply.code(200).send({ authenticated: false });
    }

    const session = store.getSession(sessionId);
    if (!session) {
      reply.clearCookie('session-id', {
        path: process.env.SESSION_PATH ?? '/',
        domain: process.env.SESSION_DOMAIN || undefined,
      });
      return reply.code(200).send({ authenticated: false });
    }

    return reply.code(200).send({
      authenticated: true,
      user: session.userId,
    });
  });

  app.post('/api/logout', async (request, reply) => {
    const sessionId = request.cookies?.['session-id'];
    if (sessionId) {
      store.deleteSession(sessionId);
    }
    reply.clearCookie('session-id', {
      path: process.env.SESSION_PATH ?? '/',
      domain: process.env.SESSION_DOMAIN || undefined,
    });
    return reply.code(200).send({ ok: true });
  });

  app.get('/api/tournaments', async () => store.list());

  app.post('/api/tournaments', async (request, reply) => {
    let record: TournamentRecord;
    try {
      record = validateTournamentRecord(request.body);
    } catch (error) {
      return reply.code(400).send({
        error: 'invalid_record',
        message: messageOf(error),
      });
    }

    try {
      const created = store.create(record);
      hub.broadcast({
        type: 'created',
        id: created.id,
        version: created.version ?? 1,
      });
      return reply.code(201).send(created);
    } catch (error) {
      if (error instanceof ConflictError) {
        return reply.code(409).send({
          error: 'conflict',
          message: error.message,
          currentVersion: error.currentVersion,
        });
      }
      return reply.code(500).send({
        error: 'server_error',
        message: messageOf(error),
      });
    }
  });

  app.get<{ Params: { id: string } }>('/api/tournaments/:id', async (request, reply) => {
    const record = store.get(request.params.id);
    if (!record) {
      return reply.code(404).send({
        error: 'not_found',
        message: 'Torneo no encontrado.',
      });
    }
    return record;
  });

  app.put<{ Params: { id: string } }>('/api/tournaments/:id', async (request, reply) => {
    const expectedVersion = parseIfMatch(request.headers['if-match']);
    if (expectedVersion === null) {
      return reply.code(428).send({
        error: 'precondition_required',
        message: 'Falta la cabecera If-Match con la versión del torneo.',
      });
    }

    let record: TournamentRecord;
    try {
      record = validateTournamentRecord(request.body);
    } catch (error) {
      return reply.code(400).send({
        error: 'invalid_record',
        message: messageOf(error),
      });
    }

    if (record.id !== request.params.id) {
      return reply.code(400).send({
        error: 'invalid_id',
        message: 'El identificador del cuerpo no coincide con el de la URL.',
      });
    }

    try {
      const updated = store.update(request.params.id, record, expectedVersion);
      hub.broadcast({
        type: 'updated',
        id: updated.id,
        version: updated.version ?? expectedVersion + 1,
      });
      return updated;
    } catch (error) {
      if (error instanceof ConflictError) {
        return reply.code(409).send({
          error: 'conflict',
          message: error.message,
          currentVersion: error.currentVersion,
        });
      }
      if (error instanceof NotFoundError) {
        return reply.code(404).send({
          error: 'not_found',
          message: error.message,
        });
      }
      return reply.code(500).send({
        error: 'server_error',
        message: messageOf(error),
      });
    }
  });

  app.delete<{ Params: { id: string } }>('/api/tournaments/:id', async (request, reply) => {
    const removed = store.remove(request.params.id);
    if (!removed) {
      return reply.code(404).send({
        error: 'not_found',
        message: 'Torneo no encontrado.',
      });
    }
    hub.broadcast({ type: 'deleted', id: request.params.id, version: 0 });
    return reply.code(204).send();
  });

  app.get('/api/events', async (request, reply) => {
    openEventStream(request, reply, hub);
  });

  app.get<{ Params: { id: string } }>(
    '/api/tournaments/:id/events',
    async (request, reply) => {
      if (!store.get(request.params.id)) {
        return reply.code(404).send({
          error: 'not_found',
          message: 'Torneo no encontrado.',
        });
      }
      openEventStream(request, reply, hub, request.params.id);
    },
  );

  app.get<{ Params: { id: string } }>('/api/tournaments/:id/snapshots', async (request, reply) => {
    if (!store.get(request.params.id)) {
      return reply.code(404).send({
        error: 'not_found',
        message: 'Torneo no encontrado.',
      });
    }
    return store.getSnapshots(request.params.id);
  });

  app.get('/api/backup', async (_request, reply) => {
    const dbPath = store.dbPath;
    if (dbPath === ':memory:') {
      return reply.code(400).send({
        error: 'not_available',
        message: 'La copia de seguridad no está disponible en memoria.',
      });
    }
    reply.header('Content-Type', 'application/x-sqlite3');
    reply.header(
      'Content-Disposition',
      'attachment; filename="tournaments.sqlite"',
    );
    return reply.send(createReadStream(dbPath));
  });
}
