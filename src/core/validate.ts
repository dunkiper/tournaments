import { SCHEMA_VERSION, type TournamentRecord, type TournamentStatus } from './types';

const STATUSES: readonly TournamentStatus[] = ['groups', 'playoffs', 'finished'];

/**
 * Valida la forma mínima de un registro de torneo. Se usa tanto en el cliente
 * (importación JSON) como en el servidor (cuerpo de las peticiones).
 */
export function validateTournamentRecord(data: unknown): TournamentRecord {
  if (!data || typeof data !== 'object') {
    throw new Error('Los datos no contienen un torneo.');
  }

  const record = data as Partial<TournamentRecord>;
  if (record.schemaVersion !== SCHEMA_VERSION) {
    throw new Error(`Versión de esquema no soportada: ${String(record.schemaVersion)}.`);
  }
  if (typeof record.id !== 'string' || record.id.trim() === '') {
    throw new Error('El torneo no tiene un identificador válido.');
  }
  if (typeof record.name !== 'string' || record.name.trim() === '') {
    throw new Error('El torneo no tiene nombre.');
  }
  if (!record.config || typeof record.config !== 'object') {
    throw new Error('Faltan los ajustes del torneo.');
  }
  if (!STATUSES.includes(record.status as TournamentStatus)) {
    throw new Error('El estado del torneo no es válido.');
  }
  if (!record.db || typeof record.db !== 'object') {
    throw new Error('Falta la base de datos del torneo.');
  }

  const db = record.db;
  if (
    !Array.isArray(db.participant) ||
    !Array.isArray(db.stage) ||
    !Array.isArray(db.group) ||
    !Array.isArray(db.round) ||
    !Array.isArray(db.match) ||
    !Array.isArray(db.match_game)
  ) {
    throw new Error('La base de datos del torneo está incompleta.');
  }

  const version = (record as { version?: unknown }).version;
  if (version !== undefined && (!Number.isInteger(version) || (version as number) < 0)) {
    throw new Error('La versión del torneo no es válida.');
  }

  return record as TournamentRecord;
}
