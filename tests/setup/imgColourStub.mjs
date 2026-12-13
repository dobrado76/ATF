/**
 * Minimal @img/colour stand-in for sharp when the shared node_modules
 * junction is missing that optional package (no npm install in worktrees).
 * API surface matches what sharp/dist/colour.mjs calls.
 */
export default function colour(value) {
  let red = 0;
  let green = 0;
  let blue = 0;
  let alpha = 1;

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.startsWith('#')) {
      const hex = trimmed.slice(1);
      if (hex.length === 3 || hex.length === 4) {
        red = Number.parseInt(hex[0] + hex[0], 16);
        green = Number.parseInt(hex[1] + hex[1], 16);
        blue = Number.parseInt(hex[2] + hex[2], 16);
        if (hex.length === 4) alpha = Number.parseInt(hex[3] + hex[3], 16) / 255;
      } else if (hex.length === 6 || hex.length === 8) {
        red = Number.parseInt(hex.slice(0, 2), 16);
        green = Number.parseInt(hex.slice(2, 4), 16);
        blue = Number.parseInt(hex.slice(4, 6), 16);
        if (hex.length === 8) alpha = Number.parseInt(hex.slice(6, 8), 16) / 255;
      }
    } else {
      const parts = trimmed.match(/[\d.]+/g);
      if (parts && parts.length >= 3) {
        red = Number(parts[0]);
        green = Number(parts[1]);
        blue = Number(parts[2]);
        if (parts[3] != null) alpha = Number(parts[3]);
      }
    }
  } else if (value && typeof value === 'object') {
    red = Number(value.r ?? value.red ?? 0);
    green = Number(value.g ?? value.green ?? 0);
    blue = Number(value.b ?? value.blue ?? 0);
    alpha = value.alpha != null ? Number(value.alpha) : 1;
  }

  return {
    red: () => red,
    green: () => green,
    blue: () => blue,
    alpha: () => alpha,
  };
}
