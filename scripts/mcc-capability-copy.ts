/**
 * Human guide to Automated Testing Framework — loaded from scripts/mcc-wiki/*.md
 * so the Knowledge curator map stays editable as Markdown.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export type AreaGuide = { title: string; description: string; body: string };

type MetaGuide = { slug: string; title: string; description: string };

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WIKI_DIR = path.join(HERE, 'mcc-wiki');

function loadMeta(): MetaGuide[] {
  const meta = JSON.parse(fs.readFileSync(path.join(WIKI_DIR, '_meta.json'), 'utf8')) as { guides: MetaGuide[] };
  return meta.guides;
}

function loadGuide(entry: MetaGuide): AreaGuide {
  const file = path.join(WIKI_DIR, `${entry.slug}.md`);
  if (!fs.existsSync(file)) {
    throw new Error(`Missing MCC wiki guide: ${file}`);
  }
  return {
    title: entry.title,
    description: entry.description,
    body: fs.readFileSync(file, 'utf8'),
  };
}

function buildGuides(): Record<string, AreaGuide> {
  const guides: Record<string, AreaGuide> = {};
  for (const entry of loadMeta()) {
    guides[entry.slug] = loadGuide(entry);
  }
  return guides;
}

export const AREA_GUIDES: Record<string, AreaGuide> = buildGuides();

/** Resolve a guide by wiki slug (architecture fill scripts). */
export function areaGuide(slug: string): AreaGuide | undefined {
  return AREA_GUIDES[slug];
}
