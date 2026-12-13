import crypto from 'node:crypto';

/**
 * Original vector brand assets for the demo organisations, drawn in code so they are
 * deterministic, licence-free and need no files outside the package.
 */

export type BrandColors = {
  deep: string;
  primary: string;
  secondary: string;
  light: string;
};

export type BrandMark = 'forge' | 'meridian' | 'watershed';

export type BrandKit = {
  mark: BrandMark;
  colors: BrandColors;
  wordmark: [string, string];
  /** Font stack for the wordmark. System fonts only. */
  font: string;
};

function markPaths(kit: BrandKit, size: number): string {
  const { primary, secondary, light, deep } = kit.colors;
  const s = size / 100;
  const g = (body: string) => `<g transform="scale(${s})">${body}</g>`;
  switch (kit.mark) {
    case 'forge':
      // Faceted crest: an anvil-cut diamond with a rising ember flame and spark.
      return g(`
  <defs>
    <linearGradient id="ef-crest" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${primary}"/>
      <stop offset="1" stop-color="${deep}"/>
    </linearGradient>
    <linearGradient id="ef-flame" x1="0" y1="1" x2="0" y2="0">
      <stop offset="0" stop-color="${secondary}"/>
      <stop offset="1" stop-color="${light}"/>
    </linearGradient>
  </defs>
  <path d="M50 4 L86 40 L72 54 L82 70 L50 96 L18 70 L28 54 L14 40 Z" fill="url(#ef-crest)" stroke="${secondary}" stroke-width="2.5" stroke-linejoin="round"/>
  <path d="M50 16 L74 40 L50 84 L26 40 Z" fill="none" stroke="${light}" stroke-opacity="0.35" stroke-width="1.5"/>
  <path d="M50 30 C58 40 62 48 56 58 C60 54 62 50 61 46 C67 54 66 66 56 72 C54 74 52 75 50 75 C40 75 34 67 36 58 C37 52 41 48 44 44 C44 50 46 53 48 54 C44 46 46 37 50 30 Z" fill="url(#ef-flame)"/>
  <circle cx="50" cy="61" r="4" fill="${light}"/>
  <path d="M50 52 L52 59 L59 61 L52 63 L50 70 L48 63 L41 61 L48 59 Z" fill="${light}" opacity="0.9"/>`);
    case 'meridian':
      // Precision hexagon with an inset meridian arc and a calibrated crosshair.
      return g(`
  <path d="M50 6 L88 28 L88 72 L50 94 L12 72 L12 28 Z" fill="${deep}" stroke="${primary}" stroke-width="5" stroke-linejoin="round"/>
  <path d="M50 22 L74 36 L74 64 L50 78 L26 64 L26 36 Z" fill="none" stroke="${secondary}" stroke-width="2"/>
  <path d="M30 66 L30 36 L50 54 L70 36 L70 66" fill="none" stroke="${light}" stroke-width="6" stroke-linecap="square" stroke-linejoin="miter"/>
  <path d="M50 6 L50 18 M50 82 L50 94 M12 50 L22 50 M78 50 L88 50" stroke="${primary}" stroke-width="3"/>
  <circle cx="50" cy="54" r="3" fill="${primary}"/>`);
    case 'watershed':
      // A river winding through layered hills inside a leaf-shaped drop.
      return g(`
  <defs>
    <clipPath id="ws-drop"><path d="M50 6 C70 28 88 46 88 64 C88 84 71 96 50 96 C29 96 12 84 12 64 C12 46 30 28 50 6 Z"/></clipPath>
  </defs>
  <path d="M50 6 C70 28 88 46 88 64 C88 84 71 96 50 96 C29 96 12 84 12 64 C12 46 30 28 50 6 Z" fill="${light}"/>
  <g clip-path="url(#ws-drop)">
    <path d="M0 58 C18 48 34 52 50 46 C66 40 80 46 100 40 L100 100 L0 100 Z" fill="${secondary}"/>
    <path d="M0 70 C20 62 38 68 56 60 C72 54 86 60 100 56 L100 100 L0 100 Z" fill="${primary}"/>
    <path d="M44 100 C40 88 58 80 52 70 C48 63 60 56 70 50" fill="none" stroke="${light}" stroke-width="5" stroke-linecap="round"/>
    <path d="M44 100 C40 88 58 80 52 70 C48 63 60 56 70 50" fill="none" stroke="${deep}" stroke-opacity="0.25" stroke-width="1.5" stroke-linecap="round"/>
  </g>
  <path d="M50 6 C70 28 88 46 88 64 C88 84 71 96 50 96 C29 96 12 84 12 64 C12 46 30 28 50 6 Z" fill="none" stroke="${deep}" stroke-width="3"/>
  <circle cx="64" cy="30" r="5" fill="${secondary}"/>`);
  }
}

const svg = (width: number, height: number, body: string, label: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${label}">${body}\n</svg>\n`;

export function brandIcon(kit: BrandKit): string {
  return svg(128, 128, `<g transform="translate(14 14)">${markPaths(kit, 100)}</g>`, `${kit.wordmark.join(' ')} mark`);
}

export function brandLogo(kit: BrandKit, mode: 'dark' | 'light' = 'dark'): string {
  const ink = mode === 'dark' ? kit.colors.light : kit.colors.deep;
  return svg(
    520,
    120,
    `<g transform="translate(10 10)">${markPaths(kit, 100)}</g>
  <text x="128" y="62" font-family="${kit.font}" font-size="40" font-weight="700" letter-spacing="3" fill="${ink}">${kit.wordmark[0]}</text>
  <text x="130" y="94" font-family="${kit.font}" font-size="18" font-weight="500" letter-spacing="8" fill="${kit.colors.secondary}">${kit.wordmark[1]}</text>`,
    kit.wordmark.join(' '),
  );
}

function seeded(seed: string): () => number {
  let state = crypto.createHash('sha256').update(seed).digest().readUInt32LE(0) || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) % 10_000) / 10_000;
  };
}

export function brandBanner(kit: BrandKit): string {
  const { deep, primary, secondary, light } = kit.colors;
  const rand = seeded(kit.wordmark.join(' '));
  let art = '';
  if (kit.mark === 'forge') {
    // Night ridge line with drifting embers.
    art = `<path d="M0 200 L120 140 L210 170 L330 96 L440 150 L560 110 L700 168 L820 120 L960 160 L1080 104 L1200 150 L1200 240 L0 240 Z" fill="${deep}" opacity="0.9"/>
  <path d="M0 220 L160 176 L300 200 L470 150 L620 196 L780 160 L940 200 L1100 168 L1200 190 L1200 240 L0 240 Z" fill="#000" opacity="0.35"/>`;
    for (let i = 0; i < 46; i += 1) {
      const x = Math.round(rand() * 1200);
      const y = Math.round(40 + rand() * 170);
      const r = (0.8 + rand() * 2.6).toFixed(1);
      art += `\n  <circle cx="${x}" cy="${y}" r="${r}" fill="${i % 3 ? secondary : light}" opacity="${(0.35 + rand() * 0.6).toFixed(2)}"/>`;
    }
  } else if (kit.mark === 'meridian') {
    // Blueprint grid with a machined part outline and dimension lines.
    for (let x = 0; x <= 1200; x += 40) art += `\n  <path d="M${x} 0 V240" stroke="${light}" stroke-opacity="${x % 200 ? 0.05 : 0.12}"/>`;
    for (let y = 0; y <= 240; y += 40) art += `\n  <path d="M0 ${y} H1200" stroke="${light}" stroke-opacity="${y % 200 ? 0.05 : 0.12}"/>`;
    art += `
  <g transform="translate(760 40)" fill="none" stroke="${secondary}" stroke-width="2">
    <circle cx="120" cy="80" r="64"/><circle cx="120" cy="80" r="26"/>
    <path d="M40 80 H200 M120 0 V160" stroke-dasharray="6 6" stroke-opacity="0.6"/>
    <path d="M220 16 H360 V144 H220 Z"/><circle cx="290" cy="80" r="18"/>
    <path d="M220 172 H360 M220 166 V178 M360 166 V178" stroke="${primary}"/>
  </g>`;
  } else {
    // Topographic contours following a river valley.
    for (let i = 0; i < 9; i += 1) {
      const y = 30 + i * 24;
      const a = Math.round(rand() * 40);
      art += `\n  <path d="M0 ${y} C200 ${y - 30 - a} 380 ${y + 30} 600 ${y} S1000 ${y - 26} 1200 ${y + a / 2}" fill="none" stroke="${light}" stroke-opacity="${(0.08 + i * 0.015).toFixed(3)}" stroke-width="1.5"/>`;
    }
    art += `\n  <path d="M-10 210 C220 160 360 220 560 170 S920 120 1210 150" fill="none" stroke="${secondary}" stroke-width="10" stroke-linecap="round" opacity="0.8"/>`;
  }
  return svg(
    1200,
    240,
    `<defs>
    <linearGradient id="banner-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${deep}"/>
      <stop offset="1" stop-color="${primary}"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="240" fill="url(#banner-bg)"/>
  ${art}`,
    `${kit.wordmark.join(' ')} banner`,
  );
}

/** Abstract portrait: shoulders and head in the brand palette, with initials. */
export function brandAvatar(kit: BrandKit, name: string): string {
  const rand = seeded(`${kit.wordmark[0]}:${name}`);
  const palette = [kit.colors.primary, kit.colors.secondary, kit.colors.deep];
  const back = palette[Math.floor(rand() * palette.length)]!;
  const tones = ['#f1d3b8', '#d9a982', '#b5835a', '#8a5a3b', '#5e3b26', '#e8c2a0'];
  const skin = tones[Math.floor(rand() * tones.length)]!;
  const hair = ['#2a1d16', '#4a3020', '#7a5232', '#b88c56', '#1c1c1c', '#8d8d8d'][Math.floor(rand() * 6)]!;
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0]!.toUpperCase())
    .slice(0, 2)
    .join('');
  const hairShape = rand() > 0.5
    ? `<path d="M40 54 C40 34 88 34 88 54 C88 44 80 36 64 36 C48 36 40 44 40 54 Z" fill="${hair}"/>`
    : `<path d="M38 60 C36 30 92 30 90 60 L86 52 C82 40 46 40 42 52 Z" fill="${hair}"/>`;
  return svg(
    128,
    128,
    `<rect width="128" height="128" rx="64" fill="${back}"/>
  <path d="M20 128 C24 98 44 88 64 88 C84 88 104 98 108 128 Z" fill="${kit.colors.light}" opacity="0.92"/>
  <rect x="56" y="74" width="16" height="18" rx="6" fill="${skin}"/>
  <ellipse cx="64" cy="58" rx="22" ry="25" fill="${skin}"/>
  ${hairShape}
  <text x="64" y="120" text-anchor="middle" font-family="${kit.font}" font-size="14" font-weight="700" fill="${back}">${initials}</text>`,
    name,
  );
}
