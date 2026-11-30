import { paperBackground } from './background';
import { centeredTransform, fitTransform, wheelTransform, type ViewTransform } from './viewport';

// The official bundle exposes these APIs in a separate isolated iframe.
declare const GraphViewer: any;
declare const Graph: any;
declare const mxUtils: any;
declare const mxEvent: any;
declare const mxStencilRegistry: any;
declare const mxSvgCanvas2D: any;
let viewer: any;
const container = document.getElementById('graph')!;
const report = () => parent.postMessage({ type: 'drawio:zoom', zoom: viewer.graph.view.scale }, '*');
function currentView(): ViewTransform { return { scale: viewer.graph.view.scale, translate: viewer.graph.view.translate }; }
function viewport() {
  const rect = container.getBoundingClientRect();
  return { width: container.clientWidth || rect.width, height: container.clientHeight || rect.height };
}
function applyView(next: ViewTransform | undefined) {
  if (!next) return;
  viewer.graph.view.scaleAndTranslate(next.scale, next.translate.x, next.translate.y);
  report();
}
function fit() { applyView(fitTransform(viewer.graph.getGraphBounds(), currentView(), viewport())); }
function background(xml: Element) {
  const requested = paperBackground(xml.getAttribute('background'));
  // A name not recognized by the browser leaves the white value unchanged.
  container.style.backgroundColor = '#ffffff';
  container.style.backgroundColor = requested;
  const color = container.style.backgroundColor || '#ffffff';
  viewer.graph.background = color;
  viewer.graph.defaultPageBackgroundColor = color;
  viewer.graph.diagramBackgroundColor = color;
  viewer.graph.transparentBackground = false;
  viewer.graph.view.validateBackground();
}
// With responsive:false, the built-in handler resizes the container to the graph.
// Only our code handles fitting and viewport changes.
GraphViewer.prototype.addSizeHandler = () => {};
GraphViewer.prototype.installBackgroundColorHandler = () => {};
// Capture on the canvas leaves the host untouched and stops duplicate vendor gestures.
container.addEventListener('wheel', (event) => {
  if (!viewer) return;
  const rect = container.getBoundingClientRect();
  const next = wheelTransform(event, currentView(), viewport(), { x: event.clientX - rect.left, y: event.clientY - rect.top });
  if (!next) return;
  event.preventDefault(); event.stopImmediatePropagation();
  applyView(next);
}, { passive: false, capture: true });
// Built-in stencils are already registered by the bundle: no lazy XML loading.
mxStencilRegistry.loadStencilSet = () => { throw new Error('Dynamic stencils are disabled.'); };
Graph.prototype.openLink = () => null;
Graph.prototype.getLinkForCell = () => null;
Graph.prototype.getTooltipForCell = () => '';
Graph.prototype.foldingEnabled = false;
// Additional barrier for resources in built-in shapes/stencils themselves.
// The worker rejects document SVG; data SVG here can only be resources from
// the trusted local library. Relative/network URLs never reach the DOM.
const image = mxSvgCanvas2D.prototype.image;
mxSvgCanvas2D.prototype.image = function(...args: any[]) {
  if (typeof args[4] !== 'string' || !/^data:image\//i.test(args[4])) {
    parent.postMessage({ type: 'drawio:warning' }, '*'); return;
  }
  return image.apply(this, args);
};
window.addEventListener('message', (event) => {
  if (event.source !== parent || !event.data || typeof event.data !== 'object') return;
  try {
    if (event.data.type === 'drawio:render' && typeof event.data.xml === 'string') {
      if (viewer) return;
      const xml = mxUtils.parseXml(event.data.xml).documentElement;
      viewer = new GraphViewer(container, xml, { toolbar: '', lightbox: false, nav: false, resize: false,
        responsive: false, 'dark-mode': 'light', 'auto-fit': false, 'auto-crop': false, 'check-visible-state': false,
        'browser-translate': false, 'show-note-icons': false, 'show-link-icons': false, 'show-tooltip-icons': false });
      viewer.graph.setEnabled(false);
      viewer.graph.setPanning(true);
      viewer.graph.panningHandler.useLeftButtonForPanning = true;
      viewer.graph.setTooltips(false);
      viewer.graph.view.addListener(mxEvent.SCALE, report);
      background(xml);
      fit();
      parent.postMessage({ type: 'drawio:rendered', zoom: viewer.graph.view.scale }, '*');
    } else if (event.data.type === 'drawio:command' && viewer) {
      const action = event.data.action;
      if (action === 'zoomIn' && viewer.graph.view.scale < 8) viewer.graph.zoomTo(Math.min(8, viewer.graph.view.scale * 1.2));
      if (action === 'zoomOut' && viewer.graph.view.scale > 0.05) viewer.graph.zoomTo(Math.max(0.05, viewer.graph.view.scale / 1.2));
      if (action === 'fit') fit();
      if (action === 'reset') applyView(centeredTransform(viewer.graph.getGraphBounds(), currentView(), viewport(), 1));
      report();
    }
  } catch { parent.postMessage({ type: 'drawio:error' }, '*'); }
});
new ResizeObserver(() => { if (viewer) fit(); }).observe(container);
