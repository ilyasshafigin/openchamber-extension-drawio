import { expect, test } from 'bun:test';
import { centeredTransform, fitTransform, modelBounds, wheelTransform } from '../src/viewport';

const view = { scale: 2, translate: { x: 70, y: -20 } };
const viewport = { width: 800, height: 600 };
const wheel = { deltaX: 0, deltaY: 0, deltaMode: 0, shiftKey: false, ctrlKey: false, metaKey: false };
test('fit accounts for negative coordinates, initial scale and translation of all bounds', () => {
  const bounds = { x: -60, y: 40, width: 2000, height: 1000 };
  const model = modelBounds(bounds, view)!;
  expect(model).toEqual({ x: -100, y: 40, width: 1000, height: 500 });
  const fitted = fitTransform(bounds, view, viewport)!;
  expect(fitted.scale).toBeCloseTo(0.752);
  const left = (model.x + fitted.translate.x) * fitted.scale;
  const top = (model.y + fitted.translate.y) * fitted.scale;
  expect(left).toBeCloseTo(24); expect(top).toBeCloseTo(112);
  expect(left + model.width * fitted.scale).toBeCloseTo(viewport.width - 24);
  expect(top + model.height * fitted.scale).toBeCloseTo(viewport.height - 112);
  expect(centeredTransform(bounds, view, viewport, 1)!.scale).toBe(1);
});
test('large graph is not clipped by minimum zoom; hidden viewport does not change the graph', () => {
  const bounds = { x: 0, y: 0, width: 1_000_000, height: 1_000_000 };
  const fitted = fitTransform(bounds, { scale: 1, translate: { x: 0, y: 0 } }, viewport)!;
  expect(fitted.scale).toBeLessThan(0.001);
  expect(fitted.scale * bounds.height).toBeCloseTo(552);
  expect(fitTransform(bounds, view, { width: 0, height: 0 })).toBeUndefined();
  expect(fitTransform({ x: 0, y: 0, width: 0, height: 0 }, view, viewport)!.scale).toBe(1);
  expect(fitTransform(bounds, { ...view, scale: 0 }, viewport)).toBeUndefined();
});
test('wheel pans both axes and normalizes lines/pages and Shift', () => {
  expect(wheelTransform({ ...wheel, deltaX: 20, deltaY: 40 }, view, viewport, { x: 0, y: 0 })).toEqual({ scale: 2, translate: { x: 60, y: -40 } });
  expect(wheelTransform({ ...wheel, deltaY: 2, deltaMode: 1, shiftKey: true }, view, viewport, { x: 0, y: 0 })!.translate).toEqual({ x: 54, y: -20 });
  expect(wheelTransform({ ...wheel, deltaX: 1, deltaY: 1, deltaMode: 2 }, view, viewport, { x: 0, y: 0 })!.translate).toEqual({ x: -330, y: -320 });
  expect(wheelTransform({ ...wheel, deltaX: 4, deltaY: 2, shiftKey: true }, view, viewport, { x: 0, y: 0 })!.translate).toEqual({ x: 68, y: -21 });
  expect(wheelTransform({ ...wheel, deltaY: NaN }, view, viewport, { x: 0, y: 0 })).toBeUndefined();
  expect(wheelTransform(wheel, view, viewport, { x: 0, y: 0 })).toBeUndefined();
});
test('Ctrl/Meta zoom preserves the model point under the pointer', () => {
  const pointer = { x: 270, y: 140 };
  for (const modifier of ['ctrlKey', 'metaKey'] as const) {
    const next = wheelTransform({ ...wheel, deltaY: -100, [modifier]: true }, view, viewport, pointer)!;
    expect(next.scale).toBeGreaterThan(view.scale);
    expect(pointer.x / next.scale - next.translate.x).toBeCloseTo(pointer.x / view.scale - view.translate.x);
    expect(pointer.y / next.scale - next.translate.y).toBeCloseTo(pointer.y / view.scale - view.translate.y);
  }
});
