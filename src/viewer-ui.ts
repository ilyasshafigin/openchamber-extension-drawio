import { mountBanner, mountButton, mountEmpty, mountSelect, mountSpinner } from '@openchamber/sdk/ui';

export interface ViewerCallbacks {
  onPageChange(index: number): void;
  onZoomIn(): void;
  onZoomOut(): void;
  onFit(): void;
  onReset(): void;
}

export interface ViewerUIState {
  phase: 'empty' | 'loading' | 'ready' | 'error';
  pages: { id: string; label: string }[];
  selectedPage: number;
  zoom: number;
  message?: string;
  warning?: string;
}

export interface ViewerUI {
  viewport: HTMLElement;
  update(state: ViewerUIState): void;
  dispose(): void;
}

export function createViewerUI(root: HTMLElement, callbacks: ViewerCallbacks): ViewerUI {
  const shell = document.createElement('div');
  shell.className = 'viewer';
  const toolbar = document.createElement('div');
  toolbar.className = 'viewer-toolbar';
  toolbar.setAttribute('role', 'group');
  toolbar.setAttribute('aria-label', 'Diagram controls');
  const pageSlot = document.createElement('div');
  pageSlot.className = 'viewer-page';
  const zoomGroup = document.createElement('div');
  zoomGroup.className = 'viewer-zoom';
  zoomGroup.setAttribute('role', 'group');
  zoomGroup.setAttribute('aria-label', 'Diagram zoom');
  const warningSlot = document.createElement('div');
  warningSlot.className = 'viewer-warning';
  const canvas = document.createElement('div');
  canvas.className = 'viewer-canvas';
  const viewport = document.createElement('div');
  viewport.className = 'viewer-viewport';
  viewport.setAttribute('aria-label', 'Diagram');
  const overlay = document.createElement('div');
  overlay.className = 'viewer-overlay';
  overlay.setAttribute('role', 'status');
  overlay.setAttribute('aria-live', 'polite');
  const emptySlot = document.createElement('div');
  const spinnerSlot = document.createElement('div');
  overlay.append(emptySlot, spinnerSlot);
  canvas.append(viewport, overlay);
  toolbar.append(pageSlot, zoomGroup);
  shell.append(toolbar, warningSlot, canvas);
  root.replaceChildren(shell);

  const select = mountSelect(pageSlot, {
    label: 'Page',
    value: null,
    options: [],
    placeholder: 'No pages',
    disabled: true,
    onChange: (value) => callbacks.onPageChange(Number(value)),
  });
  const addButton = (label: string, onClick: () => void, accessibleName?: string) => {
    const slot = document.createElement('div');
    zoomGroup.append(slot);
    const handle = mountButton(slot, { label, onClick, variant: 'outline', size: 'sm', disabled: true });
    if (accessibleName) {
      const button = slot.querySelector('button');
      button?.setAttribute('aria-label', accessibleName);
      button?.setAttribute('title', accessibleName);
    }
    return handle;
  };
  const zoomOut = addButton('−', callbacks.onZoomOut, 'Zoom out');
  const zoomValue = document.createElement('span');
  zoomValue.className = 'viewer-zoom-value';
  zoomValue.setAttribute('aria-label', 'Current zoom');
  zoomValue.textContent = '—';
  zoomGroup.append(zoomValue);
  const zoomIn = addButton('+', callbacks.onZoomIn, 'Zoom in');
  const fit = addButton('Fit', callbacks.onFit);
  const reset = addButton('100%', callbacks.onReset);
  const warning = mountBanner(warningSlot, { tone: 'warning', title: 'Viewing limitations' });
  const empty = mountEmpty(emptySlot, { title: 'Waiting for file' });
  const spinner = mountSpinner(spinnerSlot, { label: 'Loading diagram' });
  warningSlot.hidden = true;
  spinnerSlot.hidden = true;

  return {
    viewport,
    update(state) {
      const ready = state.phase === 'ready';
      select.update({
        options: state.pages.map((page, index) => ({ id: String(index), label: page.label })),
        value: state.pages[state.selectedPage] ? String(state.selectedPage) : null,
        disabled: !ready || state.pages.length <= 1,
      });
      for (const button of [zoomOut, zoomIn, fit, reset]) button.update({ disabled: !ready });
      zoomValue.textContent = ready && Number.isFinite(state.zoom) ? `${Math.round(state.zoom * 100)}%` : '—';
      warningSlot.hidden = !state.warning;
      if (state.warning) warning.update({ body: state.warning });
      overlay.hidden = ready;
      canvas.setAttribute('aria-busy', String(state.phase === 'loading'));
      spinnerSlot.hidden = state.phase !== 'loading';
      emptySlot.hidden = state.phase === 'loading';
      if (state.phase === 'empty') {
        empty.update({ title: 'Waiting for file', body: state.message });
      } else if (state.phase === 'error') {
        empty.update({ title: 'Could not open diagram', body: state.message ?? 'Check the file contents.' });
      }
    },
    dispose() {
      select.dispose();
      for (const button of [zoomOut, zoomIn, fit, reset]) button.dispose();
      warning.dispose();
      empty.dispose();
      spinner.dispose();
      shell.remove();
    },
  };
}
