import type { ScoringConfig, SetScore } from './types';

export function emptySet(): SetScore {
  return { a: 0, b: 0 };
}

export function isSetEmpty(set: SetScore): boolean {
  return !set.a && !set.b;
}

export function isSetStarted(set: SetScore): boolean {
  return set.a > 0 || set.b > 0;
}

export function setWinner(set: SetScore): 'a' | 'b' | null {
  if (set.a === set.b) return null;
  return set.a > set.b ? 'a' : 'b';
}

export function setsWon(sets: readonly SetScore[]): { a: number; b: number } {
  let a = 0;
  let b = 0;
  for (const set of sets) {
    const winner = setWinner(set);
    if (winner === 'a') a++;
    else if (winner === 'b') b++;
  }
  return { a, b };
}

export interface SetValidation {
  valid: boolean;
  message?: string;
}

export function validateSet(set: SetScore, scoring: ScoringConfig): SetValidation {
  if (isSetEmpty(set)) {
    return { valid: false, message: 'El set está vacío.' };
  }
  if (set.a === set.b) {
    return { valid: false, message: 'Un set no puede terminar en empate.' };
  }

  const winner = Math.max(set.a, set.b);
  const loser = Math.min(set.a, set.b);

  if (winner < scoring.pointsToWin) {
    return {
      valid: false,
      message: `El ganador debe llegar al menos a ${scoring.pointsToWin} puntos.`,
    };
  }
  if (winner - loser < scoring.winBy) {
    return {
      valid: false,
      message: `El ganador debe ganar por una diferencia de ${scoring.winBy}.`,
    };
  }

  return { valid: true };
}

export function formatSet(set: SetScore): string {
  return `${set.a}-${set.b}`;
}

export function formatSets(sets: readonly SetScore[]): string {
  return sets.filter(isSetStarted).map(formatSet).join(', ');
}

export interface GlobalResult {
  a: number;
  b: number;
  winner: 'a' | 'b' | null;
  draw: boolean;
  valid: boolean;
  message?: string;
}

export function globalResult(
  sets: readonly SetScore[],
  finished: boolean,
  allowDraws: boolean,
): GlobalResult {
  const { a, b } = setsWon(sets);

  if (!finished) {
    return { a, b, winner: null, draw: false, valid: true };
  }
  if (a === b) {
    if (allowDraws) {
      return { a, b, winner: null, draw: true, valid: true };
    }
    return {
      a,
      b,
      winner: null,
      draw: true,
      valid: false,
      message: 'No se permite empate en esta fase. Añade un set más o elige un ganador.',
    };
  }
  return {
    a,
    b,
    winner: a > b ? 'a' : 'b',
    draw: false,
    valid: true,
  };
}
