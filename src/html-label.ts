import { DOMParser } from '@xmldom/xmldom';
import { LIMITS } from './limits';

export interface HtmlBudget { nodes: number }
const tags = new Set('b strong i em u s strike span font div p br ul ol li sub sup hr'.split(' '));
const voidTags = new Set(['br', 'hr']);
const dropped = new Set('script style iframe object embed img picture source link meta base template svg math noscript textarea title xmp plaintext form input button select option optgroup datalist output fieldset legend label keygen audio video track canvas applet frame frameset portal area map image animate set foreignobject'.split(' '));
const inheritedColors = new Set(['inherit', 'initial', 'unset', 'revert', 'currentcolor']);
const families = new Map([
  ['arial', 'Arial'], ['helvetica', 'Helvetica'], ['timesnewroman', 'Times New Roman'], ['couriernew', 'Courier New'],
  ['verdana', 'Verdana'], ['georgia', 'Georgia'], ['tahoma', 'Tahoma'], ['inter', 'Inter'], ['roboto', 'Roboto'],
  ['sans-serif', 'sans-serif'], ['serif', 'serif'], ['monospace', 'monospace'], ['system-ui', 'system-ui'],
]);
function complex(): never { throw new Error('HTML label is too complex or exceeds the size limit.'); }
function text(value: string): string { return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;'); }
function attribute(value: string): string { return text(value).replaceAll('"', '&quot;').replaceAll("'", '&#39;'); }
function color(value: string): string | undefined {
  // Unlike the page background, transparent is preserved here rather than becoming white.
  if (/^#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i.test(value) ||
    (/^[a-z]{1,32}$/i.test(value) && !inheritedColors.has(value.toLowerCase()) && value.toLowerCase() !== 'none')) return value;
}
function pixels(value: string, minimum: number, maximum: number): string | undefined {
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)px$/.test(value)) return;
  const number = Number(value.slice(0, -2));
  if (number >= minimum && number <= maximum) return `${number}px`;
}
function family(value: string): string | undefined {
  if (value.length > 128) return;
  const list = value.split(',').map((item) => {
    let name = item.trim();
    if ((name.startsWith('"') && name.endsWith('"')) || (name.startsWith("'") && name.endsWith("'"))) name = name.slice(1, -1);
    return families.get(name.toLowerCase().replaceAll(' ', ''));
  });
  if (list.length > 8 || list.some((item) => !item)) return;
  return list.map((item) => item!.includes(' ') ? `'${item}'` : item).join(', ');
}
function cssValue(property: string, value: string): string | undefined {
  if (property === 'color' || property === 'background-color') return color(value);
  if (property === 'font-family') return family(value);
  if (property === 'font-size') return pixels(value, 1, 128);
  if (property === 'font-weight' && /^(normal|bold|[1-9]00)$/.test(value)) return value;
  if (property === 'font-style' && /^(normal|italic|oblique)$/.test(value)) return value;
  if (property === 'text-decoration' && /^(none|(?:underline|line-through|overline)(?: (?:underline|line-through|overline)){0,2})$/.test(value)) return value;
  if (property === 'text-align' && /^(left|right|center|justify|start|end)$/.test(value)) return value;
  if (property === 'white-space' && /^(normal|nowrap|pre|pre-wrap|pre-line|break-spaces)$/.test(value)) return value;
  if (/^(margin|padding)(-(top|right|bottom|left))?$/.test(property)) {
    const values = value.split(/ +/);
    if (values.length > (property.includes('-') ? 1 : 4)) return;
    const checked = values.map((item) => item === '0' ? '0px' : pixels(item, 0, LIMITS.htmlSpacingPx));
    if (checked.every((item) => item !== undefined)) return checked.join(' ');
  }
}

export function originalHtmlMode(style: string): boolean {
  let enabled = false;
  for (const part of style.split(';')) {
    const split = part.indexOf('=');
    if (split >= 0 && part.slice(0, split) === 'html') enabled = part.slice(split + 1) === '1';
  }
  return enabled;
}

export function sanitizeHtmlLabel(input: string, budget: HtmlBudget): { html: string; removed: boolean } {
  if (input.length > LIMITS.labelChars) complex();
  if (/<!DOCTYPE|<!ENTITY/i.test(input)) throw new Error('DOCTYPE and entities in HTML labels are not supported.');
  let parsed;
  try {
    parsed = new DOMParser({ errorHandler: { warning() {}, error() {}, fatalError() {} } }).parseFromString(`<html>${input}</html>`, 'text/html');
  } catch { throw new Error('Could not parse HTML label.'); }
  const wrapper = parsed.documentElement;
  // Count ALL nodes first, including comments and removed subtrees.
  const pending = Array.from(parsed.childNodes).map((node) => ({ node, depth: node === wrapper ? 0 : 1 }));
  let nodes = 0;
  while (pending.length) {
    const { node, depth } = pending.pop()!;
    if (node !== wrapper && (++nodes > LIMITS.htmlLabelNodes || ++budget.nodes > LIMITS.htmlDocumentNodes || depth > LIMITS.htmlLabelDepth)) complex();
    for (let child = node.firstChild; child; child = child.nextSibling) pending.push({ node: child, depth: depth + 1 });
  }
  let removed = false;
  const output: string[] = [];
  let length = 0;
  const emit = (value: string) => { length += value.length; if (length > LIMITS.htmlLabelOutputChars) complex(); output.push(value); };
  type Item = { node: typeof wrapper; close?: string };
  const stack = Array.from(parsed.childNodes).reverse().map((node) => ({ node })) as Item[];
  while (stack.length) {
    const item = stack.pop()!;
    if (item.close) { emit(item.close); continue; }
    const node = item.node;
    if (node.nodeType === 3 || node.nodeType === 4) { emit(text(node.nodeValue ?? '')); continue; }
    if (node.nodeType !== 1) continue;
    const tag = node.nodeName.toLowerCase();
    if (dropped.has(tag) || tag.includes(':') || (node.namespaceURI && node.namespaceURI !== 'http://www.w3.org/1999/xhtml')) { removed = true; continue; }
    const supported = tags.has(tag);
    if (!supported && node !== wrapper) removed = true;
    if (supported) {
      const styles = new Map<string, string>();
      if (tag === 'font') {
        for (const attr of Array.from(node.attributes)) {
          const name = attr.name.toLowerCase();
          const property = name === 'face' ? 'font-family' : name === 'color' ? 'color' : name === 'size' ? 'font-size' : undefined;
          if (!property) continue;
          const raw = attr.value;
          const value = name === 'size' && /^[1-7]$/.test(raw) ? `${[10, 13, 16, 18, 24, 32, 48][Number(raw) - 1]}px` : name === 'size' ? undefined : cssValue(property, raw);
          if (value !== undefined) styles.set(property, value); else removed = true;
        }
      }
      for (const attr of Array.from(node.attributes)) {
        const name = attr.name.toLowerCase();
        if (tag === 'font' && ['face', 'color', 'size'].includes(name)) continue;
        if (name !== 'style') { removed = true; continue; }
        if (/[\u0000-\u001f\u007f\\]|\/\*|\*\/|!important/i.test(attr.value)) { removed = true; continue; }
        for (const entry of attr.value.split(';')) {
          if (!entry.trim()) continue;
          const split = entry.indexOf(':');
          const property = entry.slice(0, split).trim().toLowerCase();
          const value = split < 0 ? undefined : cssValue(property, entry.slice(split + 1).trim());
          if (value !== undefined) styles.set(property, value); else removed = true;
        }
      }
      const css = [...styles].map(([property, value]) => `${property}:${value}`).join(';');
      emit(`<${tag}${css ? ` style="${attribute(css)}"` : ''}>`);
      if (!voidTags.has(tag)) stack.push({ node, close: `</${tag}>` });
    }
    for (let child = node.lastChild; child; child = child.previousSibling) stack.push({ node: child as typeof wrapper });
  }
  return { html: output.join(''), removed };
}
