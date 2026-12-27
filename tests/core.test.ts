import { describe, expect, it, vi, afterEach } from 'vitest';
import type { Match, Participant } from 'brackets-model';
import { BracketsManager } from 'brackets-manager';
import { InMemoryDatabase } from 'brackets-memory-db';
import {
  parsePlayers,
  clampGroupCount,
  nextPowerOfTwo,
  shuffle,
  validateTeamPlayers,
} from '../src/core/players';
import {
  buildPodium,
  buildProjectedPlayoffs,
  createTournament,
  createTournamentRecord,
  getPodium,
  initializeStages,
  isByeMatch,
  isMatchPlayable,
  matchWalkover,
  participantMembers,
} from '../src/core/tournament';
import { saveMatch } from '../src/core/match';
import type { TournamentRecord } from '../src/core/types';
import {
  formatSets,
  globalResult,
  setsWon,
  validateSet,
} from '../src/core/tennis';
import { DEFAULT_CONFIG, MatchStatus } from '../src/core/types';

describe('parsePlayers', () => {
  it('ignores empty lines and comments', () => {
    const players = parsePlayers('\n# comentario\nJuan\n\nMaría\n');
    expect(players.map((player) => player.name)).toEqual(['Juan', 'María']);
  });

  it('deduplicates names case-insensitively', () => {
    const players = parsePlayers('Juan\njuan\nJUAN');
    expect(players).toHaveLength(1);
  });

  it('parses teams with members', () => {
    const players = parsePlayers('Equipo A; Juan; María', 'team');
    expect(players[0]).toEqual({
      name: 'Equipo A',
      kind: 'team',
      members: ['Juan', 'María'],
    });
  });

  it('generates the team name from members when omitted (dobles)', () => {
    const players = parsePlayers('Ana Torres; Luis García', 'team');
    expect(players[0]).toEqual({
      name: 'Ana Torres / Luis García',
      kind: 'team',
      members: ['Ana Torres', 'Luis García'],
    });
  });

  it('supports pipe as separator and custom team sizes', () => {
    const players = parsePlayers('Trío X | Ana | Luis | Pedro', 'team', 3);
    expect(players[0]).toEqual({
      name: 'Trío X',
      kind: 'team',
      members: ['Ana', 'Luis', 'Pedro'],
    });
    const noName = parsePlayers('Ana | Luis | Pedro', 'team', 3);
    expect(noName[0].name).toBe('Ana / Luis / Pedro');
  });

  it('deduplicates teams by generated name case-insensitively', () => {
    const players = parsePlayers('Ana; Luis\nana; luis', 'team');
    expect(players).toHaveLength(1);
  });

  it('trims spaces around names', () => {
    const players = parsePlayers('  Juan Pérez  ');
    expect(players[0].name).toBe('Juan Pérez');
  });
});

describe('validateTeamPlayers', () => {
  it('accepts teams with exactly teamSize members', () => {
    const players = parsePlayers('Ana; Luis\nPareja B; María; Pedro', 'team');
    expect(validateTeamPlayers(players, 2)).toEqual([]);
  });

  it('reports teams with the wrong number of members', () => {
    // Con teamSize=2, una línea de 2 partes son miembros sin nombre; para
    // provocar el error hace falta 1 parte o 4+ (ni teamSize ni teamSize+1).
    const players = parsePlayers('Ana; Luis\nEquipo suelto\nCuatro; A; B; C', 'team');
    const errors = validateTeamPlayers(players, 2);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toContain('Equipo suelto');
    expect(errors[1]).toContain('Cuatro; A; B; C');
    expect(errors[0]).toContain('2');
  });

  it('ignores individual players', () => {
    expect(validateTeamPlayers([{ name: 'Juan', kind: 'individual' }], 2)).toEqual([]);
  });
});

describe('clampGroupCount', () => {
  it('never exceeds half the players', () => {
    expect(clampGroupCount(8, 6)).toBe(3);
  });

  it('keeps at least one group', () => {
    expect(clampGroupCount(0, 1)).toBe(1);
  });
});

describe('nextPowerOfTwo', () => {
  it('keeps exact powers of two', () => {
    expect(nextPowerOfTwo(2)).toBe(2);
    expect(nextPowerOfTwo(4)).toBe(4);
    expect(nextPowerOfTwo(16)).toBe(16);
  });

  it('rounds up to fit the participants', () => {
    expect(nextPowerOfTwo(3)).toBe(4);
    expect(nextPowerOfTwo(5)).toBe(8);
    expect(nextPowerOfTwo(20)).toBe(32);
    expect(nextPowerOfTwo(33)).toBe(64);
  });

  it('never returns less than two', () => {
    expect(nextPowerOfTwo(0)).toBe(2);
    expect(nextPowerOfTwo(1)).toBe(2);
  });
});

describe('shuffle', () => {
  it('keeps the same elements', () => {
    const input = [1, 2, 3, 4, 5];
    const output = shuffle(input);
    expect(output).toHaveLength(input.length);
    expect([...output].sort()).toEqual([...input].sort());
    expect(input).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('isMatchPlayable', () => {
  const asMatch = (opponent1: unknown, opponent2: unknown): Match =>
    ({ opponent1, opponent2 }) as unknown as Match;

  it('is playable when both sides have a participant', () => {
    expect(isMatchPlayable(asMatch({ id: 1 }, { id: 2 }))).toBe(true);
  });

  it('treats participant id 0 as a valid player', () => {
    expect(isMatchPlayable(asMatch({ id: 0 }, { id: 2 }))).toBe(true);
    expect(isMatchPlayable(asMatch({ id: 0 }, { id: 0 }))).toBe(true);
  });

  it('is not playable with TBD slots', () => {
    expect(isMatchPlayable(asMatch({ id: null }, { id: null }))).toBe(false);
    expect(isMatchPlayable(asMatch({ id: 1 }, { id: null }))).toBe(false);
    expect(isMatchPlayable(asMatch(null, { id: 2 }))).toBe(false);
  });

  it('is not playable for empty bracket placeholders', () => {
    expect(isMatchPlayable(asMatch(null, null))).toBe(false);
  });

  it('only treats null slots as BYE, not TBD objects', () => {
    expect(isByeMatch(asMatch(null, { id: 2 }))).toBe(true);
    expect(isByeMatch(asMatch({ id: null }, { id: 2 }))).toBe(false);
  });
});

describe('buildPodium', () => {
  it('builds gold, silver and bronze from the final standings', () => {
    expect(
      buildPodium([
        { name: 'Ana', rank: 1 },
        { name: 'Luis', rank: 2 },
        { name: 'Marta', rank: 3 },
        { name: 'Pablo', rank: 4 },
      ]),
    ).toEqual([
      { rank: 1, names: ['Ana'] },
      { rank: 2, names: ['Luis'] },
      { rank: 3, names: ['Marta'] },
    ]);
  });

  it('shows shared bronze when there is no third-place match', () => {
    expect(
      buildPodium([
        { name: 'Ana', rank: 1 },
        { name: 'Luis', rank: 2 },
        { name: 'Marta', rank: 3 },
        { name: 'Pablo', rank: 3 },
      ]),
    ).toEqual([
      { rank: 1, names: ['Ana'] },
      { rank: 2, names: ['Luis'] },
      { rank: 3, names: ['Marta', 'Pablo'] },
    ]);
  });

  it('only returns places that exist', () => {
    expect(
      buildPodium([
        { name: 'Ana', rank: 1 },
        { name: 'Luis', rank: 2 },
      ]),
    ).toEqual([
      { rank: 1, names: ['Ana'] },
      { rank: 2, names: ['Luis'] },
    ]);
  });
});

describe('getPodium', () => {
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  function recordWithStage(status: TournamentRecord['status'], type: string): TournamentRecord {
    return {
      status,
      db: {
        stage: [{ id: 7, type }],
      },
    } as unknown as TournamentRecord;
  }

  it('does nothing while the tournament is not finished', async () => {
    expect(await getPodium(recordWithStage('playoffs', 'single_elimination'))).toEqual([]);
  });

  it('uses the elimination standings', async () => {
    const finalStandings = vi.fn().mockResolvedValue([
      { name: 'Ana', rank: 1 },
      { name: 'Luis', rank: 2 },
      { name: 'Marta', rank: 3 },
    ]);
    (globalThis as { window?: unknown }).window = {
      bracketsManager: { get: { finalStandings } },
    };

    const podium = await getPodium(recordWithStage('finished', 'double_elimination'));

    expect(finalStandings).toHaveBeenCalledWith(7);
    expect(podium.map((place) => place.names)).toEqual([['Ana'], ['Luis'], ['Marta']]);
  });

  it('uses round-robin standings only when there is a single group', async () => {
    const finalStandings = vi
      .fn()
      .mockResolvedValueOnce([
        { name: 'Ana', rank: 1, groupId: 1 },
        { name: 'Luis', rank: 2, groupId: 1 },
        { name: 'Marta', rank: 3, groupId: 1 },
      ])
      .mockResolvedValueOnce([
        { name: 'Ana', rank: 1, groupId: 1 },
        { name: 'Luis', rank: 1, groupId: 2 },
      ]);
    (globalThis as { window?: unknown }).window = {
      bracketsManager: { get: { finalStandings } },
    };

    const singleGroup = await getPodium(recordWithStage('finished', 'round_robin'));
    expect(singleGroup.map((place) => place.names)).toEqual([['Ana'], ['Luis'], ['Marta']]);

    const multiGroup = await getPodium(recordWithStage('finished', 'round_robin'));
    expect(multiGroup).toEqual([]);
  });
});

describe('buildProjectedPlayoffs', () => {
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it('builds a provisional bracket without touching the real tournament', async () => {
    const storage = new InMemoryDatabase();
    const manager = new BracketsManager(storage);

    await manager.create.stage({
      tournamentId: 1,
      name: 'Grupos',
      type: 'round_robin',
      seeding: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((name) => ({ name })),
      settings: {
        groupCount: 2,
        roundRobinMode: 'simple',
        seedOrdering: ['groups.effort_balanced'],
      },
    });

    const before = await manager.export();
    await manager.update.match({
      id: before.match[0].id,
      opponent1: { score: 3, result: 'win' },
      opponent2: { score: 0, result: 'loss' },
    });
    const db = await manager.export();

    (globalThis as { window?: unknown }).window = {
      bracketsManager: manager,
      inMemoryDatabase: storage,
    };

    const record = {
      status: 'groups',
      config: {
        format: 'groups_then_elimination',
        qualifiersPerGroup: 2,
        elimination: 'single',
        grandFinal: 'simple',
        consolationFinal: false,
      },
      db,
    } as unknown as TournamentRecord;

    const projected = await buildProjectedPlayoffs(record);

    expect(projected).not.toBeNull();
    expect(projected!.stage).toHaveLength(1);
    expect(projected!.stage[0].type).toBe('single_elimination');
    expect(projected!.participant).toHaveLength(4);

    const after = await manager.export();
    expect(after.stage).toHaveLength(before.stage.length);
    expect(after.match).toHaveLength(db.match.length);
  });
});

describe('validateSet', () => {
  const scoring = DEFAULT_CONFIG.scoring;

  it('accepts a normal 11-7 set', () => {
    expect(validateSet({ a: 11, b: 7 }, scoring).valid).toBe(true);
  });

  it('accepts a deuce set 13-11', () => {
    expect(validateSet({ a: 13, b: 11 }, scoring).valid).toBe(true);
  });

  it('rejects a set below the target', () => {
    expect(validateSet({ a: 9, b: 7 }, scoring).valid).toBe(false);
  });

  it('rejects a win without the required difference', () => {
    expect(validateSet({ a: 11, b: 10 }, scoring).valid).toBe(false);
  });

  it('rejects a draw', () => {
    expect(validateSet({ a: 11, b: 11 }, scoring).valid).toBe(false);
  });

  it('rejects an empty set', () => {
    expect(validateSet({ a: 0, b: 0 }, scoring).valid).toBe(false);
  });
});

describe('setsWon', () => {
  it('counts set wins', () => {
    expect(
      setsWon([
        { a: 11, b: 5 },
        { a: 9, b: 11 },
        { a: 11, b: 13 },
        { a: 11, b: 2 },
      ]),
    ).toEqual({ a: 2, b: 2 });
  });
});

describe('globalResult', () => {
  const sets = [
    { a: 11, b: 5 },
    { a: 11, b: 8 },
    { a: 11, b: 9 },
  ];

  it('marks the winner when finished', () => {
    const result = globalResult(sets, true, false);
    expect(result).toMatchObject({ a: 3, b: 0, winner: 'a', draw: false, valid: true });
  });

  it('allows draws only when permitted', () => {
    const draw = [
      { a: 11, b: 5 },
      { a: 5, b: 11 },
    ];
    expect(globalResult(draw, true, true).valid).toBe(true);
    expect(globalResult(draw, true, false).valid).toBe(false);
  });

  it('is not final while the match is unfinished', () => {
    const result = globalResult(sets, false, false);
    expect(result.winner).toBeNull();
    expect(result.valid).toBe(true);
  });
});

describe('formatSets', () => {
  it('joins non-empty sets', () => {
    expect(
      formatSets([
        { a: 11, b: 5 },
        { a: 0, b: 0 },
        { a: 9, b: 11 },
      ]),
    ).toBe('11-5, 9-11');
  });
});

describe('consolation final', () => {
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  function setupWindow() {
    const storage = new InMemoryDatabase();
    const manager = new BracketsManager(storage);
    (globalThis as { window?: unknown }).window = {
      bracketsManager: manager,
      inMemoryDatabase: storage,
    };
    return manager;
  }

  it('ignora el tercer puesto con cuadro de 2 en vez de fallar', async () => {
    // brackets-manager lanza "reading '0'" al crear el 3er puesto con 2
    // participantes; el core debe desactivarlo solo.
    setupWindow();
    const players = parsePlayers('Ana\nLuis');
    const record = await createTournament({
      name: 'Final directa',
      players,
      config: { ...DEFAULT_CONFIG, format: 'single_elimination', consolationFinal: true },
    });
    expect(record.db.participant).toHaveLength(2);
    const stage = record.db.stage.find((item) => item.type === 'single_elimination');
    const matches = record.db.match.filter((match) => match.stage_id === stage?.id);
    expect(matches).toHaveLength(1); // solo la final, sin partido de tercer puesto
  });

  it('crea el tercer puesto cuando el cuadro tiene 4 o más', async () => {
    setupWindow();
    const players = parsePlayers('Ana\nLuis\nMarta\nPablo');
    const record = await createTournament({
      name: 'Cuatro',
      players,
      config: { ...DEFAULT_CONFIG, format: 'single_elimination', consolationFinal: true },
    });
    const stage = record.db.stage.find((item) => item.type === 'single_elimination');
    const matches = record.db.match.filter((match) => match.stage_id === stage?.id);
    expect(matches).toHaveLength(4); // 2 semis + final + tercer puesto
  });

  it('también lo ignora en eliminación doble con cuadro de 2', async () => {
    setupWindow();
    const players = parsePlayers('Ana\nLuis');
    const record = await createTournament({
      name: 'Doble con 2',
      players,
      config: { ...DEFAULT_CONFIG, format: 'double_elimination', consolationFinal: true },
    });
    expect(record.db.participant).toHaveLength(2);
  });
});

describe('team tournaments', () => {
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it('creates a doubles tournament with generated team names and members', async () => {
    const storage = new InMemoryDatabase();
    const manager = new BracketsManager(storage);
    (globalThis as { window?: unknown }).window = {
      bracketsManager: manager,
      inMemoryDatabase: storage,
    };

    const players = parsePlayers(
      [
        'Ana Torres; Luis García',
        'Pareja X; María López; Pablo Sánchez',
        'Carlos Ruiz; Diego Martín',
        'Lucía Gómez; Elena Vidal',
      ].join('\n'),
      'team',
      2,
    );
    expect(validateTeamPlayers(players, 2)).toEqual([]);

    const record = createTournamentRecord({
      name: 'Dobles amistoso',
      players,
      config: { ...DEFAULT_CONFIG, format: 'single_elimination', participantType: 'team', teamSize: 2 },
    });
    const initialized = await initializeStages(record, players);

    expect(initialized.db.participant).toHaveLength(4);
    const byName = new Map(initialized.db.participant.map((p) => [p.name, p]));
    // Sin nombre explícito, el nombre es "miembro1 / miembro2".
    expect(byName.has('Ana Torres / Luis García')).toBe(true);
    expect(byName.has('Pareja X')).toBe(true);

    const anaLuis = byName.get('Ana Torres / Luis García') as Participant & {
      members?: string[];
      kind?: string;
    };
    expect(anaLuis.kind).toBe('team');
    expect(anaLuis.members).toEqual(['Ana Torres', 'Luis García']);
    expect(participantMembers(initialized, anaLuis.id)).toEqual(['Ana Torres', 'Luis García']);

    // El cuadro muestra los partidos con los nombres de equipo.
    const playable = initialized.db.match.filter(isMatchPlayable);
    expect(playable.length).toBeGreaterThan(0);
    for (const match of playable) {
      const id = match.opponent1?.id;
      if (id !== null && id !== undefined) {
        expect(typeof participantMembers(initialized, id)).toBe('object');
      }
    }
  });
});

describe('saveMatch', () => {
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  function setupWindow() {
    const storage = new InMemoryDatabase();
    const manager = new BracketsManager(storage);
    (globalThis as { window?: unknown }).window = {
      bracketsManager: manager,
      inMemoryDatabase: storage,
    };
    return manager;
  }

  async function createSimpleRecord(
    format: 'round_robin' | 'single_elimination' = 'round_robin',
  ) {
    const playerNames = format === 'round_robin' ? 'Ana\nLuis' : 'Ana\nLuis\nMarta\nPablo';
    return createTournament({
      name: 'Prueba de borrador',
      players: parsePlayers(playerNames),
      config: { ...DEFAULT_CONFIG, format, groupCount: 1 },
    });
  }

  async function finishFourPlayerElimination() {
    const manager = setupWindow();
    const record = await createSimpleRecord('single_elimination');
    const semis = record.db.match.filter(isMatchPlayable);
    const sets = [
      { a: 11, b: 5 },
      { a: 11, b: 6 },
    ];

    let current = await saveMatch(record, {
      matchId: semis[0].id,
      sets,
      finished: true,
    });
    current = await saveMatch(current, {
      matchId: semis[1].id,
      sets,
      finished: true,
    });
    const final = current.db.match.find(
      (item) => item.id !== semis[0].id && item.id !== semis[1].id && isMatchPlayable(item),
    )!;
    current = await saveMatch(current, {
      matchId: final.id,
      sets: [
        { a: 11, b: 7 },
        { a: 11, b: 8 },
      ],
      finished: true,
    });
    return { manager, current, semis };
  }

  it('permite volver a borrador un partido finalizado', async () => {
    setupWindow();
    const record = await createSimpleRecord();
    const match = record.db.match.find(isMatchPlayable)!;

    const finished = await saveMatch(record, {
      matchId: match.id,
      sets: [
        { a: 11, b: 8 },
        { a: 11, b: 9 },
      ],
      finished: true,
    });
    const done = finished.db.match.find((item) => item.id === match.id)!;
    expect(done.status).toBe(MatchStatus.Completed);
    expect(done.opponent1?.result).toBe('win');

    const reverted = await saveMatch(finished, {
      matchId: match.id,
      sets: [
        { a: 11, b: 8 },
        { a: 9, b: 11 },
      ],
      finished: false,
    });
    const draft = reverted.db.match.find((item) => item.id === match.id)!;
    expect(draft.status).not.toBe(MatchStatus.Completed);
    expect(draft.opponent1?.result).toBeUndefined();
    expect(draft.opponent2?.result).toBeUndefined();
    expect(draft.opponent1?.score).toBe(1);
    expect(draft.opponent2?.score).toBe(1);
    expect(reverted.status).toBe('groups');
  });

  it('limpia el walkover al volver a borrador', async () => {
    setupWindow();
    const record = await createSimpleRecord();
    const match = record.db.match.find(isMatchPlayable)!;

    const finished = await saveMatch(record, {
      matchId: match.id,
      sets: [],
      finished: true,
      walkover: 'a',
    });
    const done = finished.db.match.find((item) => item.id === match.id)!;
    expect(done.status).toBe(MatchStatus.Completed);
    expect(matchWalkover(done)).toBe('a');

    const reverted = await saveMatch(finished, {
      matchId: match.id,
      sets: [],
      finished: false,
      walkover: 'a',
    });
    const draft = reverted.db.match.find((item) => item.id === match.id)!;
    expect(draft.status).not.toBe(MatchStatus.Completed);
    expect(matchWalkover(draft)).toBeUndefined();
    expect(draft.opponent1?.forfeit).toBeUndefined();
    expect(draft.opponent2?.forfeit).toBeUndefined();
    expect(draft.opponent1?.result).toBeUndefined();
  });

  it('limpia la ronda siguiente al volver a borrador en eliminatoria', async () => {
    setupWindow();
    const record = await createSimpleRecord('single_elimination');
    const semi = record.db.match.filter(isMatchPlayable)[0];

    const finished = await saveMatch(record, {
      matchId: semi.id,
      sets: [
        { a: 11, b: 5 },
        { a: 11, b: 6 },
      ],
      finished: true,
    });
    const doneSemi = finished.db.match.find((item) => item.id === semi.id)!;
    const winnerId =
      doneSemi.opponent1?.result === 'win' ? doneSemi.opponent1?.id : doneSemi.opponent2?.id;
    const nextBefore = finished.db.match.find(
      (item) =>
        item.id !== semi.id &&
        (item.opponent1?.id === winnerId || item.opponent2?.id === winnerId),
    );
    expect(nextBefore).toBeDefined();

    const reverted = await saveMatch(finished, {
      matchId: semi.id,
      sets: [
        { a: 11, b: 5 },
        { a: 11, b: 6 },
      ],
      finished: false,
    });
    const nextAfter = reverted.db.match.find((item) => item.id === nextBefore!.id)!;
    expect(nextAfter.opponent1?.id).not.toBe(winnerId);
    expect(nextAfter.opponent2?.id).not.toBe(winnerId);
  });

  it('no vuelve a borrador si un partido posterior ya está finalizado', async () => {
    const { manager, current, semis } = await finishFourPlayerElimination();

    await expect(
      saveMatch(current, {
        matchId: semis[0].id,
        sets: [
          { a: 11, b: 5 },
          { a: 11, b: 6 },
        ],
        finished: false,
      }),
    ).rejects.toThrow(
      'No se puede volver a borrador porque ya hay partidos posteriores iniciados o finalizados.',
    );

    const db = await manager.export();
    const semiAfter = db.match.find((item) => item.id === semis[0].id)!;
    expect(semiAfter.status).toBe(MatchStatus.Archived);
    expect(semiAfter.opponent1?.result ?? semiAfter.opponent2?.result).toBe('win');
  });

  it('traduce el error al guardar cambios en un partido bloqueado por rondas posteriores', async () => {
    const { current, semis } = await finishFourPlayerElimination();

    await expect(
      saveMatch(current, {
        matchId: semis[0].id,
        sets: [
          { a: 11, b: 9 },
          { a: 11, b: 7 },
        ],
        finished: true,
      }),
    ).rejects.toThrow(
      'No se pueden guardar cambios en este partido porque ya hay partidos posteriores iniciados o finalizados.',
    );
  });
});
