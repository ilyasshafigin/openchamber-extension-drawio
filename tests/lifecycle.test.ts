import { expect, test } from 'bun:test';
import { bindReadOnly, type LifecycleHost } from '../src/lifecycle';

test('host lifecycle: exact handoff, stable version, save forbidden, no writes or reads', () => {
  let opened!: Parameters<LifecycleHost['onFileOpen']>[0];
  let snapshot!: Parameters<LifecycleHost['onFileSnapshot']>[0];
  const changes: unknown[] = [];
  const texts: (string | undefined)[] = [];
  let unsupported = 0;
  bindReadOnly({
    onFileOpen: (listener) => { opened = listener; },
    onFileSnapshot: (listener) => { snapshot = listener; },
    reportFileChange: (state) => changes.push(state),
    reportFileUnsupported: () => { unsupported++; },
  }, (text) => texts.push(text));
  expect(() => snapshot('handoff')).toThrow('not been received');
  const original = '\uFEFF  <mxGraphModel/>\r\n';
  opened({ encoding: 'text', content: original });
  expect(snapshot('handoff').content).toBe(original);
  expect(snapshot('handoff')).toEqual(snapshot('handoff'));
  const before = snapshot('handoff').version;
  expect(() => snapshot('save')).toThrow('read-only');
  opened({ encoding: 'text', content: 'another document' });
  expect(snapshot('handoff').version).not.toBe(before);
  expect(texts).toEqual([original, 'another document']);
  opened({ encoding: 'binary' });
  expect(unsupported).toBe(1);
  expect(() => snapshot('handoff')).toThrow();
  expect(changes).toEqual(Array(3).fill({ dirty: false, edited: false }));
});
