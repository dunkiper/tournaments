import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { ServerResponse } from 'node:http';
import { buildServer } from '../src/server';
import { EventHub } from '../src/server/events';
import { DEFAULT_CONFIG, type TournamentRecord } from '../src/core/types';

function makeRecord(id = 'torneo-1', name = 'Torneo de prueba'): TournamentRecord {
  return {
    schemaVersion: 1,
    id,
    name,
    participantType: 'individual',
    status: 'groups',
    createdAt: '2026-12-04T10:00:00.000Z',
    updatedAt: '2026-12-04T10:00:00.000Z',
    config: {
      ...DEFAULT_CONFIG,
      scoring: { ...DEFAULT_CONFIG.scoring },
    },
    db: {
      participant: [],
      stage: [],
      group: [],
      round: [],
      match: [],
      match_game: [],
    },
  };
}

const apps: Awaited<ReturnType<typeof buildServer>>[] = [];

async function makeApp() {
  const app = await buildServer({
    dbPath: ':memory:',
    serveStatic: false,
    logger: false,
  });
  apps.push(app);
  return app;
}

/**
 * Inicia sesión como administrador y devuelve la cookie de sesión.
 */
async function loginAsAdmin(app: Awaited<ReturnType<typeof buildServer>>) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/login',
    headers: { 'content-type': 'application/json' },
    payload: { user: 'admin', password: 'admin123' },
  });
  expect(res.statusCode).toBe(200);
  const setCookie = res.headers['set-cookie'];
  expect(setCookie).toBeDefined();
  return setCookie;
}

/**
 * Añade la cookie de sesión a las cabeceras de una petición.
 */
function withSession(headers: Record<string, string>, cookie?: string | string[]) {
  const cookieValue = Array.isArray(cookie) ? cookie[0] : cookie;
  if (!cookieValue) return headers;
  return {
    ...headers,
    cookie: cookieValue.split(';')[0], // solo el nombre=valor, sin atributos
  };
}

afterEach(async () => {
  await Promise.all(apps.map((app) => app.close()));
  apps.length = 0;
});

beforeAll(() => {
  process.env.ADMIN_USER = 'admin';
  process.env.ADMIN_PASSWORD_HASH = '$2b$10$civPx/XBnyuA/77OAFIq..sHeEyWuzvTPMvwW4idoDTKkCp8Or6ja';
  process.env.SESSION_SECRET = 'test-secret-do-not-use-in-production';
});

describe('API de torneos', () => {
  it('crea, lista y recupera un torneo versionado', async () => {
    const app = await makeApp();
    const cookie = await loginAsAdmin(app);
    const record = makeRecord();

    const created = await app.inject({
      method: 'POST',
      url: '/api/tournaments',
      headers: withSession(
        { 'content-type': 'application/json' },
        cookie,
      ),
      payload: record,
    });

    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ id: record.id, name: record.name, version: 1 });

    const list = await app.inject({
      method: 'GET',
      url: '/api/tournaments',
      headers: withSession({}, cookie),
    });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toMatchObject([
      {
        id: record.id,
        name: record.name,
        participantCount: 0,
        format: record.config.format,
        version: 1,
      },
    ]);

    const loaded = await app.inject({
      method: 'GET',
      url: `/api/tournaments/${record.id}`,
      headers: withSession({}, cookie),
    });
    expect(loaded.statusCode).toBe(200);
    expect(loaded.json()).toMatchObject({ id: record.id, version: 1 });
  });

  it('actualiza con If-Match y rechaza versiones obsoletas', async () => {
    const app = await makeApp();
    const cookie = await loginAsAdmin(app);
    const record = makeRecord();

    await app.inject({
      method: 'POST',
      url: '/api/tournaments',
      headers: withSession({ 'content-type': 'application/json' }, cookie),
      payload: record,
    });

    const updated = await app.inject({
      method: 'PUT',
      url: `/api/tournaments/${record.id}`,
      headers: withSession(
        { 'content-type': 'application/json', 'if-match': '"1"' },
        cookie,
      ),
      payload: { ...record, name: 'Torneo editado' },
    });

    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toMatchObject({ name: 'Torneo editado', version: 2 });

    const stale = await app.inject({
      method: 'PUT',
      url: `/api/tournaments/${record.id}`,
      headers: withSession(
        { 'content-type': 'application/json', 'if-match': '"1"' },
        cookie,
      ),
      payload: { ...record, name: 'Cambio obsoleto' },
    });

    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({ error: 'conflict', currentVersion: 2 });
  });

  it('exige If-Match para actualizar y valida el cuerpo', async () => {
    const app = await makeApp();
    const cookie = await loginAsAdmin(app);
    const record = makeRecord();

    await app.inject({
      method: 'POST',
      url: '/api/tournaments',
      headers: withSession({ 'content-type': 'application/json' }, cookie),
      payload: record,
    });

    const noPrecondition = await app.inject({
      method: 'PUT',
      url: `/api/tournaments/${record.id}`,
      headers: withSession({ 'content-type': 'application/json' }, cookie),
      payload: { ...record, name: 'Sin versión' },
    });
    expect(noPrecondition.statusCode).toBe(428);

    const invalid = await app.inject({
      method: 'POST',
      url: '/api/tournaments',
      headers: withSession({ 'content-type': 'application/json' }, cookie),
      payload: { id: 'incompleto' },
    });
    expect(invalid.statusCode).toBe(400);
  });

  it('borra un torneo', async () => {
    const app = await makeApp();
    const cookie = await loginAsAdmin(app);
    const record = makeRecord();

    await app.inject({
      method: 'POST',
      url: '/api/tournaments',
      headers: withSession({ 'content-type': 'application/json' }, cookie),
      payload: record,
    });

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/api/tournaments/${record.id}`,
      headers: withSession({}, cookie),
    });
    expect(deleted.statusCode).toBe(204);

    const missing = await app.inject({
      method: 'GET',
      url: `/api/tournaments/${record.id}`,
      headers: withSession({}, cookie),
    });
    expect(missing.statusCode).toBe(404);
  });

  it('rechaza peticiones sin sesión', async () => {
    const app = await makeApp();
    const record = makeRecord();

    const created = await app.inject({
      method: 'POST',
      url: '/api/tournaments',
      headers: { 'content-type': 'application/json' },
      payload: record,
    });
    expect(created.statusCode).toBe(401);
  });

  it('login falla con contraseña incorrecta', async () => {
    const app = await makeApp();

    const res = await app.inject({
      method: 'POST',
      url: '/api/login',
      headers: { 'content-type': 'application/json' },
      payload: { user: 'admin', password: 'wrong' },
    });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toMatchObject({ error: 'invalid_credentials' });
  });

  it('checkSession devuelve autenticado después del login', async () => {
    const app = await makeApp();
    const cookie = await loginAsAdmin(app);

    const session = await app.inject({
      method: 'GET',
      url: '/api/session',
      headers: withSession({}, cookie),
    });
    expect(session.statusCode).toBe(200);
    expect(session.json()).toMatchObject({ authenticated: true, user: 'admin' });
  });

  it('logout cierra la sesión', async () => {
    const app = await makeApp();
    const cookie = await loginAsAdmin(app);

    const logoutRes = await app.inject({
      method: 'POST',
      url: '/api/logout',
      headers: withSession({}, cookie),
    });
    expect(logoutRes.statusCode).toBe(200);

    const session = await app.inject({
      method: 'GET',
      url: '/api/session',
      headers: withSession({}, cookie),
    });
    expect(session.json()).toMatchObject({ authenticated: false });
  });
});

describe('EventHub', () => {
  class FakeResponse {
    chunks: string[] = [];

    write(chunk: string): boolean {
      this.chunks.push(chunk);
      return true;
    }

    end(): void {
      // No-op.
    }
  }

  it('reparte eventos globales y filtra por torneo', () => {
    const hub = new EventHub();
    const global = new FakeResponse();
    const specific = new FakeResponse();

    hub.subscribe(global as unknown as ServerResponse);
    hub.subscribe(specific as unknown as ServerResponse, 'torneo-a');

    hub.broadcast({ type: 'updated', id: 'torneo-a', version: 2 });
    hub.broadcast({ type: 'updated', id: 'torneo-b', version: 3 });

    expect(global.chunks.join('')).toContain('"id":"torneo-a"');
    expect(global.chunks.join('')).toContain('"id":"torneo-b"');
    expect(specific.chunks.join('')).toContain('"id":"torneo-a"');
    expect(specific.chunks.join('')).not.toContain('"id":"torneo-b"');

    hub.close();
  });
});
