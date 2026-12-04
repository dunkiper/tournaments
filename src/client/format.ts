import type { Match } from 'brackets-model';
import type { TournamentRecord } from '../core/types';
import { matchSets, matchWalkover, participantName } from '../core/tournament';
import { formatSets, setsWon } from '../core/tennis';

export function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es-ES', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function statusLabel(status: TournamentRecord['status']): string {
  switch (status) {
    case 'groups':
      return 'Fase de grupos';
    case 'playoffs':
      return 'Eliminatoria';
    case 'finished':
      return 'Finalizado';
  }
}

export function groupLetter(number: number): string {
  if (number <= 0) return '?';
  let value = number;
  let letters = '';
  while (value > 0) {
    value -= 1;
    letters = String.fromCharCode(65 + (value % 26)) + letters;
    value = Math.floor(value / 26);
  }
  return letters;
}

export function roundLabel(record: TournamentRecord, match: Match): string {
  const stage = record.db.stage.find((item) => item.id === match.stage_id);
  const round = record.db.round.find((item) => item.id === match.round_id);
  if (!stage || !round) return 'Partido';

  if (stage.type === 'round_robin') {
    const group = record.db.group.find((item) => item.id === match.group_id);
    return `Grupo ${groupLetter(group?.number ?? 1)} · Ronda ${round.number}`;
  }

  if (stage.type === 'double_elimination') {
    const group = record.db.group.find((item) => item.id === match.group_id);
    if (group?.number === 2) {
      return match.number === 1 ? 'Gran final' : 'Gran final · reset';
    }
    if (group?.number === 1) {
      return `Cuadro de perdedores · Ronda ${round.number}`;
    }
    return `Cuadro de ganadores · Ronda ${round.number}`;
  }

  const rounds = record.db.round.filter((item) => item.stage_id === stage.id);
  const maxRound = Math.max(...rounds.map((item) => item.number));
  const remaining = maxRound - round.number;
  if (remaining === 0) return 'Final';
  if (remaining === 1) return 'Semifinal';
  if (remaining === 2) return 'Cuartos';
  return `Ronda ${round.number}`;
}

export function matchScore(match: Match): string {
  if (match.opponent1 === null || match.opponent2 === null) return 'BYE';
  if (matchWalkover(match)) {
    return matchWalkover(match) === 'a' ? '3 - 0 (W/O)' : '0 - 3 (W/O)';
  }
  const a = match.opponent1?.score;
  const b = match.opponent2?.score;
  if (a === undefined && b === undefined) return '—';
  return `${a ?? 0} - ${b ?? 0}`;
}

export function matchSetsText(match: Match): string {
  const sets = matchSets(match);
  return formatSets(sets);
}

export function matchTitle(record: TournamentRecord, match: Match): string {
  const a = participantName(record, match.opponent1?.id);
  const b = participantName(record, match.opponent2?.id);
  return `${a} vs ${b}`;
}

export function matchStatusLabel(match: Match): string {
  if (match.opponent1 === null || match.opponent2 === null) return 'BYE';
  switch (match.status) {
    case 0:
      return 'Bloqueado';
    case 1:
      return 'Esperando';
    case 2:
      return 'Listo';
    case 3:
      return 'En juego';
    case 4:
      return 'Finalizado';
    case 5:
      return 'Archivado';
    default:
      return '—';
  }
}

export function setsSummary(match: Match): string {
  const sets = matchSets(match);
  const { a, b } = setsWon(sets);
  if (sets.length === 0) return '';
  return `${a}-${b}`;
}
