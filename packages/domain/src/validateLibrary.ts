import fs from 'node:fs';
import path from 'node:path';
import { validateRecord } from './validateRecord.js';
import type { ValidationFinding, ValidationResult } from './findings.js';

const MANIFEST_NAMES = new Set([
  'mmg.json',
  'company.json',
  'ip.json',
  'asset.json',
  'campaign.json',
  'project.json',
]);

/** True for entity/manifest JSON that belongs in the active library index. */
export function isCanonicalJsonFile(filePath: string): boolean {
  const base = path.basename(filePath);
  if (!base.endsWith('.json')) return false;
  if (base.startsWith('.')) return false;
  if (filePath.includes(`${path.sep}.generated${path.sep}`)) return false;
  if (MANIFEST_NAMES.has(base)) return true;
  if (isWorkforceStoreFile(filePath)) return false;
  if (isBlogLibraryFile(filePath)) return true;
  if (isSoeLibraryFile(filePath)) return true;
  return /^MMG-[A-Z]+-[0-9A-HJKMNP-TV-Z]{26}\.json$/i.test(base);
}

/** Workforce stores keep their own schema-tagged records under MMG-style ids; they are not library entities. */
export const WORKFORCE_STORE_DIRS: ReadonlySet<string> = new Set([
  'assumptions',
  'attention',
  'backups',
  'capability-graph',
  'capability-packages',
  'capability-runs',
  'decisions',
  'improvement-cycles',
  'model-evaluations',
  'model-usage',
  'planning-proposals',
  'planning-reviews',
  'organisational-learning',
  'preferences',
  'product-evolution',
  'strategic-scenarios',
  'intelligence-spine',
  'constitution',
  'organisational-metacognition',
  'research-innovation',
  'creative-production',
  'resource-economics',
  'strategic-opportunities',
  'institutional-evolution',
  'human-attention',
  'causal-experimentation',
  'external-world-awareness',
  'institutional-resilience',
  'autonomy-lab',
  'benchmark-suite',
  'competency-readiness',
  'chat-attachments',
  'computer-use',
  'notebooklm',
  'media-production',
  'meeting-room',
  'jarvis',
  'application-studio',
  'scenario-laboratory',
  'external-collaboration',
  'memory-explorer',
  'executive-command',
  'email-intelligence',
  'business-operations',
  'editorial',
  'advanced-operations',
  'pasd-escalations',
  'hitl',
  'news-intelligence',
  'news-folio',
  'channel-intelligence',
  'marketing-campaign-engine',
  'work-specifications',
  'deliverables',
  'review-board',
  'personalities',
]);

function isWorkforceStoreFile(filePath: string): boolean {
  const parts = filePath.split(/[\\/]/);
  const workforce = parts.lastIndexOf('workforce');
  return workforce >= 0 && workforce < parts.length - 2 && WORKFORCE_STORE_DIRS.has(parts[workforce + 1]!);
}

/** `soes/{slug}.json` is the SOE record. Dataset and asset files under that folder stay out of the library index. */
function isSoeLibraryFile(filePath: string): boolean {
  const parts = filePath.split(path.sep);
  const soes = parts.lastIndexOf('soes');
  return soes === parts.length - 2 && parts[soes + 1]?.endsWith('.json') === true;
}

/** `blogs/{slug}.json` and `blogs/{slug}/{article-slug}.json` are canonical even without an MMG id in the filename. */
function isBlogLibraryFile(filePath: string): boolean {
  const parts = filePath.split(path.sep);
  const blogs = parts.lastIndexOf('blogs');
  return blogs === parts.length - 2 || blogs === parts.length - 3;
}

export function walkCanonicalJsonFiles(root: string): string[] {
  const results: string[] = [];
  const workforceRoot = path.resolve(root, 'workforce');

  function walk(dir: string): void {
    if (!fs.existsSync(dir)) return;
    const isWorkforceRoot = path.resolve(dir) === workforceRoot;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (
          entry.name === 'node_modules' ||
          entry.name === '.git' ||
          entry.name === '.generated' ||
          entry.name === 'archive' ||
          entry.name === '.trash' ||
          entry.name === '.mcc-local'
        ) {
          continue;
        }
        if (isWorkforceRoot && WORKFORCE_STORE_DIRS.has(entry.name)) continue;
        walk(full);
      } else if (entry.isFile() && isCanonicalJsonFile(full)) {
        results.push(full);
      }
    }
  }

  walk(root);
  return results.sort();
}

export function validateLibrary(root: string): ValidationResult {
  const findings: ValidationFinding[] = [];
  const manifest = path.join(root, 'mmg.json');

  if (!fs.existsSync(manifest)) {
    findings.push({
      severity: 'critical',
      code: 'missing_manifest',
      message: 'mmg.json not found — path is not a valid library root',
      path: root,
    });
    return { ok: false, findings };
  }

  const ids = new Map<string, string>();

  for (const file of walkCanonicalJsonFiles(root)) {
    let raw: string;
    try {
      raw = fs.readFileSync(file, 'utf8');
    } catch (err) {
      findings.push({
        severity: 'error',
        code: 'unreadable',
        message: `Cannot read file: ${String(err)}`,
        path: file,
      });
      continue;
    }

    let record: unknown;
    try {
      record = JSON.parse(raw);
    } catch {
      findings.push({
        severity: 'critical',
        code: 'malformed_json',
        message: 'Malformed JSON — file preserved without rewrite',
        path: file,
      });
      continue;
    }

    const result = validateRecord(record, file);
    findings.push(...result.findings);

    const id = (record as { id?: string }).id;
    if (id) {
      const prior = ids.get(id);
      if (prior) {
        findings.push({
          severity: 'critical',
          code: 'duplicate_id',
          message: `Duplicate ID ${id} also found in ${prior}`,
          path: file,
          entityId: id,
        });
      } else {
        ids.set(id, file);
      }
    }
  }

  const blocking = findings.some((f) => f.severity === 'error' || f.severity === 'critical');
  return { ok: !blocking, findings };
}
