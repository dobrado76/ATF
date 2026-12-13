/**
 * I4 / I7 — Historical ADR conflict detection and lesson retrieval.
 * Reads installed library Markdown decisions/lessons (including custom & override ADRs)
 * alongside bundled Package 06 entries so agents never silently contradict accepted ADRs.
 */

import fs from 'node:fs';
import path from 'node:path';
import { splitFrontmatter } from '../wiki/frontmatter.js';
import { parsePage } from '../wiki/pages.js';
import { knowledgeFoundationsRoot } from './install.js';
import {
  ENGINEERING_DECISIONS_LESSONS,
  type EngineeringDecisionOrLesson,
} from './packs/engineeringDecisionsLessons.js';

export type LoadedDecisionOrLesson = {
  id: string;
  title: string;
  type: 'decision' | 'lesson';
  status: string;
  summary: string;
  body: string;
  prohibits: string[];
  appliesTo: string[];
  related: string[];
  relativePath?: string;
  source: 'library' | 'bundled';
};

export type AdrConflict = {
  decisionId: string;
  decisionTitle: string;
  matchedProhibition: string;
  implications: string;
  suggestedAction: string;
  requiresHumanApproval: true;
  sourcePath?: string;
};

export type DecisionIntelligenceResult = {
  relevantDecisions: LoadedDecisionOrLesson[];
  relevantLessons: LoadedDecisionOrLesson[];
  conflicts: AdrConflict[];
  requiresRevisionReview: boolean;
  summary: string;
};

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9._-]+/i)
    .filter((t) => t.length >= 3);
}

function walkMarkdown(dir: string, root: string, out: string[]): void {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkMarkdown(full, root, out);
    else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      out.push(path.relative(root, full).replaceAll('\\', '/'));
    }
  }
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).map((v) => v.trim());
}

/**
 * Load decisions & lessons from an open library (installed packs + overrides + wiki ADRs),
 * falling back to bundled Package 06 when not yet installed.
 */
export function loadDecisionsAndLessons(libraryRoot?: string): LoadedDecisionOrLesson[] {
  const byId = new Map<string, LoadedDecisionOrLesson>();

  // Seed with bundled defaults first (library entries override these by stable ID).
  for (const item of ENGINEERING_DECISIONS_LESSONS) {
    byId.set(item.id, {
      id: item.id,
      title: item.title,
      type: item.type,
      status: 'approved',
      summary: item.summary,
      body: item.body,
      prohibits: item.prohibits ?? [],
      appliesTo: item.appliesTo ?? [],
      related: [
        ...(item.relatedGlossary ?? []),
        ...(item.relatedPatterns ?? []),
        ...(item.relatedStandards ?? []),
      ],
      source: 'bundled',
    });
  }

  if (libraryRoot && fs.existsSync(libraryRoot)) {
    const rootsToScan = [
      knowledgeFoundationsRoot(libraryRoot),
      path.join(libraryRoot, 'wiki'),
    ];
    for (const scanRoot of rootsToScan) {
      const files: string[] = [];
      walkMarkdown(scanRoot, libraryRoot, files);
      // Sort overrides last so local overrides win over canonical copies.
      files.sort((a, b) => {
        const ao = a.includes('/overrides/') ? 1 : 0;
        const bo = b.includes('/overrides/') ? 1 : 0;
        return ao - bo || a.localeCompare(b);
      });
      for (const rel of files) {
        const raw = fs.readFileSync(path.join(libraryRoot, rel), 'utf8');
        const page = parsePage(rel, raw);
        if (page.knowledgeType !== 'decision' && page.knowledgeType !== 'lesson') continue;
        const { data } = splitFrontmatter(raw);
        const prohibits = stringList(data.prohibits);
        const appliesTo = [...stringList(data.applies_to), ...stringList(data.applicability), ...page.tags];
        const firstLine = page.body
          .split('\n')
          .map((l) => l.trim())
          .find((l) => l.length > 0 && !l.startsWith('#')) ?? page.description;
        byId.set(page.id, {
          id: page.id,
          title: page.title,
          type: page.knowledgeType,
          status: page.knowledgeStatus ?? page.status ?? 'approved',
          summary: firstLine || page.title,
          body: page.body,
          prohibits,
          appliesTo,
          related: page.relations.map((r) => r.id),
          relativePath: rel,
          source: 'library',
        });
      }
    }
  }

  return [...byId.values()];
}

function scoreEntry(entry: LoadedDecisionOrLesson, queryTokens: Set<string>, queryLower: string): number {
  let score = 0;
  const hay = `${entry.id} ${entry.title} ${entry.summary} ${entry.appliesTo.join(' ')} ${entry.body}`.toLowerCase();
  for (const tag of entry.appliesTo) {
    if (queryLower.includes(tag.toLowerCase())) score += 8;
  }
  for (const token of queryTokens) {
    if (entry.title.toLowerCase().includes(token)) score += 5;
    else if (entry.summary.toLowerCase().includes(token)) score += 3;
    else if (hay.includes(token)) score += 1;
  }
  return score;
}

/**
 * I4 + I7 — Discover relevant ADRs and historical lessons, and detect conflicts
 * when a proposed change contradicts an active/accepted ADR.
 */
export function checkDecisionsAndLessons(input: {
  proposalText: string;
  libraryRoot?: string;
  extraEntries?: readonly LoadedDecisionOrLesson[];
  limit?: number;
}): DecisionIntelligenceResult {
  const entries = [...loadDecisionsAndLessons(input.libraryRoot), ...(input.extraEntries ?? [])];
  const deduped = new Map<string, LoadedDecisionOrLesson>();
  for (const item of entries) deduped.set(item.id, item);

  const queryLower = input.proposalText.toLowerCase();
  const queryTokens = new Set(tokenize(input.proposalText));
  const limit = input.limit ?? 6;

  const conflicts: AdrConflict[] = [];
  const scoredDecisions: Array<{ entry: LoadedDecisionOrLesson; score: number }> = [];
  const scoredLessons: Array<{ entry: LoadedDecisionOrLesson; score: number }> = [];

  for (const entry of deduped.values()) {
    const active = entry.status === 'approved' || entry.status === 'accepted' || entry.status === 'active';
    const score = scoreEntry(entry, queryTokens, queryLower);

    if (entry.type === 'decision' && active) {
      for (const forbidden of entry.prohibits) {
        const needle = forbidden.toLowerCase().trim();
        if (!needle) continue;
        // Detect contradiction unless the proposal itself is explicitly asking to avoid/reject the forbidden item.
        const negated = new RegExp(`\\b(avoid|reject|do not|don't|without|never|no)\\s+${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i');
        if (queryLower.includes(needle) && !negated.test(input.proposalText)) {
          conflicts.push({
            decisionId: entry.id,
            decisionTitle: entry.title,
            matchedProhibition: forbidden,
            implications: `${entry.summary} Proceeding would contradict accepted ADR ${entry.id}.`,
            suggestedAction: `Do not proceed silently. Either revise the proposal to align with ${entry.id}, or draft a superseding ADR and route it for human approval.`,
            requiresHumanApproval: true,
            sourcePath: entry.relativePath,
          });
          break;
        }
      }
      if (score > 0 || conflicts.some((c) => c.decisionId === entry.id)) {
        scoredDecisions.push({ entry, score: score + (conflicts.some((c) => c.decisionId === entry.id) ? 50 : 0) });
      }
    } else if (entry.type === 'lesson' && active) {
      if (score > 0) scoredLessons.push({ entry, score });
    }
  }

  scoredDecisions.sort((a, b) => b.score - a.score);
  scoredLessons.sort((a, b) => b.score - a.score);

  const relevantDecisions = scoredDecisions.slice(0, limit).map((s) => s.entry);
  const relevantLessons = scoredLessons.slice(0, limit).map((s) => s.entry);
  const requiresRevisionReview = conflicts.length > 0;

  const summary = requiresRevisionReview
    ? `Detected ${conflicts.length} conflict(s) with accepted ADR(s): ${conflicts.map((c) => c.decisionId).join(', ')}. Route for ADR revision review and human approval before proceeding.`
    : `No accepted ADR conflicts detected. Found ${relevantDecisions.length} relevant decision(s) and ${relevantLessons.length} relevant lesson(s).`;

  return {
    relevantDecisions,
    relevantLessons,
    conflicts,
    requiresRevisionReview,
    summary,
  };
}

export function createAdrMarkdown(input: {
  id: string;
  title: string;
  status?: 'proposed' | 'approved' | 'deprecated' | 'superseded';
  date: string;
  context: string;
  problem: string;
  decision: string;
  alternatives: string[];
  rationale: string;
  consequences: string;
  prohibits?: string[];
  appliesTo?: string[];
  related?: string[];
  supersedes?: string[];
}): string {
  const entry: EngineeringDecisionOrLesson = {
    id: input.id,
    title: input.title,
    type: 'decision',
    summary: input.decision,
    context: input.context,
    body: [
      '## Problem',
      '',
      input.problem,
      '',
      '## Decision',
      '',
      input.decision,
      '',
      '## Considered alternatives',
      '',
      ...input.alternatives.map((a) => `- ${a}`),
      '',
      '## Rationale',
      '',
      input.rationale,
    ].join('\n'),
    consequences: input.consequences,
    prohibits: input.prohibits,
    appliesTo: input.appliesTo,
    relatedGlossary: input.related,
    supersedes: input.supersedes,
  };
  const lines = [
    '---',
    `id: ${entry.id}`,
    `title: ${JSON.stringify(entry.title)}`,
    'type: decision',
    'package: engineering-decisions-lessons',
    'version: 1.0.0',
    `status: ${input.status ?? 'proposed'}`,
    `date: ${input.date}`,
    'scope: organization',
    'authority: advisory',
    ...(entry.prohibits?.length ? [`prohibits: [${entry.prohibits.map((p) => JSON.stringify(p)).join(', ')}]`] : []),
    ...(entry.appliesTo?.length ? [`applies_to: [${entry.appliesTo.map((a) => JSON.stringify(a)).join(', ')}]`] : []),
    ...(entry.supersedes?.length ? [`supersedes: [${entry.supersedes.map((s) => JSON.stringify(s)).join(', ')}]`] : []),
    '---',
    '',
    `# ${entry.title}`,
    '',
    entry.summary,
    '',
    '## Context',
    '',
    entry.context,
    '',
    entry.body,
    '',
    '## Consequences',
    '',
    entry.consequences ?? '',
    '',
  ];
  return lines.join('\n');
}
