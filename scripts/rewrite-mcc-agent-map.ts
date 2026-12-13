import fs from 'node:fs';
import path from 'node:path';
import { commitProposal, hashBytes } from '../packages/domain/src/wiki/index.ts';
import { AREA_GUIDES } from './mcc-capability-copy.ts';

const configured = process.env.MMG_LIBRARY_ROOT?.trim();
if (!configured) {
  console.error('Set MMG_LIBRARY_ROOT to the library folder to update.');
  process.exit(1);
}
const libraryRoot = path.resolve(configured);
const vaultRoot = path.join(libraryRoot, 'knowledge-vault');

const INVENTORY = new Set([
  'Records-and-library',
  'Documents',
  'Journal-coverage-and-tracker',
  'Tasks-boards-and-calendar',
  'Workforce',
  'Knowledge-wiki',
  'Publishing-and-marketing',
  'Import-search-and-AI',
  'Shell-and-operations',
]);

const BANNER = `## Interface inventory

Skip this section unless you are checking the source code. Each name was found by a scan. It records that the application contains that channel, screen route, schema, or function. It is not a menu. Discovery of the whole repository remains incomplete.`;

function withField(front: string, field: string, value: string): string {
  const line = `${field}: ${value}`;
  if (new RegExp(`^${field}:`, 'm').test(front)) return front.replace(new RegExp(`^${field}:.*$`, 'm'), line);
  return `${front}\n${line}`;
}

function appendixFrom(body: string): string {
  const heading = '\n## Interface inventory';
  const at = body.indexOf(heading);
  if (at >= 0) {
    const rest = body.slice(at + heading.length).replace(/^\n+Names below were found by a static scan[\s\S]*?\n\n/, '\n\n');
    return `${BANNER}${rest.startsWith('\n') ? rest : `\n${rest}`}`;
  }
  const ipc = body.indexOf('\n## ipc');
  if (ipc >= 0) return `${BANNER}\n${body.slice(ipc + 1)}`;
  return '';
}

function frontMatter(markdown: string): { front: string; body: string } {
  const end = markdown.indexOf('\n---\n', 3);
  if (end < 0) throw new Error('A page is missing frontmatter.');
  return { front: markdown.slice(0, end), body: markdown.slice(end + 5) };
}

const pages: Array<{ relativePath: string; markdown: string; baseHash: string; rationale: string }> = [];

for (const [slug, guide] of Object.entries(AREA_GUIDES)) {
  const relativePath = `projects/MCC/${slug}.md`;
  const absolute = path.join(vaultRoot, relativePath);
  const current = fs.existsSync(absolute) ? fs.readFileSync(absolute) : null;
  let markdown: string;
  if (slug === 'Can-an-agent-do-this') {
    markdown = `---
id: mcc-can-an-agent-do-this
title: ${guide.title}
description: ${guide.description}
type: architecture
status: documented
scope: organization
verification: untested
aliases:
  - agent capability
  - capability gap
  - implement first
  - what MCC can do
tags:
  - capabilities
  - agents
---

${guide.body.trim()}
`;
  } else if (!current) {
    throw new Error(`Missing ${relativePath}`);
  } else {
    const parsed = frontMatter(current.toString('utf8'));
    const front = withField(withField(parsed.front, 'title', guide.title), 'description', guide.description);
    if (INVENTORY.has(slug)) {
      const inventory = appendixFrom(parsed.body);
      markdown = `${front}\n---\n\n${guide.body.trim()}${inventory ? `\n\n${inventory.trim()}\n` : '\n'}`;
    } else {
      markdown = `${front}\n---\n\n${guide.body.trim()}\n`;
    }
  }
  pages.push({
    relativePath,
    markdown,
    baseHash: hashBytes(current),
    rationale: 'Rewrote the MCC map so an agent can tell a callable tool from a screen and from missing functionality.',
  });
}

const applied = commitProposal({
  libraryRoot,
  vaultRoot,
  proposal: {
    id: 'wprop_mcc_human_guide',
    status: 'pending',
    summary: 'Rewrite the MCC pages as a guide a person can read',
    log: {
      date: '2026-11-04',
      operation: 'revise',
      subject: 'Control Centre guide',
      body: 'Rewrote the MCC pages so a person can learn each section, its options, and its limits. The source scan stays at the bottom of the section pages. The agent note is a separate page.',
    },
    pages,
    createdAt: new Date().toISOString(),
  },
});

if (!applied.ok) {
  console.error(applied.message);
  process.exit(1);
}
console.log(`Updated ${pages.length} pages in ${vaultRoot}`);
