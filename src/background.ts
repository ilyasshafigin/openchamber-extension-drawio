const inherited = new Set(['inherit', 'initial', 'unset', 'revert', 'revert-layer', 'currentcolor']);

// The same validation for the worker and isolated renderer: no CSS functions.
export function pageBackground(value: string | null | undefined): { color: string; rejected: boolean } {
  if (value == null || value === '' || /^(none|transparent)$/i.test(value)) return { color: '#ffffff', rejected: false };
  if (/^#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i.test(value) ||
    (/^[a-z]{1,32}$/i.test(value) && !inherited.has(value.toLowerCase()))) return { color: value, rejected: false };
  return { color: '#ffffff', rejected: true };
}

export function paperBackground(value: string | null | undefined): string {
  const { color } = pageBackground(value);
  if (!/^#(?:[\da-f]{4}|[\da-f]{8})$/i.test(color)) return color;
  const hex = color.length === 5 ? color.slice(1).split('').map((digit) => digit + digit).join('') : color.slice(1);
  const alpha = parseInt(hex.slice(6), 16) / 255;
  // Composite once on white: the same opaque surface and paper color prevents
  // alpha accumulation when renderer layers overlap.
  return '#' + [0, 2, 4].map((offset) => Math.round(255 + (parseInt(hex.slice(offset, offset + 2), 16) - 255) * alpha).toString(16).padStart(2, '0')).join('');
}
