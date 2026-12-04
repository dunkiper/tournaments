import type { Action } from 'svelte/action';
import type { BracketsViewer, MatchWithMetadata, ViewerData } from 'brackets-viewer';
import { viewerRankingFormula } from '../core/standings';

let counter = 0;

export interface ViewerParams {
  data: ViewerData;
  onMatchClick: (match: MatchWithMetadata) => void;
}

type ViewerConstructor = new () => BracketsViewer;

function createViewer(): BracketsViewer {
  if (!window.bracketsViewer) {
    throw new Error('brackets-viewer no está cargado. Revisa el script de vendor.');
  }
  const Viewer = window.bracketsViewer.constructor as ViewerConstructor;
  return new Viewer();
}

export function renderViewer(element: HTMLElement, viewer: BracketsViewer, params: ViewerParams): void {
  if (!element.id) {
    element.id = `brackets-viewer-${++counter}`;
  }
  void viewer.render(params.data, {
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
  const viewer = createViewer();
  const draw = () => renderViewer(node, viewer, current);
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
