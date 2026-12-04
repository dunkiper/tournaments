import type { RankingItem } from 'brackets-model';

/**
 * Fórmula de clasificación para tenis de mesa.
 * La librería solo expone los sets como marcador del partido; los puntos
 * por set se usan en el módulo propio de clasificación cuando haga falta.
 */
export function tableTennisRankingFormula(item: RankingItem): number {
  return item.wins * 1_000_000 + item.scoreDifference * 1_000 + item.scoreFor;
}

export const viewerRankingFormula = tableTennisRankingFormula;
