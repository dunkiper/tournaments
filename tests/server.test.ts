import { afterEach, describe, expect, it } from 'vitest';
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

afterEach(async () => {
  await Promise.all(apps.map((app) => app.close()));
  apps.length = 0;
});

describe('API de torneos', () => {
  it('crea, lista y recupera un torneo versionado', async () => {
    const app = await makeApp();
    const record = makeRecord();

    const created = await app.inject({
      method: 'POST',
      url: '/api/tournaments',
      headers: { 'content-type': 'application/json' },
      payload: record,
    });

    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ id: record.id, name: record.name, version: 1 });

    const list = await app.inject({ method: 'GET', url: '/api/tournaments' });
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
    });
    expect(loaded.statusCode).toBe(200);
    expect(loaded.json()).toMatchObject({ id: record.id, version: 1 });
  });

  it('actualiza con If-Match y rechaza versiones obsoletas', async () => {
    const app = await makeApp();
    const record = makeRecord();

    await app.inject({
      method: 'POST',
      url: '/api/tournaments',
      headers: { 'content-type': 'application/json' },
      payload: record,
    });

    const updated = await app.inject({
      method: 'PUT',
      url: `/api/tournaments/${record.id}`,
      headers: {
        'content-type': 'application/json',
        'if-match': '"1"',
      },
      payload: { ...record, name: 'Torneo editado' },
    });

    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toMatchObject({ name: 'Torneo editado', version: 2 });

    const stale = await app.inject({
      method: 'PUT',
      url: `/api/tournaments/${record.id}`,
      headers: {
        'content-type': 'application/json',
        'if-match': '"1"',
      },
      payload: { ...record, name: 'Cambio obsoleto' },
    });

    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({ error: 'conflict', currentVersion: 2 });
  });

  it('exige If-Match para actualizar y valida el cuerpo', async () => {
    const app = await makeApp();
    const record = makeRecord();

    await app.inject({
      method: 'POST',
      url: '/api/tournaments',
      headers: { 'content-type': 'application/json' },
      payload: record,
    });

    const noPrecondition = await app.inject({
      method: 'PUT',
      url: `/api/tournaments/${record.id}`,
      headers: { 'content-type': 'application/json' },
      payload: { ...record, name: 'Sin versión' },
    });
    expect(noPrecondition.statusCode).toBe(428);

    const invalid = await app.inject({
      method: 'POST',
      url: '/api/tournaments',
      headers: { 'content-type': 'application/json' },
      payload: { id: 'incompleto' },
    });
    expect(invalid.statusCode).toBe(400);
  });

  it('borra un torneo', async () => {
    const app = await makeApp();
    const record = makeRecord();

    await app.inject({
      method: 'POST',
      url: '/api/tournaments',
      headers: { 'content-type': 'application/json' },
      payload: record,
    });

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/api/tournaments/${record.id}`,
    });
    expect(deleted.statusCode).toBe(204);

    const missing = await app.inject({
      method: 'GET',
      url: `/api/tournaments/${record.id}`,
    });
    expect(missing.statusCode).toBe(404);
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
