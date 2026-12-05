import type { PlayerInput, ParticipantType } from './types';

/**
 * Parsea una lista de participantes pegada en bloque.
 *
 * - Una línea por participante.
 * - Ignora líneas vacías y comentarios que empiezan por #.
 * - Deduplica por nombre sin distinguir mayúsculas.
 *
 * En modo 'individual' cada línea es un jugador.
 *
 * En modo 'team' cada línea usa `;` o `|` como separador:
 * - `Ana; Luis`            → equipo sin nombre, name = "Ana / Luis", members = [Ana, Luis]
 * - `Pareja 1; Ana; Luis`  → name = "Pareja 1", members = [Ana, Luis]
 *
 * El número de miembros esperados viene de `teamSize` (por defecto 2).
 * Si la línea tiene exactamente `teamSize` partes, son los miembros y el
 * nombre se genera uniendo los miembros con " / ". Si tiene `teamSize + 1`
 * partes, la primera es el nombre del equipo y el resto los miembros.
 */
export function parsePlayers(
  text: string,
  participantType: ParticipantType = 'individual',
  teamSize = 2,
): PlayerInput[] {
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

      if (parts.length === 0) continue;

      let name: string;
      let members: string[];

      if (parts.length === teamSize) {
        // Sin nombre de equipo: "Ana; Luis" → name = "Ana / Luis"
        members = parts;
        name = parts.join(' / ');
      } else if (parts.length === teamSize + 1) {
        // Con nombre de equipo: "Pareja 1; Ana; Luis"
        name = parts[0];
        members = parts.slice(1);
      } else {
        // Número de partes inesperado: tratamos toda la línea como nombre
        // y sin miembros; la validación posterior avisará.
        name = line;
        members = [];
      }

      const key = name.toLocaleLowerCase('es');
      if (seen.has(key)) continue;
      seen.add(key);
      players.push({ name, kind: 'team', members });
    } else {
      const key = line.toLocaleLowerCase('es');
      if (seen.has(key)) continue;
      seen.add(key);
      players.push({ name: line, kind: 'individual' });
    }
  }

  return players;
}

/**
 * Valida que todos los participantes de tipo 'team' tengan exactamente
 * `teamSize` miembros. Devuelve una lista de errores legibles.
 */
export function validateTeamPlayers(
  players: readonly PlayerInput[],
  teamSize: number,
): string[] {
  const errors: string[] = [];

  for (const player of players) {
    if (player.kind !== 'team') continue;
    const count = player.members?.length ?? 0;
    if (count !== teamSize) {
      errors.push(
        `El equipo "${player.name}" tiene ${count} miembro(s); se esperaban ${teamSize}.`,
      );
    }
  }

  return errors;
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
