import fs from 'node:fs';
import path from 'node:path';

export type VisualMaskRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type VisualBaseline = {
  id: string;
  name: string;
  screen: string;
  imageRelativePath: string;
  width: number;
  height: number;
  masks: VisualMaskRect[];
  approvedAt: string;
  updatedAt: string;
};

export type VisualDiffComparison = {
  passed: boolean;
  diffPct: number;
  mismatchedPixels: number;
  totalPixels: number;
  thresholdPct: number;
  diffRgba: Uint8Array;
};

function insideMask(x: number, y: number, masks: readonly VisualMaskRect[]): boolean {
  for (const m of masks) {
    if (x >= m.x && x < m.x + m.width && y >= m.y && y < m.y + m.height) return true;
  }
  return false;
}

/**
 * Pure RGBA pixel-by-pixel visual diff with ignore-mask rectangle support.
 * Produces a highlighted RGBA diff buffer (red where mismatched, dimmed grayscale where equal).
 */
export function compareRgbaBuffers(
  baseline: Uint8Array,
  actual: Uint8Array,
  width: number,
  height: number,
  options?: {
    thresholdPct?: number;
    pixelTolerance?: number;
    masks?: readonly VisualMaskRect[];
  },
): VisualDiffComparison {
  const thresholdPct = options?.thresholdPct ?? 0.5;
  const tol = options?.pixelTolerance ?? 16;
  const masks = options?.masks ?? [];
  const totalPixels = Math.max(1, width * height);
  const diffRgba = new Uint8Array(width * height * 4);
  let mismatchedPixels = 0;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      if (insideMask(x, y, masks)) {
        diffRgba[i] = 30;
        diffRgba[i + 1] = 41;
        diffRgba[i + 2] = 59;
        diffRgba[i + 3] = 255;
        continue;
      }
      const dr = Math.abs((baseline[i] ?? 0) - (actual[i] ?? 0));
      const dg = Math.abs((baseline[i + 1] ?? 0) - (actual[i + 1] ?? 0));
      const db = Math.abs((baseline[i + 2] ?? 0) - (actual[i + 2] ?? 0));
      const da = Math.abs((baseline[i + 3] ?? 255) - (actual[i + 3] ?? 255));

      if (dr > tol || dg > tol || db > tol || da > tol) {
        mismatchedPixels += 1;
        diffRgba[i] = 239;
        diffRgba[i + 1] = 68;
        diffRgba[i + 2] = 68;
        diffRgba[i + 3] = 255;
      } else {
        const lum = Math.round(((actual[i] ?? 0) * 0.3 + (actual[i + 1] ?? 0) * 0.59 + (actual[i + 2] ?? 0) * 0.11) * 0.45);
        diffRgba[i] = lum;
        diffRgba[i + 1] = lum;
        diffRgba[i + 2] = lum;
        diffRgba[i + 3] = 255;
      }
    }
  }

  const diffPct = Number(((mismatchedPixels / totalPixels) * 100).toFixed(3));
  return {
    passed: diffPct <= thresholdPct,
    diffPct,
    mismatchedPixels,
    totalPixels,
    thresholdPct,
    diffRgba,
  };
}

function baselinesDir(libraryRoot: string): string {
  return path.join(libraryRoot, 'testing', 'baselines');
}

function safeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function listVisualBaselines(libraryRoot: string): VisualBaseline[] {
  const dir = baselinesDir(libraryRoot);
  if (!fs.existsSync(dir)) return [];
  const out: VisualBaseline[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    try {
      out.push(JSON.parse(fs.readFileSync(path.join(dir, entry.name), 'utf8')) as VisualBaseline);
    } catch {
      // Skip corrupt baseline metadata.
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export function getVisualBaseline(libraryRoot: string, id: string): VisualBaseline | undefined {
  const file = path.join(baselinesDir(libraryRoot), `${safeId(id)}.json`);
  if (!fs.existsSync(file)) return undefined;
  return JSON.parse(fs.readFileSync(file, 'utf8')) as VisualBaseline;
}

export function saveVisualBaselineMeta(libraryRoot: string, baseline: VisualBaseline): VisualBaseline {
  const dir = baselinesDir(libraryRoot);
  fs.mkdirSync(dir, { recursive: true });
  const id = safeId(baseline.id);
  const file = path.join(dir, `${id}.json`);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify({ ...baseline, id }, null, 2)}\n`, 'utf8');
  fs.renameSync(tmp, file);
  return { ...baseline, id };
}

export function deleteVisualBaseline(libraryRoot: string, id: string): boolean {
  const safe = safeId(id);
  const meta = path.join(baselinesDir(libraryRoot), `${safe}.json`);
  const img = path.join(baselinesDir(libraryRoot), `${safe}.png`);
  let removed = false;
  if (fs.existsSync(meta)) {
    fs.unlinkSync(meta);
    removed = true;
  }
  if (fs.existsSync(img)) {
    fs.unlinkSync(img);
    removed = true;
  }
  return removed;
}
