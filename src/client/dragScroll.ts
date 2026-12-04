export interface DragScrollOptions {
  /** Distancia mínima en píxeles antes de considerar que es un arrastre. */
  threshold?: number;
}

/**
 * Permite desplazar un contenedor con overflow arrastrando con el ratón o el
 * lápiz. En táctil se deja el desplazamiento nativo para no interferir.
 *
 * Si se arrastra, se cancela el clic posterior para que no se abra por error
 * el partido sobre el que se ha empezado a arrastrar.
 */
export function dragScroll(node: HTMLElement, options: DragScrollOptions = {}) {
  const threshold = options.threshold ?? 6;

  let pointerId: number | null = null;
  let startX = 0;
  let startY = 0;
  let startLeft = 0;
  let startTop = 0;
  let dragging = false;
  let suppressClick = false;
  let resetTimer: ReturnType<typeof setTimeout> | undefined;

  function onPointerDown(event: PointerEvent) {
    if (event.pointerType === 'touch' || event.button !== 0) return;
    pointerId = event.pointerId;
    startX = event.clientX;
    startY = event.clientY;
    startLeft = node.scrollLeft;
    startTop = node.scrollTop;
    dragging = false;
    suppressClick = false;
    clearTimeout(resetTimer);
  }

  function onPointerMove(event: PointerEvent) {
    if (pointerId !== event.pointerId) return;

    const dx = event.clientX - startX;
    const dy = event.clientY - startY;

    if (!dragging) {
      if (Math.hypot(dx, dy) < threshold) return;
      dragging = true;
      suppressClick = true;
      node.classList.add('dragging');
      node.setPointerCapture(event.pointerId);
    }

    event.preventDefault();
    node.scrollLeft = startLeft - dx;
    node.scrollTop = startTop - dy;
  }

  function finish(event: PointerEvent) {
    if (pointerId !== event.pointerId) return;
    pointerId = null;
    dragging = false;
    node.classList.remove('dragging');

    if (node.hasPointerCapture(event.pointerId)) {
      node.releasePointerCapture(event.pointerId);
    }

    // El clic se dispara justo después de pointerup. Si no llega, limpiamos
    // la supresión en el siguiente tick para no bloquear clics futuros.
    if (suppressClick) {
      resetTimer = setTimeout(() => {
        suppressClick = false;
      }, 0);
    }
  }

  function onClickCapture(event: MouseEvent) {
    if (!suppressClick) return;
    suppressClick = false;
    event.preventDefault();
    event.stopPropagation();
  }

  node.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', finish);
  window.addEventListener('pointercancel', finish);
  node.addEventListener('click', onClickCapture, true);

  return {
    destroy() {
      clearTimeout(resetTimer);
      node.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      node.removeEventListener('click', onClickCapture, true);
      node.classList.remove('dragging');
    },
  };
}
