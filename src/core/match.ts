import type { Id, Match } from 'brackets-model';
import type { DeepPartial } from 'brackets-manager';
import { getManager } from './manager';
import { globalResult, isSetStarted, setsWon, validateSet } from './tennis';
import { syncRecord } from './tournament';
import {
  MatchStatus,
  type SetScore,
  type TournamentRecord,
} from './types';

export interface SaveMatchOptions {
  matchId: Id;
  sets: SetScore[];
  finished: boolean;
  walkover?: 'a' | 'b';
  note?: string;
}

type MatchUpdate = DeepPartial<Match> & {
  sets?: SetScore[];
  finished?: boolean;
  walkover?: 'a' | 'b';
  note?: string;
};

function isLockedError(error: unknown): boolean {
  return error instanceof Error && /locked/i.test(error.message);
}

function lockedMatchError(finished: boolean): Error {
  return new Error(
    finished
      ? 'No se pueden guardar cambios en este partido porque ya hay partidos posteriores iniciados o finalizados.'
      : 'No se puede volver a borrador porque ya hay partidos posteriores iniciados o finalizados.',
  );
}

export async function saveMatch(
  record: TournamentRecord,
  options: SaveMatchOptions,
): Promise<TournamentRecord> {
  const match = record.db.match.find((item) => item.id === options.matchId);
  if (!match) throw new Error('Partido no encontrado.');
  if (match.opponent1 === null || match.opponent2 === null) {
    throw new Error('No se puede editar un partido con BYE.');
  }

  const stage = record.db.stage.find((item) => item.id === match.stage_id);
  if (!stage) throw new Error('Fase no encontrada.');

  const inRoundRobin = stage.type === 'round_robin';
  const sets = options.sets.filter(isSetStarted);
  const walkover = options.finished ? options.walkover : undefined;

  if (options.finished && !walkover && sets.length === 0) {
    throw new Error('Añade al menos un set para finalizar el partido.');
  }

  if (!walkover) {
    for (const set of sets) {
      const validation = validateSet(set, record.config.scoring);
      if (!validation.valid && !record.config.scoring.allowInvalidSets) {
        throw new Error(validation.message ?? 'Hay un set inválido.');
      }
    }
  }

  const manager = getManager();

  if (match.status === MatchStatus.Completed || match.status === MatchStatus.Archived) {
    try {
      await manager.reset.matchResults(match.id);
    } catch (error) {
      if (isLockedError(error)) {
        throw lockedMatchError(options.finished);
      }
      if (!options.finished) {
        throw lockedMatchError(false);
      }
      // Si el partido está bloqueado por otra causa, el update de abajo dará el error.
    }
  }

  if (walkover) {
    const winner = walkover;
    const walkoverUpdate: MatchUpdate = {
      id: match.id,
      sets: [],
      finished: true,
      walkover: winner,
      note: options.note ?? '',
      opponent1: {
        score: winner === 'a' ? 3 : 0,
        forfeit: winner === 'b',
      },
      opponent2: {
        score: winner === 'b' ? 3 : 0,
        forfeit: winner === 'a',
      },
    };
    try {
      await manager.update.match(walkoverUpdate);
    } catch (error) {
      if (isLockedError(error)) throw lockedMatchError(true);
      throw error;
    }
    return syncRecord(record);
  }

  const { a, b } = setsWon(sets);
  const payload: MatchUpdate = {
    id: match.id,
    sets,
    finished: options.finished,
    note: options.note ?? '',
    walkover: undefined,
  };

  if (options.finished) {
    const result = globalResult(
      sets,
      true,
      inRoundRobin && record.config.scoring.allowDrawsInGroups,
    );
    if (!result.valid) {
      throw new Error(result.message ?? 'Resultado inválido.');
    }
    payload.opponent1 = {
      score: a,
      result: result.winner === 'a' ? 'win' : result.draw ? 'draw' : 'loss',
    };
    payload.opponent2 = {
      score: b,
      result: result.winner === 'b' ? 'win' : result.draw ? 'draw' : 'loss',
    };
  } else {
    payload.opponent1 = { score: a };
    payload.opponent2 = { score: b };
  }

  try {
    await manager.update.match(payload);
  } catch (error) {
    if (isLockedError(error)) throw lockedMatchError(true);
    throw error;
  }
  return syncRecord(record);
}
