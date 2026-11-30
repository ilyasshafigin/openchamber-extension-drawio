import { LIMITS } from './limits';

// Metadata only; no pixel decoding or file reads occur here.
export function rasterPixels(type: string, base64: string): number {
  let bytes: Uint8Array;
  try { bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)); }
  catch { throw new Error('Invalid embedded raster image.'); }
  const view = new DataView(bytes.buffer);
  const ascii = (offset: number, length: number) => String.fromCharCode(...bytes.subarray(offset, offset + length));
  const bad = (): never => { throw new Error('Unsupported or invalid raster image header.'); };
  const animated = (): never => { throw new Error('Animated embedded images are not supported.'); };
  let width = 0;
  let height = 0;
  if (type === 'png') {
    if (bytes.length < 24 || ascii(1, 3) !== 'PNG' || bytes[0] !== 137 || ascii(12, 4) !== 'IHDR' || view.getUint32(8) !== 13) return bad();
    width = view.getUint32(16); height = view.getUint32(20);
    for (let offset = 8; offset + 8 <= bytes.length;) {
      const length = view.getUint32(offset);
      if (ascii(offset + 4, 4) === 'acTL') return animated();
      if (offset + length + 12 > bytes.length) break;
      offset += length + 12;
    }
  } else if (type === 'gif') {
    if (bytes.length < 13 || !['GIF87a', 'GIF89a'].includes(ascii(0, 6))) return bad();
    width = view.getUint16(6, true); height = view.getUint16(8, true);
    // GIF can contain an unlimited sequence of frames: this version explicitly
    // rejects the subtype rather than passing potential animation to the browser.
    throw new Error('Embedded GIF images are not supported: safe viewing excludes potential animation.');
  } else if (type === 'webp') {
    if (bytes.length < 25 || ascii(0, 4) !== 'RIFF' || ascii(8, 4) !== 'WEBP') return bad();
    const format = ascii(12, 4);
    const u24 = (offset: number) => bytes[offset]! + bytes[offset + 1]! * 256 + bytes[offset + 2]! * 65536;
    if (format === 'VP8X') {
      if (bytes.length < 30) return bad();
      if (bytes[20]! & 2) return animated();
      width = 1 + u24(24); height = 1 + u24(27);
    } else if (format === 'VP8L') {
      if (bytes[20] !== 47) return bad();
      const bits = view.getUint32(21, true);
      width = 1 + (bits & 0x3fff); height = 1 + ((bits >>> 14) & 0x3fff);
    } else if (format === 'VP8 ') {
      if (bytes.length < 30 || bytes[23] !== 0x9d || bytes[24] !== 1 || bytes[25] !== 0x2a) return bad();
      width = view.getUint16(26, true) & 0x3fff; height = view.getUint16(28, true) & 0x3fff;
    } else return bad();
  } else if (type === 'jpeg') {
    if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return bad();
    let offset = 2;
    for (let markers = 0; markers < 256 && offset + 4 <= bytes.length; markers++) {
      if (bytes[offset++] !== 0xff) return bad();
      while (bytes[offset] === 0xff) offset++;
      const marker = bytes[offset++];
      if (marker === 0xda || marker === 0xd9 || offset + 2 > bytes.length) return bad();
      const length = view.getUint16(offset);
      if (length < 2 || offset + length > bytes.length) return bad();
      if (marker !== undefined && [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
        if (length < 8) return bad();
        height = view.getUint16(offset + 3); width = view.getUint16(offset + 5); break;
      }
      offset += length;
    }
  } else return bad();
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return bad();
  if (width > LIMITS.rasterDimension || height > LIMITS.rasterDimension || width * height > LIMITS.rasterPixels) throw new Error('Embedded image is too large (8192 per side, 16 million pixels).');
  return width * height;
}
