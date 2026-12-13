import fs from 'node:fs';
import path from 'node:path';
import { AGENTS_MD } from './pages.js';
import { writeAtomic } from './paths.js';
import { PRACTICE_PAGES, renderSeedPage } from './practice/index.js';
import { initVault, writeConfig, writeVaultPages } from './vault.js';

/** Short seed text from the first ATF libraries. Replaced when the page was never edited into something longer. */
const STUB_MARKERS = [
  'Replace this stub',
  'Genre packs live in sibling folders',
  'Product-specific how-to. Prefer real workflows',
  'Screens, primary buttons, menus',
  'Typical CAD concerns',
  'Typical NLE concerns',
  'Typical web concerns',
  'Typical Win32/Electron concerns',
];

function isUneditedStub(markdown: string): boolean {
  return markdown.length < 1800 && STUB_MARKERS.some((marker) => markdown.includes(marker));
}

function pageBody(markdown: string): string {
  if (!markdown.startsWith('---')) return markdown.trim();
  const end = markdown.indexOf('\n---', 3);
  if (end < 0) return markdown.trim();
  return markdown.slice(end + 4).trim();
}

function ensureAgentsGuide(vaultRoot: string): void {
  const absolute = path.join(vaultRoot, 'AGENTS.md');
  if (!fs.existsSync(absolute)) return;
  const current = fs.readFileSync(absolute, 'utf8');
  if (current.includes('topics/testing/overview.md')) return;
  if (!current.includes('## ATF layout')) return;
  writeAtomic(absolute, Buffer.from(AGENTS_MD, 'utf8'));
}

/** Initialise the knowledge vault and the ATF practice library. Existing edited pages are left alone. */
export function seedAtfSoftwareWiki(libraryRoot: string): void {
  const vaultRoot = path.join(libraryRoot, 'knowledge-vault');
  initVault(vaultRoot);
  writeConfig(libraryRoot, 'knowledge-vault');
  ensureAgentsGuide(vaultRoot);
  const pending: Array<{ relativePath: string; markdown: string }> = [];
  for (const item of PRACTICE_PAGES) {
    const absolute = path.join(vaultRoot, item.relative);
    const markdown = renderSeedPage(item);
    if (!fs.existsSync(absolute)) {
      pending.push({ relativePath: item.relative, markdown });
      continue;
    }
    const current = fs.readFileSync(absolute, 'utf8');
    const sameBody = pageBody(current) === item.body.trim();
    if (!isUneditedStub(current) && !sameBody) continue;
    if (current === markdown) continue;
    pending.push({ relativePath: item.relative, markdown });
  }
  if (pending.length === 0) return;
  const written = writeVaultPages(libraryRoot, vaultRoot, pending);
  if (!written.ok) throw new Error(written.message);
}
