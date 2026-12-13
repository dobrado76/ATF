import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const SUPPORT_SOURCES = [
  'docs/support-symptom-index.md',
  'docs/ai-assistant-instructions.md',
  'docs/product.md',
  'docs/getting-started.md',
  'docs/user-guide.md',
  'docs/self-test-loop.md',
  'docs/configuration.md',
  'docs/reference.md',
  'docs/troubleshooting.md',
  'docs/FAQ.md',
  'docs/architecture-overview.md',
  'docs/roadmap.md',
  'docs/development.md',
  'docs/hitl-protocol.md',
];

export function normalizeNewlines(text) {
  return text.replace(/\r\n/g, '\n').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n');
}

function topicIndex(body) {
  const lines = [];
  for (const line of body.split('\n')) {
    const match = /^(#{1,3}) (.+)$/.exec(line);
    if (!match) continue;
    const title = match[2].replace(/\[(.*?)\]\([^)]*\)/g, '$1').trim();
    const indent = '  '.repeat(match[1].length - 1);
    lines.push(`${indent}- ${title}`);
  }
  return lines.join('\n');
}

export function renderAiSupport() {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const parts = [];
  for (const rel of SUPPORT_SOURCES) {
    const absolute = path.join(root, rel);
    if (!fs.existsSync(absolute)) throw new Error(`Missing support source: ${rel}`);
    const text = normalizeNewlines(fs.readFileSync(absolute, 'utf8')).trimEnd();
    parts.push(`<!-- BEGIN ${rel} -->\n\n${text}\n\n<!-- END ${rel} -->`);
  }
  const bundled = parts.join('\n\n');
  const header = `# Automated Testing Framework — AI support knowledge base

Document version: **${pkg.version}**
Product: Automated Testing Framework (ATF)
License: Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International (https://creativecommons.org/licenses/by-nc-sa/4.0/).

This file is generated from the support sources in the repository. Do not edit it by hand. Rebuild with \`npm run docs:support\`.

It is meant to be downloaded and attached to an AI assistant. Ordinary questions should be answerable from this file alone. This product is Automated Testing Framework (ATF), a local-first Windows desktop testing suite.

Links written as \`docs/...\` are files in this repository. When this file is used by itself, follow the heading in this document instead of opening those links. Absolute \`https://\` links are external products. If an assistant has no repository checkout, it should still answer from the text below and say when a link cannot be opened.

## Topic index

${topicIndex(bundled)}
`;
  return normalizeNewlines(`${header}\n${bundled}\n`);
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  const target = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, 'AI-SUPPORT.md');
  fs.writeFileSync(target, renderAiSupport());
  if (target.endsWith(`${path.sep}AI-SUPPORT.md`) || target.endsWith('/AI-SUPPORT.md')) {
    process.stdout.write(`Wrote ${path.relative(root, target)}\n`);
  }
}
