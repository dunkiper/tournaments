import { SCHEMA_VERSION, type TournamentRecord } from '../../core/types';

export function downloadJson(record: TournamentRecord): void {
  const blob = new Blob([JSON.stringify(record, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${slug(record.name)}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

export function downloadAll(records: TournamentRecord[]): void {
  const blob = new Blob([JSON.stringify({ schemaVersion: SCHEMA_VERSION, tournaments: records }, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `torneos-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

export async function readRecordFile(file: File): Promise<TournamentRecord> {
  const text = await file.text();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('El archivo no es un JSON válido.');
  }
  return validateRecord(data);
}

export function validateRecord(data: unknown): TournamentRecord {
  if (!data || typeof data !== 'object') {
    throw new Error('El archivo no contiene un torneo.');
  }
  const record = data as Partial<TournamentRecord>;
  if (record.schemaVersion !== SCHEMA_VERSION) {
    throw new Error(`Versión de esquema no soportada: ${String(record.schemaVersion)}.`);
  }
  if (!record.id || !record.name || !record.config || !record.db) {
    throw new Error('Faltan campos obligatorios del torneo.');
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
  return record as TournamentRecord;
}

function slug(value: string): string {
  return (
    value
      .toLocaleLowerCase('es')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'torneo'
  );
}
