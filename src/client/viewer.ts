import type { Action } from 'svelte/action';
import type { MatchWithMetadata, ViewerData } from 'brackets-viewer';
import { viewerRankingFormula } from '../core/standings';

let counter = 0;

export interface ViewerParams {
  data: ViewerData;
  onMatchClick: (match: MatchWithMetadata) => void;
}

export function renderViewer(element: HTMLElement, params: ViewerParams): void {
  if (!element.id) {
    element.id = `brackets-viewer-${++counter}`;
  }
  window.bracketsViewer.render(params.data, {
    selector: `#${element.id}`,
    clear: true,
    onMatchClick: params.onMatchClick,
    showRankingTable: true,
    rankingFormula: viewerRankingFormula,
    participantOriginPlacement: 'before',
    separatedChildCountLabel: true,
    showSlotsOrigin: true,
    showLowerBracketSlotsOrigin: true,
    highlightParticipantOnHover: true,
  });
}

export const bracketViewer: Action<HTMLElement, ViewerParams> = (node, initial) => {
  let current = initial;
  const draw = () => renderViewer(node, current);
  draw();
  return {
    update(next: ViewerParams) {
      current = next;
      draw();
    },
    destroy() {
      node.innerHTML = '';
    },
  };
};
