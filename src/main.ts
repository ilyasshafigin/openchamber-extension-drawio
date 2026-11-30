import { connectHost } from '@openchamber/sdk';
import { applyHostReady } from '@openchamber/sdk/ui';
import { bindReadOnly } from './lifecycle';
import { LIMITS } from './limits';
import { createPagePreference } from './page-preference';
import type { SafeDocument } from './preprocess';
import { createViewerUI, type ViewerUIState } from './viewer-ui';

const host = connectHost();
const preference = createPagePreference(host.storage);
host.onReady((context) => {
  applyHostReady(context, document.documentElement);
  preference.ready(context.directory, context.features?.deviceStorage === true);
});
let state: ViewerUIState = { phase: 'empty', pages: [], selectedPage: 0, zoom: 1 };
let safe: SafeDocument | undefined;
let worker: Worker | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let renderTimer: ReturnType<typeof setTimeout> | undefined;
let frame: HTMLIFrameElement | undefined;
let generation = 0;
const ui = createViewerUI(document.getElementById('root')!, {
  onPageChange: (index) => { if (safe?.pages[index]) { preference.select(index); state.selectedPage = index; mountPage(); } },
  onZoomIn: () => command('zoomIn'), onZoomOut: () => command('zoomOut'),
  onFit: () => command('fit'), onReset: () => command('reset'),
});
function command(action: string) { frame?.contentWindow?.postMessage({ type: 'drawio:command', action }, '*'); }
function update() { ui.update({ ...state }); }
function stop() { worker?.terminate(); worker = undefined; clearTimeout(timer); timer = undefined; }
function removeFrame() { clearTimeout(renderTimer); renderTimer = undefined; frame?.remove(); frame = undefined; }
function error(message: string) { stop(); removeFrame(); state = { ...state, phase: 'error', message }; update(); }
function mountPage() {
  const xml = safe!.pages[state.selectedPage]!.xml;
  removeFrame();
  state = { ...state, phase: 'loading', zoom: 1, message: undefined };
  frame = document.createElement('iframe');
  frame.sandbox.add('allow-scripts');
  frame.title = 'Draw.io diagram — read-only';
  frame.style.cssText = 'width:100%;height:100%;border:0;display:block';
  const current = frame;
  frame.onload = () => { if (frame === current) current.contentWindow?.postMessage({ type: 'drawio:render', xml }, '*'); };
  frame.onerror = () => { if (frame === current) error('Could not load the local engine. Open the source view.'); };
  // This diagnoses an incomplete startup; it does not interrupt the synchronous renderer.
  renderTimer = setTimeout(() => { if (frame === current) error('The engine did not confirm diagram rendering. Open the source view.'); }, LIMITS.renderInitMs);
  frame.src = './engine.html';
  ui.viewport.replaceChildren(frame);
  update();
}
window.addEventListener('message', (event) => {
  if (!frame || event.source !== frame.contentWindow || !event.data || typeof event.data !== 'object') return;
  if (event.data.type === 'drawio:rendered' && Number.isFinite(event.data.zoom)) {
    clearTimeout(renderTimer); renderTimer = undefined;
    state = { ...state, phase: 'ready', zoom: event.data.zoom }; update();
  } else if (event.data.type === 'drawio:zoom' && Number.isFinite(event.data.zoom)) {
    state.zoom = event.data.zoom; update();
  } else if (event.data.type === 'drawio:warning') {
    state.warning = 'Non-local resources in a built-in shape were disabled. No network requests are made.'; update();
  } else if (event.data.type === 'drawio:error') error('Could not render the diagram. Open the source view.');
});
bindReadOnly(host, (text, path) => {
  stop(); removeFrame(); safe = undefined;
  const current = ++generation;
  preference.open(path);
  state = { phase: 'loading', pages: [], selectedPage: 0, zoom: 1 }; update();
  if (text === undefined) return;
  timer = setTimeout(() => { if (generation === current) error('Diagram parsing exceeded 8 seconds. Open the source view.'); }, LIMITS.workerMs);
  void (async () => {
    try {
      // Blob enables a classic worker even with the guest iframe's opaque origin.
      const response = await fetch('./parse-worker.js');
      if (!response.ok) throw new Error('Could not load the local diagram processor.');
      const code = await response.text();
      if (generation !== current || state.phase !== 'loading') return;
      const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
      worker = new Worker(url);
      URL.revokeObjectURL(url);
      worker.onerror = () => error('Isolated diagram processor error.');
      worker.onmessage = (event) => {
        if (generation !== current) return;
        stop();
        if (!event.data.ok) { error(event.data.error); return; }
        safe = event.data.document;
        state = { phase: 'loading', pages: safe!.pages.map(({ id, label }) => ({ id, label })), selectedPage: 0, zoom: 1, warning: safe!.warning };
        mountPage();
        preference.pages(safe!.pages, (index) => {
          if (generation === current && state.phase !== 'error' && safe?.pages[index] && state.selectedPage !== index) {
            state.selectedPage = index; mountPage();
          }
        });
      };
      worker.postMessage(text);
    } catch (cause) { if (generation === current) error(cause instanceof Error ? cause.message : 'Could not load the diagram.'); }
  })();
});
window.addEventListener('pagehide', () => { ++generation; preference.dispose(); stop(); removeFrame(); ui.dispose(); });
update();
