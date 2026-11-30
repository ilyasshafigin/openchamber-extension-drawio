import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { Inflate } from 'fflate';
import { LIMITS } from './limits';
import { rasterPixels } from './raster';
import { pageBackground } from './background';
import { originalHtmlMode, sanitizeHtmlLabel } from './html-label';

export interface SafePage { id: string; stableId?: string; label: string; xml: string }
export interface SafeDocument { pages: SafePage[]; warning?: string }
function fail(message: string): never { throw new Error(message); }

export function inflateBounded(bytes: Uint8Array, remaining: number = LIMITS.decodedBytes): string {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const stream = new Inflate((chunk) => {
    size += chunk.length;
    if (size > remaining) fail('The decompressed diagram exceeds the size limit.');
    chunks.push(chunk);
  });
  // Small input chunks limit individual inflater allocations.
  for (let offset = 0; offset < bytes.length; offset += 256) {
    stream.push(bytes.subarray(offset, offset + 256), offset + 256 >= bytes.length);
  }
  const result = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.length; }
  return new TextDecoder('utf-8', { fatal: true }).decode(result);
}

function parse(xml: string): Document {
  // Reject entity declarations before parsing; transform only the DOM.
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) fail('DOCTYPE and entities are not supported.');
  let invalid = false;
  const doc = new DOMParser({ errorHandler: {
    warning: () => { invalid = true; }, error: () => { invalid = true; }, fatalError: () => { invalid = true; },
  } }).parseFromString(xml, 'application/xml');
  if (invalid || !doc.documentElement) fail('Invalid diagram XML.');
  const stack: [Node, number][] = [[doc.documentElement, 1]];
  let nodes = 0;
  while (stack.length) {
    const [node, depth] = stack.pop()!;
    if (depth > LIMITS.depth || ++nodes > LIMITS.cells * 16) fail('The diagram is too complex.');
    for (let child = node.firstChild; child; child = child.nextSibling) stack.push([child, depth + 1]);
  }
  return doc as unknown as Document;
}

export function preprocess(content: string): SafeDocument {
  if (content.length > LIMITS.inputChars) fail('The diagram exceeds the viewing limit (4,000,000 characters).');
  const document = parse(content);
  const root = document.documentElement;
  const sourcePages = root.tagName === 'mxGraphModel' ? [root] : root.tagName === 'mxfile'
    ? Array.from(root.childNodes).filter((node): node is Element => node.nodeType === 1 && (node as Element).tagName === 'diagram') : [];
  if (!sourcePages.length || sourcePages.length > LIMITS.pages) fail('Unsupported format or too many pages (limit 50).');
  let decoded = 0;
  let totalCells = 0;
  let imagePixels = 0;
  const htmlBudget = { nodes: 0 };
  let serializedChars = 0;
  let removed = false;
  const pages = sourcePages.map((source, index): SafePage => {
    let model: Element;
    if (source.tagName === 'mxGraphModel') model = source;
    else {
      const nested = Array.from(source.childNodes).filter((node): node is Element => node.nodeType === 1);
      if (nested.length === 1 && nested[0]!.tagName === 'mxGraphModel') model = nested[0]!;
      else if (nested.length) return fail('Unsupported page structure.');
      else {
        const text = (source.textContent ?? '').trim();
        let xml: string;
        if (text.startsWith('<')) xml = text;
        else {
          if (!/^[A-Za-z0-9+/]*={0,2}$/.test(text)) fail('Invalid compressed page.');
          const bytes = Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
          xml = decodeURIComponent(inflateBounded(bytes, LIMITS.decodedBytes - decoded));
        }
        model = parse(xml).documentElement;
        if (model.tagName !== 'mxGraphModel') fail('Unsupported page model.');
      }
    }
    decoded += new TextEncoder().encode(new XMLSerializer().serializeToString(model as never)).length;
    if (decoded > LIMITS.decodedBytes) fail('Total page size limit exceeded.');
    for (const wrapper of [...Array.from(model.getElementsByTagName('object')), ...Array.from(model.getElementsByTagName('UserObject'))]) {
      const children = Array.from(wrapper.childNodes).filter((child): child is Element => child.nodeType === 1);
      if (children.length !== 1 || children[0]!.tagName !== 'mxCell') fail('Unsupported object structure.');
      const cell = children[0]!;
      if (wrapper.hasAttribute('id')) cell.setAttribute('id', wrapper.getAttribute('id')!);
      if (wrapper.hasAttribute('label')) cell.setAttribute('value', wrapper.getAttribute('label')!);
      if (wrapper.attributes.length > 2) removed = true;
      wrapper.parentNode!.replaceChild(cell, wrapper);
    }
    const allowed = new Set(['mxGraphModel', 'root', 'mxCell', 'mxGeometry', 'mxPoint', 'Array', 'mxRectangle']);
    const attrs = new Set(['id', 'parent', 'source', 'target', 'vertex', 'edge', 'value', 'label', 'style', 'as', 'x', 'y', 'width', 'height', 'relative', 'dx', 'dy', 'alternateBounds', 'name']);
    const cells = new Map<string, Element>();
    const stack = [model];
    let points = 0;
    while (stack.length) {
      const element = stack.pop()!;
      if (!allowed.has(element.tagName)) fail(`Unsupported diagram element: ${element.tagName.slice(0, 80)}.`);
      // Determine the mode BEFORE style normalization, using only the last exact html=1.
      const originalStyle = element.getAttribute('style') ?? '';
      const html = element.tagName === 'mxCell' && originalHtmlMode(originalStyle);
      for (const attr of Array.from(element.attributes)) {
        if (attr.name === 'background' && element === model) {
          const background = pageBackground(attr.value);
          if (background.rejected) { element.removeAttribute(attr.name); removed = true; }
          else element.setAttribute(attr.name, background.color);
          continue;
        }
        if (!attrs.has(attr.name)) { element.removeAttribute(attr.name); removed = true; continue; }
        if (['value', 'label', 'name', 'id', 'parent', 'source', 'target'].includes(attr.name) && attr.value.length > LIMITS.labelChars) fail('Label or identifier is too long.');
        if (['x', 'y', 'width', 'height', 'dx', 'dy'].includes(attr.name) && (!Number.isFinite(Number(attr.value)) || Math.abs(Number(attr.value)) > LIMITS.coordinate)) fail('Invalid geometry.');
        if (attr.name === 'as' && !['geometry', 'sourcePoint', 'targetPoint', 'offset', 'points', 'alternateBounds'].includes(attr.value)) fail('Unsupported geometry field.');
        if (html && ['value', 'label'].includes(attr.name)) {
          const label = sanitizeHtmlLabel(attr.value, htmlBudget);
          element.setAttribute(attr.name, label.html);
          removed ||= label.removed;
        }
      }
      if (element.hasAttribute('style') || element.tagName === 'mxCell') {
        const style = originalStyle.replace(/(image=data:image\/(?:png|jpeg|gif|webp));base64,/gi, '$1,');
        const parts = style.split(';');
        if (parts.filter((part) => !part.startsWith('image=')).join(';').length > LIMITS.styleChars || parts.length > LIMITS.styleEntries) fail('Style is too complex.');
        const clean = parts.filter((part) => {
          const split = part.indexOf('=');
          const key = split < 0 ? part : part.slice(0, split);
          const value = split < 0 ? '' : part.slice(split + 1);
          // Procedural comic/sketch shapes can multiply segment counts by orders
          // of magnitude; these modes are not passed to the renderer.
          if (/^(comic|sketch)$/i.test(key.trim())) { removed = true; return false; }
          if (/^html$/i.test(key.trim())) return false;
          if (/placeholder|stylerule|datasource/i.test(key)) { removed = true; return false; }
          if (key === 'image') {
            if (/^data:image\/svg\+xml/i.test(value)) fail('Embedded SVG images are not supported in safe viewing mode.');
            const raster = /^data:image\/(png|jpeg|gif|webp),([A-Za-z0-9+/=]+)$/i.exec(value);
            if (raster) {
              if (value.length > LIMITS.rasterChars) fail('Embedded image exceeds 1,000,000 characters.');
              imagePixels += rasterPixels(raster[1]!.toLowerCase(), raster[2]!);
              if (imagePixels > LIMITS.documentRasterPixels) fail('Total image size exceeds 32 million pixels.');
              return true;
            }
            if (/^data:image\//i.test(value)) fail('Unsupported or invalid embedded image.');
            removed = true; return false;
          }
          if (/url\s*\(|https?:|file:|javascript:|data:|[/\\]|stencil\s*\(/i.test(value) || /link|image|stencil|html|fontsource/i.test(key)) { removed = true; return false; }
          return /^[\w. -]*$/.test(key) && /^[\w#., +%-]*$/.test(value);
        });
        element.setAttribute('style', [...clean, `html=${html ? 1 : 0}`].join(';'));
      }
      if (element.tagName === 'mxCell') {
        if (++totalCells > LIMITS.cells) fail('Too many cells (limit 10,000).');
        const id = element.getAttribute('id');
        if (!id || cells.has(id)) fail('Missing or duplicate cell identifier.');
        cells.set(id, element);
      }
      if (element.tagName === 'mxPoint') ++points;
      if (element.tagName === 'Array' && element.childNodes.length > LIMITS.geometryPoints) fail('Too many geometry points.');
      if (points > LIMITS.cells * LIMITS.geometryPoints) fail('Too many geometry points.');
      for (const child of Array.from(element.childNodes)) {
        if (child.nodeType === 1) stack.push(child as Element);
        else element.removeChild(child);
      }
    }
    for (const [id, cell] of cells) {
      const seen = new Set([id]);
      let parent = cell.getAttribute('parent');
      while (parent) {
        if (seen.has(parent) || seen.size > LIMITS.depth) fail('Cycle or cell hierarchy too deep.');
        seen.add(parent); parent = cells.get(parent)?.getAttribute('parent') ?? null;
      }
      for (const key of ['source', 'target']) {
        const terminal = cells.get(cell.getAttribute(key) ?? '');
        if (terminal?.getAttribute('edge') === '1') fail('Connections between edges are not supported.');
      }
    }
    const xml = new XMLSerializer().serializeToString(model as never);
    serializedChars += xml.length;
    if (xml.length > LIMITS.serializedChars || serializedChars > LIMITS.serializedChars) fail('Serialized diagram is too complex or exceeds the size limit.');
    const stableId = source.tagName === 'diagram' ? source.getAttribute('id') || undefined : undefined;
    return { id: String(index), stableId, label: (source.getAttribute('name') || `Page ${index + 1}`).slice(0, 200), xml };
  });
  return { pages, warning: removed ? 'Unsafe resources, links, unsupported markup, and expensive styling modes were disabled. Safe label styling was preserved.' : undefined };
}
