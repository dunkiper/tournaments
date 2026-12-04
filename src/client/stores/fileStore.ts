import { SCHEMA_VERSION, type TournamentRecord } from '../../core/types';
import { validateTournamentRecord } from '../../core/validate';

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
  return validateTournamentRecord(data);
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
