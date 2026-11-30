import { expect, test } from 'bun:test';
import { rasterPixels } from '../src/raster';
import { preprocess } from '../src/preprocess';

import { pngHeader } from './fixtures';
test('PNG/JPEG/WebP headers are checked without decoding the image', () => {
  expect(rasterPixels('png', pngHeader(100, 200))).toBe(20_000);
  const jpeg = Buffer.from([255, 216, 255, 192, 0, 8, 8, 0, 10, 0, 20, 1]);
  expect(rasterPixels('jpeg', jpeg.toString('base64'))).toBe(200);
  const webp = Buffer.alloc(30); webp.write('RIFF'); webp.write('WEBP', 8); webp.write('VP8X', 12); webp[24] = 19; webp[27] = 9;
  expect(rasterPixels('webp', webp.toString('base64'))).toBe(200);
  webp[20] = 2;
  expect(() => rasterPixels('webp', webp.toString('base64'))).toThrow('Animated');
  const gif = Buffer.alloc(13); gif.write('GIF89a'); gif.writeUInt16LE(10, 6); gif.writeUInt16LE(20, 8);
  expect(() => rasterPixels('gif', gif.toString('base64'))).toThrow('GIF images are not supported');
});
test('unknown, invalid, zero and oversized headers are rejected', () => {
  expect(() => rasterPixels('png', Buffer.from('not a raster').toString('base64'))).toThrow('header');
  expect(() => rasterPixels('png', pngHeader(0, 1))).toThrow('header');
  expect(() => rasterPixels('png', pngHeader(8193, 1))).toThrow('too large');
  expect(() => rasterPixels('png', pngHeader(4096, 4096))).toThrow('too large');
});
test('total budget counts every reference, not just unique data', () => {
  const cell = (id: number) => `<mxCell id="${id}" style="shape=image;image=data:image/png,${pngHeader(4000, 4000)};"/>`;
  expect(preprocess(`<mxGraphModel><root>${cell(1)}${cell(2)}</root></mxGraphModel>`).pages).toHaveLength(1);
  expect(() => preprocess(`<mxGraphModel><root>${cell(1)}${cell(2)}${cell(3)}</root></mxGraphModel>`)).toThrow('32 million');
});
