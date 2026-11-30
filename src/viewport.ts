export interface Point { x: number; y: number }
export interface Bounds extends Point { width: number; height: number }
export interface ViewTransform { scale: number; translate: Point }
export interface Viewport { width: number; height: number }

function finite(...numbers: number[]) { return numbers.every(Number.isFinite); }
export function modelBounds(bounds: Bounds, view: ViewTransform): Bounds | undefined {
  if (!finite(bounds.x, bounds.y, bounds.width, bounds.height, view.scale, view.translate.x, view.translate.y) || view.scale <= 0 || bounds.width < 0 || bounds.height < 0) return;
  const model = { x: bounds.x / view.scale - view.translate.x, y: bounds.y / view.scale - view.translate.y,
    width: bounds.width / view.scale, height: bounds.height / view.scale };
  return finite(model.x, model.y, model.width, model.height) ? model : undefined;
}
export function centeredTransform(bounds: Bounds, view: ViewTransform, viewport: Viewport, scale: number): ViewTransform | undefined {
  const model = modelBounds(bounds, view);
  if (!model || !finite(viewport.width, viewport.height, scale) || viewport.width <= 0 || viewport.height <= 0 || scale <= 0) return;
  const translate = { x: (viewport.width / scale - model.width) / 2 - model.x,
    y: (viewport.height / scale - model.height) / 2 - model.y };
  return finite(translate.x, translate.y) ? { scale, translate } : undefined;
}
export function fitTransform(bounds: Bounds, view: ViewTransform, viewport: Viewport, padding = 24): ViewTransform | undefined {
  const model = modelBounds(bounds, view);
  if (!model) return;
  const scale = model.width === 0 && model.height === 0 ? 1 : Math.min(8,
    Math.max(1, viewport.width - 2 * padding) / Math.max(1, model.width),
    Math.max(1, viewport.height - 2 * padding) / Math.max(1, model.height));
  return centeredTransform(bounds, view, viewport, scale);
}

export interface WheelInput { deltaX: number; deltaY: number; deltaMode: number; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }
export function wheelTransform(input: WheelInput, view: ViewTransform, viewport: Viewport, pointer: Point): ViewTransform | undefined {
  if (!finite(input.deltaX, input.deltaY, input.deltaMode, view.scale, view.translate.x, view.translate.y, viewport.width, viewport.height) || view.scale <= 0 || viewport.width <= 0 || viewport.height <= 0) return;
  const unit = input.deltaMode === 1 ? 16 : 1;
  let dx = input.deltaX * (input.deltaMode === 2 ? viewport.width : unit);
  let dy = input.deltaY * (input.deltaMode === 2 ? viewport.height : unit);
  if (!finite(dx, dy) || (dx === 0 && dy === 0)) return;
  if (input.ctrlKey || input.metaKey) {
    if (!finite(pointer.x, pointer.y)) return;
    const scale = Math.min(8, view.scale * Math.exp(Math.max(-4, Math.min(4, -(dy || dx) * 0.002))));
    if (!Number.isFinite(scale) || scale <= 0) return;
    const translate = { x: pointer.x / scale - (pointer.x / view.scale - view.translate.x),
      y: pointer.y / scale - (pointer.y / view.scale - view.translate.y) };
    return finite(translate.x, translate.y) ? { scale, translate } : undefined;
  }
  if (input.shiftKey && dx === 0) { dx = dy; dy = 0; }
  const translate = { x: view.translate.x - dx / view.scale, y: view.translate.y - dy / view.scale };
  return finite(translate.x, translate.y) ? { scale: view.scale, translate } : undefined;
}
