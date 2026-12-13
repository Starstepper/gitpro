export interface SplitPaneOptions {
  container: HTMLElement;
  left: HTMLElement;
  right: HTMLElement;
  initialRatio?: number;
  minLeftWidth?: number;
  minRightWidth?: number;
  orientation?: 'horizontal' | 'vertical';
  ariaLabel?: string;
}

export interface SplitPaneInstance {
  setLeftVisible(visible: boolean): void;
  destroy(): void;
}

export function createSplitPane(options: SplitPaneOptions): SplitPaneInstance {
  const {
    container,
    left,
    right,
    initialRatio = 0.5,
    minLeftWidth = 180,
    minRightWidth = 180,
    orientation = 'horizontal',
    ariaLabel = 'Resize panes',
  } = options;

  const isVertical = orientation === 'vertical';
  let ratio = Math.min(1, Math.max(0, initialRatio));
  let leftVisible = true;
  let isDragging = false;
  let activePointerId: number | null = null;

  const root = document.createElement('div');
  root.className = `split-pane${isVertical ? ' split-pane--vertical' : ''}`;

  const leftWrapper = document.createElement('div');
  leftWrapper.className = 'split-pane__pane split-pane__pane--left';
  leftWrapper.appendChild(left);

  const divider = document.createElement('div');
  divider.className = 'split-pane__divider';
  divider.setAttribute('role', 'separator');
  divider.setAttribute('aria-orientation', isVertical ? 'horizontal' : 'vertical');
  divider.setAttribute('aria-label', ariaLabel);
  divider.setAttribute('aria-valuemin', '0');
  divider.setAttribute('aria-valuemax', '100');
  divider.tabIndex = 0;

  const rightWrapper = document.createElement('div');
  rightWrapper.className = 'split-pane__pane split-pane__pane--right';
  rightWrapper.appendChild(right);

  root.append(leftWrapper, divider, rightWrapper);
  container.appendChild(root);

  function getAvailableSize(): number {
    const rootRect = root.getBoundingClientRect();
    const dividerRect = divider.getBoundingClientRect();
    return Math.max(
      0,
      (isVertical ? rootRect.height - dividerRect.height : rootRect.width - dividerRect.width),
    );
  }

  function clampLeftSize(desiredSize: number, availableSize: number): number {
    if (availableSize <= 0) {
      return 0;
    }
    const effectiveMinLeft = Math.min(minLeftWidth, availableSize / 2);
    const effectiveMinRight = Math.min(minRightWidth, availableSize / 2);
    const maxLeft = Math.max(effectiveMinLeft, availableSize - effectiveMinRight);
    return Math.min(maxLeft, Math.max(effectiveMinLeft, desiredSize));
  }

  function applyLayout(): void {
    if (!leftVisible) {
      return;
    }
    const availableSize = getAvailableSize();
    if (availableSize <= 0) {
      return;
    }
    const clampedSize = clampLeftSize(ratio * availableSize, availableSize);
    if (isVertical) {
      leftWrapper.style.height = `${clampedSize}px`;
      leftWrapper.style.width = '';
    } else {
      leftWrapper.style.width = `${clampedSize}px`;
      leftWrapper.style.height = '';
    }
    const percent = Math.round((clampedSize / availableSize) * 100);
    divider.setAttribute('aria-valuenow', String(percent));
  }

  function updateFromPointer(clientX: number, clientY: number): void {
    const rect = root.getBoundingClientRect();
    const dividerRect = divider.getBoundingClientRect();
    const availableSize = getAvailableSize();
    if (availableSize <= 0) {
      return;
    }
    const desiredLeftSize = isVertical
      ? clientY - rect.top - dividerRect.height / 2
      : clientX - rect.left - dividerRect.width / 2;
    const clampedSize = clampLeftSize(desiredLeftSize, availableSize);
    ratio = clampedSize / availableSize;
    applyLayout();
  }

  function stopDragging(): void {
    if (!isDragging) {
      return;
    }
    isDragging = false;
    if (activePointerId !== null && divider.hasPointerCapture(activePointerId)) {
      divider.releasePointerCapture(activePointerId);
    }
    activePointerId = null;
    root.classList.remove('split-pane--dragging');
    divider.classList.remove('split-pane__divider--active');
  }

  const onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    isDragging = true;
    activePointerId = event.pointerId;
    divider.setPointerCapture(event.pointerId);
    root.classList.add('split-pane--dragging');
    divider.classList.add('split-pane__divider--active');
    updateFromPointer(event.clientX, event.clientY);
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (!isDragging || event.pointerId !== activePointerId) {
      return;
    }
    updateFromPointer(event.clientX, event.clientY);
  };

  const onPointerUp = (event: PointerEvent): void => {
    if (event.pointerId !== activePointerId) {
      return;
    }
    stopDragging();
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    const stepPx = 24;
    const availableSize = getAvailableSize();
    if (availableSize <= 0) {
      return;
    }
    const decrementKey = isVertical ? 'ArrowUp' : 'ArrowLeft';
    const incrementKey = isVertical ? 'ArrowDown' : 'ArrowRight';
    if (event.key === decrementKey) {
      event.preventDefault();
      const nextSize = clampLeftSize(ratio * availableSize - stepPx, availableSize);
      ratio = nextSize / availableSize;
      applyLayout();
    } else if (event.key === incrementKey) {
      event.preventDefault();
      const nextSize = clampLeftSize(ratio * availableSize + stepPx, availableSize);
      ratio = nextSize / availableSize;
      applyLayout();
    }
  };

  divider.addEventListener('pointerdown', onPointerDown);
  divider.addEventListener('pointermove', onPointerMove);
  divider.addEventListener('pointerup', onPointerUp);
  divider.addEventListener('pointercancel', onPointerUp);
  divider.addEventListener('keydown', onKeyDown);

  const resizeObserver = new ResizeObserver(() => {
    applyLayout();
  });
  resizeObserver.observe(root);

  applyLayout();

  return {
    setLeftVisible(visible: boolean): void {
      leftVisible = visible;
      leftWrapper.hidden = !visible;
      divider.hidden = !visible;
      applyLayout();
    },
    destroy(): void {
      stopDragging();
      resizeObserver.disconnect();
      divider.removeEventListener('pointerdown', onPointerDown);
      divider.removeEventListener('pointermove', onPointerMove);
      divider.removeEventListener('pointerup', onPointerUp);
      divider.removeEventListener('pointercancel', onPointerUp);
      divider.removeEventListener('keydown', onKeyDown);
      root.remove();
    },
  };
}
