import type { PlayerInput, ParticipantType } from './types';

/**
 * Parsea una lista de jugadores pegada en bloque.
 * - Una línea por jugador.
 * - Ignora líneas vacías y comentarios que empiezan por #.
 * - Deduplica por nombre sin distinguir mayúsculas.
 * - En modo equipo acepta `Equipo; Jugador 1; Jugador 2`.
 */
export function parsePlayers(text: string, participantType: ParticipantType = 'individual'): PlayerInput[] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));

  const seen = new Set<string>();
  const players: PlayerInput[] = [];

  for (const line of lines) {
    if (participantType === 'team') {
      const parts = line
        .split(/\s*[;|]\s*/)
        .map((part) => part.trim())
        .filter(Boolean);
      const name = parts[0];
      if (!name) continue;
      const key = name.toLocaleLowerCase('es');
      if (seen.has(key)) continue;
      seen.add(key);
      players.push({ name, kind: 'team', members: parts.slice(1) });
    } else {
      const key = line.toLocaleLowerCase('es');
      if (seen.has(key)) continue;
      seen.add(key);
      players.push({ name: line, kind: 'individual' });
    }
  }

  return players;
}

/** Entero aleatorio sin sesgo apreciable usando crypto. */
function randomInt(maxExclusive: number): number {
  if (maxExclusive <= 0) return 0;
  const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
  const buffer = new Uint32Array(1);
  let value = 0;
  do {
    crypto.getRandomValues(buffer);
    value = buffer[0];
  } while (value >= limit);
  return value % maxExclusive;
}

/** Fisher-Yates con copia. */
export function shuffle<T>(input: readonly T[]): T[] {
  const array = [...input];
  for (let i = array.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

export function clampGroupCount(groupCount: number, playerCount: number): number {
  if (playerCount < 2) return 1;
  const requested = Math.max(1, Math.floor(Number(groupCount) || 1));
  return Math.min(requested, Math.max(1, Math.floor(playerCount / 2)));
}

/**
 * Devuelve la potencia de dos más pequeña que puede albergar a todos los
 * participantes. Las eliminatorias de la librería exigen un tamaño potencia
 * de dos; los huecos se rellenan con BYEs.
 */
export function nextPowerOfTwo(value: number): number {
  const count = Math.max(2, Math.ceil(value));
  return 2 ** Math.ceil(Math.log2(count));
}
