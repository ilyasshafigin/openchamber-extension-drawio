import { expect, test } from 'bun:test';
import { DOMParser } from '@xmldom/xmldom';
import { deflateSync, strToU8 } from 'fflate';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { sanitizeHtmlLabel } from '../src/html-label';
import { preprocess } from '../src/preprocess';
import { LIMITS } from '../src/limits';

const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
const cell = (value: string, style = 'html=1', id = '0') => `<mxCell id="${id}" value="${escape(value)}"${style ? ` style="${escape(style)}"` : ''}/>`;
const model = (cells: string) => `<mxGraphModel><root>${cells}</root></mxGraphModel>`;
function roundtrip(value: string, style = 'html=1') {
  const result = preprocess(model(cell(value, style)));
  const xml = new DOMParser({ errorHandler: { warning() { throw new Error('Invalid XML'); }, error() { throw new Error('Invalid XML'); }, fatalError() { throw new Error('Invalid XML'); } } }).parseFromString(result.pages[0]!.xml, 'application/xml');
  const actual = xml.getElementsByTagName('mxCell')[0]!;
  return { ...result, value: actual.getAttribute('value')!, style: actual.getAttribute('style')! };
}
function grammar(value: string) {
  const parsed = new DOMParser().parseFromString(`<html>${value}</html>`, 'text/html');
  const allowed = new Set('html b strong i em u s strike span font div p br ul ol li sub sup hr'.split(' '));
  for (const element of Array.from(parsed.getElementsByTagName('*'))) {
    expect(allowed.has(element.tagName)).toBe(true);
    for (const attr of Array.from(element.attributes)) {
      expect(attr.name).toBe('style');
      expect(attr.value).not.toMatch(/url\s*\(|var\s*\(|expression|[\\]|\/\*|!important/i);
    }
  }
  return parsed.documentElement.textContent;
}

test('safe inline tags, spaces, NBSP and empty blocks are preserved without warning', () => {
  const input = '<b>First</b> <i>line</i>&nbsp;<br><div></div><p></p><div>Second<br>line</div>';
  const result = roundtrip(input);
  expect(result.style.endsWith('html=1')).toBe(true);
  expect(result.warning).toBeUndefined();
  expect(result.value).toContain('</b> <i>'); expect(result.value).toContain('\u00a0');
  expect(result.value).toContain('<div></div><p></p>'); expect(result.value).toContain('<br>');
  expect(grammar(result.value)).toContain('First line\u00a0');
});
test('font/span, local families, lists and UML indentation normalize to safe CSS', () => {
  const result = roundtrip('<font face="Arial" color="#abc" size="3"><span style="font-weight:bold;font-style:italic;text-decoration:underline;color:transparent;background-color:#1234;font-family:Helvetica, serif;font-size:18px;white-space:pre-wrap">Text</span></font><div style="margin:0px;margin-top:4px;text-align:center"><ul><li>A<ol><li>B</li></ol></li></ul></div>');
  expect(result.warning).toBeUndefined();
  const text = grammar(result.value); expect(text).toBe('TextAB');
  for (const declaration of ['font-family:Arial', 'font-size:16px', 'color:transparent', 'background-color:#1234', 'margin:0px;margin-top:4px;text-align:center']) expect(result.value).toContain(declaration);
  expect(result.value).not.toContain(' face=');
  const uppercase = roundtrip('<FONT FACE="Arial" COLOR="red"><SPAN STYLE="font-weight:bold">A</SPAN></FONT>');
  expect(uppercase.warning).toBeUndefined(); grammar(uppercase.value);
});
test('plain html=0 and absence of explicit html=1 do not interpret source text', () => {
  for (const style of ['', 'html=0', 'whiteSpace=wrap', 'namedStyle', 'HTML=1', ' html=1', 'html =1', 'html= 1', 'html=none', 'html=1;html=0']) {
    for (const value of ['<b>Literal</b>', 'A<B', '&lt;img&gt;']) {
      const result = roundtrip(value, style);
      expect(result.value).toBe(value); expect(result.style.endsWith('html=0')).toBe(true);
    }
  }
  expect(roundtrip('<b>A</b>', 'html=0;html=1').style.endsWith('html=1')).toBe(true);
  expect(roundtrip('<b>A</b>', 'html=1;HTML=0').style.endsWith('html=1')).toBe(true);
  const xml = new DOMParser().parseFromString(preprocess(model('<mxCell id="0"/>')).pages[0]!.xml, 'application/xml');
  expect(xml.getElementsByTagName('mxCell')[0]!.getAttribute('style')).toBe(';html=0');
});
test('anchors and unknown containers are unwrapped; resource and active subtrees disappear entirely', () => {
  const result = roundtrip('<a href="https://example.invalid" onclick="x()"><b>Link</b></a><section>Text</section><IMG SRC="https://example.invalid" srcset="a 1x"><svg><text>SVG</text></svg><math><mi>MATH</mi></math><template><b>TEMPLATE</b></template><x:span xmlns:x="urn:x">NS</x:span><script>ACTIVE</script><style>STYLE</style><textarea>TEXTAREA</textarea>');
  expect(grammar(result.value)).toBe('LinkText'); expect(result.warning).toBeDefined();
  expect(result.value).not.toMatch(/href|src|onclick|xmlns|example|ACTIVE|SVG|MATH|TEMPLATE|TEXTAREA/);
});
test('comments, CDATA, broken nesting and wrapper escape do not copy raw HTML', () => {
  for (const input of ['<!-- comment --><b>A<i>B</b>C', '<![CDATA[<img src="x">]]><b>A</b>', '</html><img src="x"><b>After</b>', '<span xmlns="urn:untrusted"><b>namespace</b></span>safe']) {
    const result = roundtrip(input); grammar(result.value);
    expect(result.value).not.toMatch(/<img|<!--|<!\[CDATA\[|xmlns/);
  }
});
test('entities are decoded exactly once and encoded markup remains text', () => {
  const result = roundtrip('&lt;img src="https://example.invalid"&gt; &amp;lt;b&amp;gt;');
  expect(grammar(result.value)).toBe('<img src="https://example.invalid"> &lt;b&gt;');
  expect(result.value).not.toContain('<img');
  expect(roundtrip('A&nbsp;B').value).toBe('A\u00a0B');
});
test('CSS resources, escapes, functions, huge fonts and dynamic attributes do not leave the worker', () => {
  for (const style of ['background-image:url(https://example.invalid)', 'color:u/**/rl(x)', 'color:\\75rl(x)', 'color:&#117;rl(x)', 'color:var(--x)', 'font-size:999999px', 'font-size:2em', 'color:expression(x)', 'position:fixed', 'font-family:url(x)', 'padding:999px', 'font-size:12px!important']) {
    const result = roundtrip(`<span id="x" class="external" data-x="a" onmouseover="x()" style="${style}">Text</span>`);
    expect(grammar(result.value)).toBe('Text'); expect(result.value).toBe('<span>Text</span>'); expect(result.warning).toBeDefined();
  }
});
test('placeholder styles, rules and object metadata do not restore content later', () => {
  const result = roundtrip('<b>%label%</b>', 'html=1;stylePlaceholders=1;placeholder=1;placeholders=1;styleRules=1;dataSources=1');
  expect(result.style).not.toMatch(/placeholder|stylerule|datasource/i); expect(result.warning).toBeDefined();
  const object = preprocess('<mxGraphModel styleRules="rules"><root><object id="0" label="&lt;b&gt;Text&lt;/b&gt;" placeholders="1" html="new"><mxCell style="html=1"/></object></root></mxGraphModel>');
  expect(object.pages[0]!.xml).not.toMatch(/placeholders|styleRules|new/);
  const xml = new DOMParser().parseFromString(object.pages[0]!.xml, 'application/xml');
  expect(grammar(xml.getElementsByTagName('mxCell')[0]!.getAttribute('value')!)).toBe('Text');
});
test('HTML nodes, depth and output are limited, including removed subtrees and comments', () => {
  expect(() => sanitizeHtmlLabel('<span></span>'.repeat(LIMITS.htmlLabelNodes + 1), { nodes: 0 })).toThrow('complex');
  expect(() => sanitizeHtmlLabel('<template>' + '<i></i>'.repeat(LIMITS.htmlLabelNodes) + '</template>', { nodes: 0 })).toThrow('complex');
  expect(() => sanitizeHtmlLabel('<!--x-->'.repeat(LIMITS.htmlLabelNodes + 1), { nodes: 0 })).toThrow('complex');
  expect(() => sanitizeHtmlLabel('<b>'.repeat(LIMITS.htmlLabelDepth + 1) + 'x' + '</b>'.repeat(LIMITS.htmlLabelDepth + 1), { nodes: 0 })).toThrow('complex');
  expect(() => sanitizeHtmlLabel('&'.repeat(LIMITS.labelChars), { nodes: 0 })).toThrow('size');
  const budget = { nodes: LIMITS.htmlDocumentNodes - 1 };
  sanitizeHtmlLabel('A', budget); expect(() => sanitizeHtmlLabel('B', budget)).toThrow('complex');
});
test('shared HTML budget applies across cells and pages', () => {
  const label = '<b>A</b>'.repeat(100);
  const cells = Array.from({ length: 101 }, (_, index) => cell(label, 'html=1', String(index))).join('');
  expect(() => preprocess(model(cells))).toThrow('complex');
  const page = model(Array.from({ length: 51 }, (_, index) => cell(label, 'html=1', String(index))).join(''));
  expect(() => preprocess(`<mxfile><diagram>${page}</diagram><diagram>${page}</diagram></mxfile>`)).toThrow('complex');
});
test('final serialization is limited after XML escaping expansion', () => {
  const label = '>'.repeat(12_000);
  const content = model(Array.from({ length: 85 }, (_, index) => cell(label, 'html=1', String(index))).join(''));
  // Compressed synthetic input passes the input limit but not the output limit.
  const packed = Buffer.from(deflateSync(strToU8(encodeURIComponent(content)))).toString('base64');
  expect(() => preprocess(`<mxfile><diagram>${packed}</diagram></mxfile>`)).toThrow('Serialized');
  const page = model(Array.from({ length: 43 }, (_, index) => cell(label, 'html=1', String(index))).join(''));
  const compressedPage = Buffer.from(deflateSync(strToU8(encodeURIComponent(page)))).toString('base64');
  expect(() => preprocess(`<mxfile><diagram>${compressedPage}</diagram><diagram>${compressedPage}</diagram></mxfile>`)).toThrow('Serialized');
});

test('exact vendor getLabelValue receives string HTML and selects HTML/escaped plain branches', async () => {
  const bundle = await readFile(`${import.meta.dir}/../viewer/vendor/viewer-static.min.js`, 'utf8');
  const marker = 'this.cellRenderer.getLabelValue=function(R){';
  const start = bundle.indexOf(marker);
  const end = bundle.indexOf(';if("undefined"!==typeof mxVertexHandler)', start);
  expect(start).toBeGreaterThan(0); expect(end - start).toBeLessThan(2000);
  const fragment = bundle.slice(start + 'this.cellRenderer.getLabelValue='.length, end);
  const sanitized: string[] = [];
  const renderer = runInNewContext(`(${fragment})`, {
    mxCellRenderer: { prototype: { getLabelValue: (state: any) => state.view.graph.getLabel(state.cell) } },
    mxUtils: { getValue: (style: any, key: string, fallback: string) => style[key] ?? fallback, htmlEntities: escape },
    Graph: { scopeStyleElements: () => false, addLightDarkColors: () => false }, M: { innerHTML: '' },
    Q: (value: string) => { sanitized.push(value); return value; },
  });
  const graph = { getLabel: (value: string) => value, isHtmlLabel: () => true, getAdaptiveColors: () => 'none' };
  const safe = roundtrip('<b>HTML</b><br>Text').value;
  expect(renderer({ cell: safe, style: { html: '1' }, view: { graph } })).toBe(safe);
  expect(sanitized).toEqual([safe]);
  const plain = '<b>Literal</b>';
  expect(renderer({ cell: plain, style: { html: '0', whiteSpace: 'wrap' }, view: { graph } })).toBe(escape(plain));
  expect(sanitized).toHaveLength(1);
});
