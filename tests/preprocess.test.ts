import { describe, expect, test } from 'bun:test';
import { deflateSync, strToU8 } from 'fflate';
import { preprocess, inflateBounded } from '../src/preprocess';
import { LIMITS } from '../src/limits';
import { pngHeader } from './fixtures';

const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
function model(style = '', value = 'Example') {
  return `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="2" parent="1" vertex="1" value="${escape(value)}" style="${escape(style)}"><mxGeometry x="10" y="20" width="120" height="40" as="geometry"/></mxCell></root></mxGraphModel>`;
}
const compressed = (xml: string) => Buffer.from(deflateSync(strToU8(encodeURIComponent(xml)))).toString('base64');
describe('Synthetic diagrams', () => {
  test('ordinary model and exact original data are unchanged', () => {
    const original = model();
    expect(preprocess(original).pages[0]!.xml).toContain('Example');
    expect(original).toBe(model());
  });
  test('compressed page and multiple pages', () => {
    const result = preprocess(`<mxfile><diagram id="page-a" name="First">${compressed(model())}</diagram><diagram name="Second">${model()}</diagram></mxfile>`);
    expect(result.pages.map((page) => page.label)).toEqual(['First', 'Second']);
    expect(result.pages.map((page) => page.stableId)).toEqual(['page-a', undefined]);
    expect(result.pages[0]!.xml).toContain('Example');
  });
  test('embedded raster is preserved, including drawio data URI syntax', () => {
    const image = pngHeader(10, 10);
    for (const separator of [',', ';base64,']) {
      expect(preprocess(model(`shape=image;image=data:image/png${separator}${image};`)).pages[0]!.xml).toContain(`image=data:image/png,${image}`);
    }
  });
  test('external and relative images are removed with a warning', () => {
    for (const image of ['https://example.invalid/a.png', '../a.png', 'file:///a.png', '//example.invalid/a.png']) {
      const result = preprocess(model(`shape=image;image=${image};`));
      expect(result.warning).toBeDefined(); expect(result.pages[0]!.xml).not.toContain(image);
    }
  });
  test('SVG is explicitly unsupported rather than silently removed', () => {
    expect(() => preprocess(model('image=data:image/svg+xml,PHN2Zy8+;'))).toThrow('SVG');
  });
  test('links, active HTML, embedded stencils and XML entities do not reach the renderer', () => {
    const result = preprocess(model('html=1;shape=stencil(AAAA);image=https://example.invalid/img;', '<b>Text</b><img src="https://example.invalid/i"/><script>active()</script>'));
    expect(result.pages[0]!.xml).not.toContain('example.invalid');
    expect(result.pages[0]!.xml).not.toContain('shape=stencil');
    expect(result.pages[0]!.xml).toContain('html=1');
    expect(result.pages[0]!.xml).toContain('Text');
    expect(() => preprocess('<!DOCTYPE x [<!ENTITY a "b">]><mxGraphModel/>')).toThrow('DOCTYPE');
  });
  test('invalid XML and compressed data are rejected', () => {
    for (const input of ['<mxfile><diagram></mxfile>', '<mxfile><diagram>@@@</diagram></mxfile>', '<other/>']) {
      expect(() => preprocess(input)).toThrow();
    }
  });
  test('cycles, edge-to-edge connections, invalid geometry and codec fields are rejected', () => {
    expect(() => preprocess('<mxGraphModel><root><mxCell id="0" parent="1"/><mxCell id="1" parent="0"/></root></mxGraphModel>')).toThrow('Cycle');
    expect(() => preprocess('<mxGraphModel><root><mxCell id="0" edge="1" source="0"/></root></mxGraphModel>')).toThrow('edges');
    expect(() => preprocess(model().replace('x="10"', 'x="NaN"'))).toThrow('geometry');
    expect(() => preprocess(model().replace('as="geometry"', 'as="__proto__"'))).toThrow('field');
  });
  test('comic and sketch are excluded even for procedural shapes with large geometry', () => {
    const exact = '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="2" parent="1" vertex="1" style="shape=mxgraph.floorplan.stairs;comic=1"><mxGeometry width="250025" height="1000000" as="geometry"/></mxCell></root></mxGraphModel>';
    for (const key of ['comic', 'sketch', 'COMIC', 'Sketch']) {
      const result = preprocess(exact.replace('comic=1', `${key}=1`));
      expect(result.pages[0]!.xml).toContain('shape=mxgraph.floorplan.stairs');
      expect(result.pages[0]!.xml).not.toMatch(/comic|sketch/i);
      expect(result.warning).toBeDefined();
    }
  });
  test('object labels are converted to a safe mxCell', () => {
    const result = preprocess('<mxGraphModel><root><object id="0" label="Example" link="https://example.invalid"><mxCell vertex="1"/></object></root></mxGraphModel>');
    expect(result.pages[0]!.xml).toContain('value="Example"');
    expect(result.pages[0]!.xml).not.toContain('example.invalid');
  });
});
describe('Resource limits', () => {
  test('input limit is below the host limit and checked before parsing', () => {
    expect(LIMITS.inputChars).toBeLessThan(20_000_000);
    expect(() => preprocess(' '.repeat(LIMITS.inputChars + 1))).toThrow('4,000,000');
  });
  test('bounded decompression rejects a bomb', () => {
    const bytes = deflateSync(strToU8('A'.repeat(100_000)));
    expect(() => inflateBounded(bytes, 1000)).toThrow('decompressed');
    expect(inflateBounded(deflateSync(strToU8('A'.repeat(1000))), 1000)).toHaveLength(1000);
  });
  test('total limit counts both ordinary and compressed pages', () => {
    const page = `<mxGraphModel metadata="${'A'.repeat(3_000_000)}"><root/></mxGraphModel>`;
    const packed = compressed(page);
    expect(() => preprocess(`<mxfile><diagram>${page}</diagram><diagram>${packed}</diagram><diagram>${packed}</diagram></mxfile>`)).toThrow('size');
  });
  test('pages, depth, cells, style and labels are limited', () => {
    expect(() => preprocess(`<mxfile>${'<diagram><mxGraphModel/></diagram>'.repeat(LIMITS.pages + 1)}</mxfile>`)).toThrow('pages');
    expect(() => preprocess(`<mxGraphModel>${'<root>'.repeat(LIMITS.depth)}${'</root>'.repeat(LIMITS.depth)}</mxGraphModel>`)).toThrow('complex');
    expect(() => preprocess(`<mxGraphModel><root>${Array.from({ length: LIMITS.cells + 1 }, (_, i) => `<mxCell id="${i}"/>`).join('')}</root></mxGraphModel>`)).toThrow('cells');
    expect(() => preprocess(model('x'.repeat(LIMITS.styleChars + 1)))).toThrow('Style');
    expect(() => preprocess(model('', 'A'.repeat(LIMITS.labelChars + 1)))).toThrow('Label');
  });
});
