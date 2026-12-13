/**
 * Browser-safe id helper for modules the renderer may import.
 * Uses Web Crypto — available in modern Node and in the browser.
 * Do not pull node:crypto / fs into this file.
 */
export function newId(prefix: string): string {
  const bytes = new Uint8Array(8);
  globalThis.crypto.getRandomValues(bytes);
  let hex = '';
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, '0');
  }
  return `${prefix}_${hex}`;
}
