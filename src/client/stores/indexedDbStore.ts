import { openDB, type IDBPDatabase } from 'idb';
import type { TournamentRecord, TournamentSummary } from '../../core/types';
import { summaryFromRecord } from '../../core/tournament';
import type { TournamentStore } from './storeTypes';

const DB_NAME = 'tournaments-db';
const DB_VERSION = 1;
const STORE = 'tournaments';

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export const indexedDbStore: TournamentStore = {
  mode: 'local',

  async list(): Promise<TournamentSummary[]> {
    const db = await getDb();
    const records = (await db.getAll(STORE)) as TournamentRecord[];
    return records
      .map(summaryFromRecord)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },

  async load(id: string): Promise<TournamentRecord> {
    const db = await getDb();
    const record = (await db.get(STORE, id)) as TournamentRecord | undefined;
    if (!record) throw new Error('Torneo no encontrado.');
    return record;
  },

  async save(record: TournamentRecord): Promise<TournamentRecord> {
    const db = await getDb();
    await db.put(STORE, record);
    return record;
  },

  async remove(id: string): Promise<void> {
    const db = await getDb();
    await db.delete(STORE, id);
  },
};
