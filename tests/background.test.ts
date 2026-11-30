import { expect, test } from 'bun:test';
import { pageBackground, paperBackground } from '../src/background';
import { preprocess } from '../src/preprocess';

test('safe explicit colors are preserved; transparent or absent background becomes white', () => {
  for (const color of ['#fff', '#000000', '#1234', '#11223344', 'navy', 'White']) expect(pageBackground(color)).toEqual({ color, rejected: false });
  for (const color of [null, undefined, '', 'none', 'transparent', 'TRANSPARENT']) expect(pageBackground(color)).toEqual({ color: '#ffffff', rejected: false });
});
test('background excludes CSS functions, URLs, control characters and inherited values', () => {
  for (const color of ['url(https://example.invalid/a)', 'expression(alert(1))', 'rgb(0,0,0)', '#12345', 'black\n', 'inherit', 'initial', 'unset', 'revert', 'revert-layer', 'currentColor']) expect(pageBackground(color)).toEqual({ color: '#ffffff', rejected: true });
});
test('alpha background is composited on white exactly once without changing the XML color', () => {
  expect(paperBackground('#0000')).toBe('#ffffff');
  expect(paperBackground('#0008')).toBe('#777777');
  expect(paperBackground('#00000080')).toBe('#7f7f7f');
  expect(paperBackground('#112233ff')).toBe('#112233');
  expect(pageBackground('#0008').color).toBe('#0008');
});
test('preprocess preserves only the model background and does not change shape or label colors', () => {
  const style = 'fillColor=#123456;strokeColor=#abcdef;fontColor=#010203;';
  for (const color of ['#fff', '#000000', '#1234', '#11223344', 'navy', 'none', 'transparent']) {
    const result = preprocess(`<mxGraphModel background="${color}"><root><mxCell id="0" background="red" style="${style}"/></root></mxGraphModel>`);
    expect(result.pages[0]!.xml).toContain(`background="${pageBackground(color).color}"`);
    expect(result.pages[0]!.xml).not.toContain('background="red"');
    expect(result.pages[0]!.xml).toContain(style);
  }
  const result = preprocess('<mxGraphModel background="url(https://example.invalid/a)" backgroundImage="https://example.invalid/a"><root/></mxGraphModel>');
  expect(result.pages[0]!.xml).not.toContain('background='); expect(result.pages[0]!.xml).not.toContain('example.invalid');
  expect(result.warning).toBeDefined();
});
test('each page retains its own safe background', () => {
  const result = preprocess('<mxfile><diagram><mxGraphModel background="#fff"><root/></mxGraphModel></diagram><diagram><mxGraphModel background="#000"><root/></mxGraphModel></diagram></mxfile>');
  expect(result.pages[0]!.xml).toContain('background="#fff"'); expect(result.pages[1]!.xml).toContain('background="#000"');
});
