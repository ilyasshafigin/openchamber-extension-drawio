import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { pngHeader } from './fixtures';

// The bounded scanner only extracts one vendor function under test, not diagrams.
// Strings and escapes do not affect bracket balance.
function vendorFunction(bundle: string, marker: string): string {
  const markerIndex = bundle.indexOf(marker);
  if (markerIndex < 0) throw new Error('Vendor function under test not found');
  const start = bundle.indexOf('function', markerIndex);
  const body = bundle.indexOf('{', start);
  let depth = 0;
  let quote = '';
  for (let index = body; index < Math.min(body + 4096, bundle.length); index++) {
    const char = bundle[index]!;
    if (quote) {
      if (char === '\\') index++;
      else if (char === quote) quote = '';
    } else if (char === '"' || char === "'") quote = char;
    else if (char === '{') depth++;
    else if (char === '}' && --depth === 0) return bundle.slice(start, index + 1);
  }
  throw new Error('Vendor function under test exceeds expected bounds');
}

async function engineHarness(pageColor: string | null = null) {
  const messages: any[] = [];
  const images: unknown[][] = [];
  const calls: string[] = [];
  let listener!: (event: any) => void;
  let wheelListener!: (event: any) => void;
  let wheelOptions: unknown;
  let resized!: () => void;
  let graph: any;
  let config: any;
  const windowEvents: string[] = [];
  const size = { width: 800, height: 600 };
  let surfaceColor = '';
  const style = {
    get backgroundColor() { return surfaceColor; },
    set backgroundColor(color: string) { if (color.startsWith('#') || ['navy', 'red', 'white', 'black'].includes(color)) surfaceColor = color; },
  };
  const container = { style, get clientWidth() { return size.width; }, get clientHeight() { return size.height; },
    getBoundingClientRect: () => ({ left: 10, top: 20, ...size }),
    addEventListener: (type: string, callback: typeof wheelListener, options: unknown) => { expect(type).toBe('wheel'); wheelListener = callback; wheelOptions = options; },
  };
  const parent = { postMessage: (message: any) => { messages.push(message); calls.push(message.type); } };
  function Graph() {}
  class Canvas { image(...args: unknown[]) { images.push(args); } }
  function Viewer(this: any, _container: unknown, _xml: unknown, options: unknown) {
    config = options;
    this.graph = graph = {
      view: { scale: 1, translate: { x: 0, y: 0 }, addListener() {}, validateBackground() { calls.push('background'); },
        scaleAndTranslate(scale: number, x: number, y: number) { calls.push('transform'); this.scale = scale; this.translate = { x, y }; } },
      panningHandler: {}, setEnabled() {}, setPanning() {}, setTooltips() {},
      getGraphBounds() { const { scale, translate } = this.view; return { x: translate.x * scale, y: translate.y * scale, width: 752 * scale, height: 552 * scale }; },
      fit() { throw new Error('Built-in fit must not be called'); }, center() { throw new Error('Built-in center must not be called'); }, zoomTo(scale: number) { this.view.scale = scale; },
    };
    this.addSizeHandler(); this.installBackgroundColorHandler();
  }
  Viewer.prototype.addSizeHandler = () => { calls.push('vendorResize'); };
  Viewer.prototype.installBackgroundColorHandler = () => { calls.push('vendorBackground'); };
  const registry: any = {};
  const built = await Bun.build({ entrypoints: [`${import.meta.dir}/../src/engine.ts`], format: 'iife', target: 'browser' });
  expect(built.success).toBe(true);
  runInNewContext(await built.outputs[0]!.text(), {
    GraphViewer: Viewer, Graph, mxSvgCanvas2D: Canvas, mxStencilRegistry: registry,
    mxUtils: { parseXml: () => ({ documentElement: { getAttribute: () => pageColor } }) }, mxEvent: { SCALE: 'scale' },
    document: { getElementById: () => container },
    window: { addEventListener: (type: string, callback: typeof listener) => { windowEvents.push(type); listener = callback; } },
    parent, ResizeObserver: class { constructor(callback: () => void) { resized = callback; } observe() {} },
  });
  return { messages, images, calls, parent, Canvas, registry, Graph, size, container, windowEvents,
    get graph() { return graph; }, get config() { return config; }, wheelOptions,
    send: (event: any) => listener(event), wheel: (event: any) => wheelListener(event), resize: () => resized(),
    open: () => listener({ source: parent, data: { type: 'drawio:render', xml: '<synthetic/>' } }),
    command: (action: string) => listener({ source: parent, data: { type: 'drawio:command', action } }),
  };
}

test('mocked engine: confirmation after fit, resources do not reach the image sink', async () => {
  const harness = await engineHarness();
  const { messages, images, calls, parent, Canvas, registry, Graph } = harness;
  const listener = harness.send;
  listener({ source: {}, data: { type: 'drawio:render', xml: '<ignored/>' } });
  expect(messages).toHaveLength(0);
  listener({ source: parent, data: { type: 'drawio:render', xml: '<synthetic/>' } });
  expect(calls.indexOf('transform')).toBeLessThan(calls.indexOf('drawio:rendered'));
  expect(messages.at(-1)).toEqual({ type: 'drawio:rendered', zoom: 1 });
  const canvas = new Canvas() as any;
  for (const src of ['https://example.invalid/a', '../relative.png', '//example.invalid/b']) canvas.image(0, 0, 10, 10, src);
  expect(images).toHaveLength(0);
  expect(messages.filter((message) => message.type === 'drawio:warning')).toHaveLength(3);
  canvas.image(0, 0, 10, 10, `data:image/png,${pngHeader(1, 1)}`);
  expect(images).toHaveLength(1);
  expect(() => registry.loadStencilSet('network')).toThrow('disabled');
  expect((Graph.prototype as any).openLink('https://example.invalid')).toBeNull();
  // Actual fragment of the shipped bundle, without DOM/browser.
  const bundle = await readFile(`${import.meta.dir}/../viewer/vendor/viewer-static.min.js`, 'utf8');
  const foreground = vendorFunction(bundle, 'mxSAPIconShape.prototype.foreground=function(');
  expect(foreground).toContain('GRAPH_IMAGE_PATH+"/lib/sap/"');
  const paint = runInNewContext(`(${foreground})`, {
    GRAPH_IMAGE_PATH: './vendor/img', mxUtils: { getValue: (style: any, key: string, fallback: string) => style[key] ?? fallback },
  });
  images.length = 0; messages.length = 0;
  paint.call({ style: { SAPIcon: 'test' } }, canvas, 0, 0, 100, 100);
  expect(images).toHaveLength(0);
  expect(messages).toEqual([{ type: 'drawio:warning' }]);
  canvas.image(0, 0, 1, 1, `data:image/png,${pngHeader(1, 1)}`);
  expect(images).toHaveLength(1);
});

test('mocked engine: one local wheel handler, pan and pointer-anchored zoom', async () => {
  const harness = await engineHarness();
  let prevented = 0;
  let stopped = 0;
  const event = { deltaX: 0, deltaY: 32, deltaMode: 0, shiftKey: false, ctrlKey: false, metaKey: false,
    clientX: 210, clientY: 120, preventDefault() { prevented++; }, stopImmediatePropagation() { stopped++; } };
  harness.wheel(event);
  expect(prevented).toBe(0);
  harness.open();
  expect(harness.wheelOptions).toEqual({ passive: false, capture: true });
  expect(harness.windowEvents).toEqual(['message']);
  harness.wheel(event);
  expect(harness.graph.view.translate).toEqual({ x: 24, y: -8 });
  harness.wheel({ ...event, deltaX: 16, deltaY: 0 });
  expect(harness.graph.view.translate).toEqual({ x: 8, y: -8 });
  harness.wheel({ ...event, deltaY: 2, deltaMode: 1, shiftKey: true });
  expect(harness.graph.view.translate).toEqual({ x: -24, y: -8 });
  harness.wheel({ ...event, deltaY: 1, deltaMode: 2 });
  expect(harness.graph.view.translate).toEqual({ x: -24, y: -608 });
  const before = { scale: harness.graph.view.scale, translate: { ...harness.graph.view.translate } };
  harness.wheel({ ...event, deltaY: -100, metaKey: true });
  const after = harness.graph.view;
  expect(200 / after.scale - after.translate.x).toBeCloseTo(200 / before.scale - before.translate.x);
  expect(100 / after.scale - after.translate.y).toBeCloseTo(100 / before.scale - before.translate.y);
  expect(prevented).toBe(5); expect(stopped).toBe(5);
  harness.wheel({ ...event, deltaY: NaN });
  expect(prevented).toBe(5);
});

test('mocked engine: Fit and ResizeObserver use the actual viewport; 100% is predictable', async () => {
  const harness = await engineHarness(); harness.open();
  expect(harness.calls).not.toContain('vendorResize'); expect(harness.calls).not.toContain('vendorBackground');
  expect(harness.config.responsive).toBe(false);
  harness.size.width = 400; harness.size.height = 300; harness.resize();
  const resizedScale = harness.graph.view.scale;
  expect(resizedScale).toBeCloseTo(252 / 552);
  harness.command('reset'); expect(harness.graph.view.scale).toBe(1);
  harness.command('fit'); expect(harness.graph.view.scale).toBeCloseTo(resizedScale);
  harness.size.width = 0; harness.size.height = 0; harness.resize();
  expect(harness.graph.view.scale).toBeCloseTo(resizedScale);
  harness.size.width = 800; harness.size.height = 600; harness.resize();
  expect(harness.graph.view.scale).toBeCloseTo(1);
});

test('mocked engine: light mode and white base do not overwrite explicit page background', async () => {
  for (const [input, expected] of [[null, '#ffffff'], ['none', '#ffffff'], ['transparent', '#ffffff'], ['#000000', '#000000'], ['#0008', '#777777'], ['navy', 'navy'], ['notacolor', '#ffffff'], ['url(x)', '#ffffff']] as const) {
    const harness = await engineHarness(input); harness.open();
    expect(harness.config['dark-mode']).toBe('light');
    expect(harness.container.style.backgroundColor).toBe(expected);
    expect(harness.graph.background).toBe(expected);
    expect(harness.graph.diagramBackgroundColor).toBe(expected);
    expect(harness.graph.defaultPageBackgroundColor).toBe(expected);
  }
});

test('local configuration blocks network APIs without invoking implementations', async () => {
  const source = await readFile(`${import.meta.dir}/../viewer/vendor-config.js`, 'utf8');
  const window: any = {};
  runInNewContext(source, { window, document: { addEventListener() {} } });
  await expect(window.fetch('https://example.invalid')).rejects.toThrow('Network access is disabled');
  expect(() => new window.XMLHttpRequest().open('GET', 'https://example.invalid')).toThrow('Network access is disabled');
  expect(() => new window.WebSocket('wss://example.invalid')).toThrow('Network access is disabled');
  expect(window.open('https://example.invalid')).toBeNull();
});
