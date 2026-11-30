import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const root = `${import.meta.dir}/..`;
const text = (path: string) => readFile(`${root}/${path}`, 'utf8');
test('manifest has only a text file editor without permissions or a service', async () => {
  const manifest = JSON.parse(await text('package.json')).openchamber;
  expect(manifest.apiVersion).toBe(1);
  expect(manifest.engines.openchamber).toBe('>=2.7.0');
  expect(manifest.contributes).toEqual({ fileEditors: [{ id: 'drawio', title: 'Draw.io', match: ['*.drawio'], entry: 'viewer/index.html', content: 'text' }] });
  for (const forbidden of ['service', 'capabilities', 'allowedOrigins']) expect(manifest[forbidden]).toBeUndefined();
});
test('local engine: network-free CSP, sandbox, no save or file reads', async () => {
  const html = await text('viewer/engine.html');
  expect(html).toContain("connect-src 'none'"); expect(html).toContain("object-src 'none'"); expect(html).toContain("frame-src 'none'");
  expect(html).not.toMatch(/https?:\/\//);
  const main = await text('src/main.ts');
  expect(main).toContain("frame.sandbox.add('allow-scripts')"); expect(main).not.toContain('allow-same-origin');
  expect(main).not.toMatch(/requestFileSave|readFile|writeFile/);
  expect(main).toContain('worker?.terminate()'); expect(main).toContain('LIMITS.workerMs');
  expect(main).toContain("event.data.type === 'drawio:rendered'");
  expect(main).toContain('LIMITS.renderInitMs'); expect(main).toContain('frame.onerror');
  const config = await text('viewer/vendor-config.js');
  expect(config).not.toMatch(/https?:\/\//);
  expect(config).toContain('window.fetch ='); expect(config).toContain('window.XMLHttpRequest =');
  expect(await text('src/engine.ts')).toContain('mxStencilRegistry.loadStencilSet =');
});
test('vendor matches checksums; stencils included, service worker removed', async () => {
  const provenance = JSON.parse(await text('viewer/vendor/provenance.json'));
  for (const [path, checksum] of Object.entries(provenance.assets)) {
    const bytes = await readFile(`${root}/viewer/vendor/${path}`);
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(checksum as string);
  }
  const noticeProvenance = JSON.parse(await text('viewer/vendor/notices/provenance.json'));
  for (const notice of noticeProvenance.notices) {
    expect(notice.notice_file).not.toMatch(/^\//);
    const bytes = await readFile(`${root}/viewer/vendor/notices/${notice.notice_file}`);
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(notice.notice_sha256);
  }
  const bundle = await text('viewer/vendor/viewer-static.min.js');
  const header = bundle.match(/^\/\*![\s\S]*?\*\//)?.[0];
  expect(header).toBeDefined();
  expect(header).toContain('draw.io modified by the OpenChamber draw.io extension');
  expect(header).toContain('service-worker initialization replaced with mxStencilRegistry.allowEval = false');
  expect(header).toContain('Editor.initMath() initialization removed');
  expect(header).toContain('LICENSE.drawio (Apache-2.0)');
  expect(bundle).toContain('mxStencilRegistry');
  expect(bundle).toContain('mxgraph.aws4');
  expect(bundle).not.toContain('serviceWorker.register');
  expect(bundle).toContain('mxStencilRegistry.allowEval = false');
  for (const file of ['main.js', 'engine.js', 'parse-worker.js']) {
    const code = await text(`viewer/${file}`);
    expect(code).not.toMatch(/^\s*(import|export)\s/m);
    expect(code.length).toBeGreaterThan(100);
  }
});
