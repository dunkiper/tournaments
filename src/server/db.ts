import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type {
  TournamentRecord,
  TournamentStatus,
  TournamentSummary,
} from '../core/types';

export class ConflictError extends Error {
  constructor(readonly currentVersion: number) {
    super('El torneo ha cambiado en otra sesión.');
    this.name = 'ConflictError';
  }
}

export class NotFoundError extends Error {
  constructor() {
    super('Torneo no encontrado.');
    this.name = 'NotFoundError';
  }
}

interface TournamentRow {
  id: string;
  name: string;
  status: string;
  config_json: string;
  data_json: string;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface TournamentStore {
  list(): TournamentSummary[];
  get(id: string): TournamentRecord | null;
  create(record: TournamentRecord): TournamentRecord;
  update(id: string, record: TournamentRecord, expectedVersion: number): TournamentRecord;
  remove(id: string): boolean;
  getSnapshots(tournamentId: string): Array<{ id: number; created_at: string }>;
  close(): void;
  dbPath: string;
}

const SNAPSHOT_LIMIT = 50;

export function createStore(path: string): TournamentStore {
  const dbPath = path;
  if (path !== ':memory:') {
    mkdirSync(dirname(path), { recursive: true });
  }

  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(`
    CREATE TABLE IF NOT EXISTS tournaments (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      status TEXT NOT NULL,
      config_json TEXT NOT NULL,
      data_json TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tournament_id TEXT NOT NULL,
      data_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_snapshots_tournament
      ON snapshots (tournament_id, id DESC);
  `);

  const selectAll = db.prepare('SELECT * FROM tournaments ORDER BY updated_at DESC');
  const selectById = db.prepare('SELECT * FROM tournaments WHERE id = ?');
  const insertTournament = db.prepare(`
    INSERT INTO tournaments
      (id, name, status, config_json, data_json, version, created_at, updated_at)
    VALUES
      (@id, @name, @status, @config_json, @data_json, @version, @created_at, @updated_at)
  `);
  const updateTournament = db.prepare(`
    UPDATE tournaments
    SET name = @name,
        status = @status,
        config_json = @config_json,
        data_json = @data_json,
        version = @version,
        updated_at = @updated_at
    WHERE id = @id
  `);
  const deleteTournament = db.prepare('DELETE FROM tournaments WHERE id = ?');
  const deleteSnapshots = db.prepare('DELETE FROM snapshots WHERE tournament_id = ?');
  const insertSnapshot = db.prepare(`
    INSERT INTO snapshots (tournament_id, data_json, created_at)
    VALUES (?, ?, ?)
  `);
  const pruneSnapshots = db.prepare(`
    DELETE FROM snapshots
    WHERE tournament_id = ?
      AND id NOT IN (
        SELECT id FROM snapshots
        WHERE tournament_id = ?
        ORDER BY id DESC
        LIMIT ${SNAPSHOT_LIMIT}
      )
  `);

  function parseRow(row: TournamentRow): TournamentRecord {
    const record = JSON.parse(row.data_json) as TournamentRecord;
    return {
      ...record,
      id: row.id,
      name: row.name,
      status: row.status as TournamentStatus,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      version: row.version,
    };
  }

  function toSummary(row: TournamentRow): TournamentSummary {
    const record = parseRow(row);
    return {
      id: record.id,
      name: record.name,
      status: record.status,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      participantCount: record.db.participant.length,
      format: record.config.format,
      version: record.version,
    };
  }

  const createTransaction = db.transaction((record: TournamentRecord): TournamentRecord => {
    const existing = selectById.get(record.id) as TournamentRow | undefined;
    if (existing) throw new ConflictError(existing.version);

    const now = new Date().toISOString();
    const normalized: TournamentRecord = {
      ...record,
      createdAt: record.createdAt || now,
      updatedAt: now,
      version: 1,
    };

    insertTournament.run({
      id: normalized.id,
      name: normalized.name,
      status: normalized.status,
      config_json: JSON.stringify(normalized.config),
      data_json: JSON.stringify(normalized),
      version: normalized.version,
      created_at: normalized.createdAt,
      updated_at: normalized.updatedAt,
    });

    return normalized;
  });

  const updateTransaction = db.transaction(
    (id: string, record: TournamentRecord, expectedVersion: number): TournamentRecord => {
      const row = selectById.get(id) as TournamentRow | undefined;
      if (!row) throw new NotFoundError();
      if (row.version !== expectedVersion) throw new ConflictError(row.version);

      const now = new Date().toISOString();
      const normalized: TournamentRecord = {
        ...record,
        id,
        createdAt: row.created_at,
        updatedAt: now,
        version: row.version + 1,
      };

      insertSnapshot.run(id, row.data_json, now);
      updateTournament.run({
        id,
        name: normalized.name,
        status: normalized.status,
        config_json: JSON.stringify(normalized.config),
        data_json: JSON.stringify(normalized),
        version: normalized.version,
        updated_at: normalized.updatedAt,
      });
      pruneSnapshots.run(id, id);

      return normalized;
    },
  );

  const removeTransaction = db.transaction((id: string): boolean => {
    const row = selectById.get(id) as TournamentRow | undefined;
    if (!row) return false;
    deleteSnapshots.run(id);
    deleteTournament.run(id);
    return true;
  });

  return {
    list() {
      const rows = selectAll.all() as TournamentRow[];
      return rows.map(toSummary);
    },

    get(id: string) {
      const row = selectById.get(id) as TournamentRow | undefined;
      return row ? parseRow(row) : null;
    },

    create(record: TournamentRecord) {
      return createTransaction(record);
    },

    update(id: string, record: TournamentRecord, expectedVersion: number) {
      return updateTransaction(id, record, expectedVersion);
    },

    remove(id: string) {
      return removeTransaction(id);
    },

    getSnapshots(tournamentId: string) {
      const rows = db.prepare(
        'SELECT id, created_at FROM snapshots WHERE tournament_id = ? ORDER BY id DESC LIMIT 50',
      ).all(tournamentId) as Array<{ id: number; created_at: string }>;
      return rows;
    },

    close() {
      db.close();
    },

    dbPath,
  };
}
