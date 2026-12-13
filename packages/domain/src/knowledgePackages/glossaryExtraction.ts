/**
 * Controlled glossary extraction pipeline (I47 D4–D7).
 * Context Seed remains authority; glossary entries are derived interpretations.
 */

import fs from 'node:fs';
import path from 'node:path';
import { sha256 } from '../wiki/paths.js';
import type { GlossaryTerm } from './packs/businessDomainGlossary.js';

export type ExtractionDisposition =
  | 'included'
  | 'merged'
  | 'rejected_fiction'
  | 'rejected_incidental'
  | 'ambiguous'
  | 'needs_owner_review'
  | 'missing_evidence';

export type ExtractionCandidate = {
  term: string;
  definition: string;
  see?: string;
  section: string;
  disposition: ExtractionDisposition;
  stableId?: string;
  mergedIntoId?: string;
  aliases?: string[];
  ambiguity?: string;
  reason?: string;
};

export type GlossaryExtractionReport = {
  sourcePath: string;
  sourceHash: string;
  sourceAvailable: boolean;
  businessId: string;
  generatedAt: string;
  identified: number;
  included: number;
  merged: number;
  rejected: number;
  ambiguous: number;
  missingEvidence: number;
  needsOwnerReview: number;
  candidates: ExtractionCandidate[];
  terms: GlossaryTerm[];
};

const DEFAULT_SEED_GLOSSARY = path.join(
  'F:',
  'Sites-MMG',
  'MMG-Context-Seed',
  'workspace',
  'MMG-Context-Seed-v1.0',
  '08_Reference',
  'GLOSSARY.md',
);

const FICTION_SECTION = /in-world|caldwell site|fiction/i;
const OUT_OF_WORLD_HINT = /out-of-world|mmg language|real organization/i;

function slugId(term: string): string {
  return `mmg.glossary.${term
    .toLowerCase()
    .replace(/['']/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}`;
}

function normalizeTerm(term: string): string {
  return term.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Parse Markdown pipe tables from a glossary document. */
export function parseGlossaryTables(markdown: string): Array<{
  section: string;
  rows: Array<{ term: string; definition: string; see?: string }>;
}> {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const tables: Array<{ section: string; rows: Array<{ term: string; definition: string; see?: string }> }> = [];
  let section = 'root';
  let inTable = false;
  let headerSkipped = false;
  let current: Array<{ term: string; definition: string; see?: string }> = [];

  const flush = () => {
    if (current.length) tables.push({ section, rows: current });
    current = [];
    inTable = false;
    headerSkipped = false;
  };

  for (const line of lines) {
    const heading = line.match(/^##\s+(.+)$/);
    if (heading) {
      flush();
      section = heading[1]!.trim();
      continue;
    }
    if (/^\|/.test(line) && /Term|Abbreviation/i.test(line)) {
      flush();
      inTable = true;
      headerSkipped = false;
      continue;
    }
    if (inTable && /^\|\s*-+/.test(line)) {
      headerSkipped = true;
      continue;
    }
    if (inTable && /^\|/.test(line) && headerSkipped) {
      const cells = line.split('|').map((c) => c.trim()).filter((_, i, arr) => i > 0 && i < arr.length - 1);
      if (cells.length >= 2) {
        current.push({
          term: cells[0]!,
          definition: cells[1]!,
          see: cells[2],
        });
      }
      continue;
    }
    if (inTable && line.trim() === '') flush();
  }
  flush();
  return tables;
}

function isAcronymSection(section: string): boolean {
  return /acronym/i.test(section);
}

/**
 * Run the controlled extraction pipeline against a Context Seed glossary file.
 * Does not publish to the wiki — returns terms + report for install / human review.
 */
export function extractBusinessGlossaryFromSeed(input: {
  sourcePath?: string;
  businessId?: string;
  now?: string;
  /** Extra aliases known from product naming (still seed-backed definitions only). */
  productAliases?: Record<string, string[]>;
}): GlossaryExtractionReport {
  const sourcePath = input.sourcePath ?? DEFAULT_SEED_GLOSSARY;
  const businessId = input.businessId ?? 'MMG';
  const now = input.now ?? new Date().toISOString();
  const sourceAvailable = fs.existsSync(sourcePath);
  const markdown = sourceAvailable ? fs.readFileSync(sourcePath, 'utf8') : '';
  const sourceHash = sourceAvailable ? sha256(markdown) : 'missing';

  const candidates: ExtractionCandidate[] = [];
  const byNorm = new Map<string, ExtractionCandidate>();
  const productAliases = input.productAliases ?? {
    MCC: ['MMG Control Centre', 'Business Control Centre', 'BCC', 'Automated Testing Framework', 'ATF'],
  };

  if (!sourceAvailable) {
    return {
      sourcePath,
      sourceHash,
      sourceAvailable: false,
      businessId,
      generatedAt: now,
      identified: 0,
      included: 0,
      merged: 0,
      rejected: 0,
      ambiguous: 0,
      missingEvidence: 1,
      needsOwnerReview: 1,
      candidates: [{
        term: '(source)',
        definition: '',
        section: 'source',
        disposition: 'missing_evidence',
        reason: `Context Seed glossary not found at ${sourcePath}.`,
      }],
      terms: [],
    };
  }

  const tables = parseGlossaryTables(markdown);

  for (const table of tables) {
    const fiction = FICTION_SECTION.test(table.section) && !OUT_OF_WORLD_HINT.test(table.section);
    const acronyms = isAcronymSection(table.section);

    for (const row of table.rows) {
      if (/^term$/i.test(row.term) || /^abbreviation$/i.test(row.term)) continue;
      const identified: ExtractionCandidate = {
        term: row.term.trim(),
        definition: row.definition.trim(),
        see: row.see?.trim(),
        section: table.section,
        disposition: 'included',
      };

      if (!identified.definition) {
        identified.disposition = 'missing_evidence';
        identified.reason = 'Empty definition cell.';
        candidates.push(identified);
        continue;
      }

      if (fiction) {
        identified.disposition = 'rejected_fiction';
        identified.reason = 'In-world / fiction terminology — not MMG business glossary.';
        candidates.push(identified);
        continue;
      }

      if (acronyms) {
        // Entity resolution: fold acronym rows into existing terms when possible.
        const expandNorm = normalizeTerm(identified.definition.split(/[.(]/)[0] ?? identified.definition);
        let merged = false;
        for (const [norm, existing] of byNorm) {
          if (norm === normalizeTerm(identified.term) || existing.term === identified.definition.split('.')[0]?.trim()) {
            existing.aliases = [...new Set([...(existing.aliases ?? []), identified.term])];
            existing.ambiguity = [existing.ambiguity, `Do not confuse: ${row.see ?? identified.definition}`]
              .filter(Boolean)
              .join(' ');
            identified.disposition = 'merged';
            identified.mergedIntoId = existing.stableId;
            identified.reason = `Merged acronym into ${existing.term}.`;
            candidates.push(identified);
            merged = true;
            break;
          }
          if (expandNorm && norm.includes(expandNorm.slice(0, 12))) {
            existing.aliases = [...new Set([...(existing.aliases ?? []), identified.term])];
            existing.ambiguity = [existing.ambiguity, row.see ? `Do not confuse with: ${row.see}` : undefined]
              .filter(Boolean)
              .join(' ');
            identified.disposition = 'merged';
            identified.mergedIntoId = existing.stableId;
            identified.reason = `Merged acronym row into ${existing.term}.`;
            candidates.push(identified);
            merged = true;
            break;
          }
        }
        if (!merged) {
          identified.disposition = 'ambiguous';
          identified.reason = 'Acronym row without a clear out-of-world primary entry.';
          identified.stableId = slugId(identified.term);
          candidates.push(identified);
          byNorm.set(normalizeTerm(identified.term), identified);
        }
        continue;
      }

      const norm = normalizeTerm(identified.term);
      const prior = byNorm.get(norm);
      if (prior) {
        identified.disposition = 'merged';
        identified.mergedIntoId = prior.stableId;
        identified.reason = 'Duplicate term after normalization.';
        if (prior.definition !== identified.definition) {
          prior.disposition = 'needs_owner_review';
          prior.ambiguity = [prior.ambiguity, `Conflicting definition from section “${table.section}”.`]
            .filter(Boolean)
            .join(' ');
          prior.reason = 'Conflicting definitions across glossary sections.';
        }
        candidates.push(identified);
        continue;
      }

      // Conflict / ambiguity cues in seed wording
      if (/not (a |an )?(published|canonical|statute|second system)/i.test(identified.definition)
        || /do not confuse|retired name|not executed/i.test(identified.definition)) {
        identified.disposition = 'needs_owner_review';
        identified.ambiguity = 'Seed marks caution, retirement, or non-canonical status.';
      }

      if (/^\|/.test(identified.term) || identified.term.length < 2) {
        identified.disposition = 'rejected_incidental';
        identified.reason = 'Incidental or malformed table cell.';
        candidates.push(identified);
        continue;
      }

      identified.stableId = slugId(identified.term);
      const aliases = productAliases[identified.term];
      if (aliases) identified.aliases = aliases;
      // DSP acronym row often appears as full name in primary table
      if (/^disclosure-stable prediction$/i.test(identified.term)) {
        identified.aliases = [...new Set([...(identified.aliases ?? []), 'DSP'])];
        identified.stableId = 'mmg.glossary.dsp';
      }
      if (/^agency depth$/i.test(identified.term)) identified.stableId = 'mmg.glossary.agency-depth';
      if (/^effective agency$/i.test(identified.term)) identified.stableId = 'mmg.glossary.effective-agency';
      if (/^process sovereignty$/i.test(identified.term)) identified.stableId = 'mmg.glossary.process-sovereignty';
      if (/^unpredictability horizon$/i.test(identified.term)) identified.stableId = 'mmg.glossary.unpredictability-horizon';
      if (/^gardener/i.test(identified.term)) identified.stableId = 'mmg.glossary.gardeners-calculus';
      if (/^right to remain/i.test(identified.term)) identified.stableId = 'mmg.glossary.right-to-remain-incomputable';
      if (/^state beneath surface$/i.test(identified.term)) identified.stableId = 'mmg.glossary.state-beneath-surface';
      if (/^narrative state model$/i.test(identified.term)) identified.stableId = 'mmg.glossary.narrative-state-model';
      if (/^soe world editor$/i.test(identified.term)) identified.stableId = 'mmg.glossary.soe-world-editor';
      if (/^lsm studio$/i.test(identified.term)) identified.stableId = 'mmg.glossary.lsm-studio';
      if (/^ai-support/i.test(identified.term)) identified.stableId = 'mmg.glossary.ai-support';
      if (/^codex totalis$/i.test(identified.term)) identified.stableId = 'mmg.glossary.codex-totalis';
      if (/^codex liminalis$/i.test(identified.term)) identified.stableId = 'mmg.glossary.codex-liminalis';
      if (/^ontological harm$/i.test(identified.term)) identified.stableId = 'mmg.glossary.ontological-harm';
      if (/^compassionate logic$/i.test(identified.term)) identified.stableId = 'mmg.glossary.compassionate-logic';
      if (/^protocol 42$/i.test(identified.term)) identified.stableId = 'mmg.glossary.protocol-42';
      if (/^stratum echo$/i.test(identified.term)) identified.stableId = 'mmg.glossary.stratum-echo';

      if (identified.disposition === 'included' || identified.disposition === 'needs_owner_review') {
        byNorm.set(norm, identified);
      }
      candidates.push(identified);
    }
  }

  const terms: GlossaryTerm[] = [];
  for (const candidate of byNorm.values()) {
    if (candidate.disposition !== 'included' && candidate.disposition !== 'needs_owner_review' && candidate.disposition !== 'ambiguous') {
      continue;
    }
    if (!candidate.stableId || !candidate.definition) continue;
    // Ambiguous acronym-only rows without a real definition stay out of published terms
    if (candidate.disposition === 'ambiguous' && isAcronymSection(candidate.section)) continue;

    terms.push({
      id: candidate.stableId,
      term: candidate.term,
      ...(candidate.aliases?.length ? { aliases: candidate.aliases } : {}),
      definition: candidate.definition,
      ...(candidate.see ? { see: candidate.see } : {}),
      ...(candidate.ambiguity ? { ambiguity: candidate.ambiguity } : {}),
      ...(candidate.disposition === 'needs_owner_review'
        ? { context: 'Seed marks this as cautionary or non-canonical — treat as advisory until reviewed.' }
        : {}),
    });
  }

  const count = (d: ExtractionDisposition) => candidates.filter((c) => c.disposition === d).length;

  return {
    sourcePath,
    sourceHash,
    sourceAvailable: true,
    businessId,
    generatedAt: now,
    identified: candidates.length,
    included: terms.filter((t) => !candidates.find((c) => c.stableId === t.id && c.disposition === 'needs_owner_review')).length,
    merged: count('merged'),
    rejected: count('rejected_fiction') + count('rejected_incidental'),
    ambiguous: count('ambiguous'),
    missingEvidence: count('missing_evidence'),
    needsOwnerReview: count('needs_owner_review'),
    candidates,
    terms,
  };
}

export function formatExtractionReportMarkdown(report: GlossaryExtractionReport): string {
  const lines = [
    '# Glossary extraction report',
    '',
    `- Business: ${report.businessId}`,
    `- Source: \`${report.sourcePath}\``,
    `- Source available: ${report.sourceAvailable}`,
    `- Source hash: \`${report.sourceHash.slice(0, 12)}\``,
    `- Generated: ${report.generatedAt}`,
    '',
    '## Counts',
    '',
    `| Metric | Count |`,
    `|---|---:|`,
    `| Identified | ${report.identified} |`,
    `| Included (published terms) | ${report.terms.length} |`,
    `| Merged | ${report.merged} |`,
    `| Rejected | ${report.rejected} |`,
    `| Ambiguous | ${report.ambiguous} |`,
    `| Missing evidence | ${report.missingEvidence} |`,
    `| Needs owner review | ${report.needsOwnerReview} |`,
    '',
    '## Disposition detail',
    '',
  ];
  for (const c of report.candidates) {
    lines.push(
      `- **${c.term}** — ${c.disposition}`
        + (c.stableId ? ` (\`${c.stableId}\`)` : '')
        + (c.mergedIntoId ? ` → ${c.mergedIntoId}` : '')
        + (c.reason ? `: ${c.reason}` : ''),
    );
  }
  lines.push('', '## Publication rule', '', 'Do not publish unsupported definitions as verified. Context Seed remains authority.', '');
  return lines.join('\n');
}
