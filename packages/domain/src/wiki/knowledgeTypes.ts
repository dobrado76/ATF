/**
 * Semantic knowledge entry types for wiki Markdown (Iteration 47 Part B).
 * Extends existing page frontmatter — does not replace Context Seeds, Skills Bank, or Capability Packages.
 * Skills of type `skill` may document or link a Skills Bank id; executable skill text stays under workforce/skills.
 */

export const KNOWLEDGE_ENTRY_TYPES = [
  'glossary',
  'procedure',
  'standard',
  'pattern',
  'decision',
  'lesson',
  'reference',
  'skill',
] as const;

export type KnowledgeEntryType = (typeof KNOWLEDGE_ENTRY_TYPES)[number];

/** Content lifecycle — distinct from binding strength and from interface verification. */
export const KNOWLEDGE_STATUSES = [
  'draft',
  'proposed',
  'under_review',
  'approved',
  'deprecated',
  'superseded',
  'archived',
] as const;

export type KnowledgeStatus = (typeof KNOWLEDGE_STATUSES)[number];

/**
 * Binding strength for how agents apply the entry.
 * An approved pattern remains advisory unless marked mandatory.
 * Aligns with seed authority credibility only loosely — provenance is separate.
 */
export const KNOWLEDGE_AUTHORITIES = ['advisory', 'mandatory'] as const;

export type KnowledgeAuthority = (typeof KNOWLEDGE_AUTHORITIES)[number];

export const KNOWLEDGE_RELATION_TYPES = [
  'defines',
  'implements',
  'requires',
  'constrains',
  'uses',
  'alternatives',
  'contradicts',
  'supersedes',
  'related_to',
  'demonstrated_by',
  'validated_by',
  'applicable_to',
] as const;

export type KnowledgeRelationType = (typeof KNOWLEDGE_RELATION_TYPES)[number];

export const KNOWLEDGE_PROVENANCE_KINDS = [
  'business_context_seed',
  'repository_documentation',
  'technical_reference',
  'human_authored',
  'ai_generated_draft',
  'verified_implementation',
  'architecture_decision',
  'incident_review',
  'benchmark_or_test',
] as const;

export type KnowledgeProvenanceKind = (typeof KNOWLEDGE_PROVENANCE_KINDS)[number];

export type KnowledgeRelation = {
  type: KnowledgeRelationType;
  id: string;
};

export type KnowledgeProvenance = {
  kind: KnowledgeProvenanceKind;
  note?: string;
  verified: boolean;
};

/**
 * Legacy aliases for foundation types.
 * Note: `type: architecture` is a product-guide marker (see lint isProductGuide) — not a foundation type.
 */
const LEGACY_TYPE_ALIASES: Record<string, KnowledgeEntryType> = {
  concept: 'glossary',
  term: 'glossary',
  process: 'procedure',
  adr: 'decision',
};

export function parseKnowledgeType(value: unknown): KnowledgeEntryType | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const raw = value.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if ((KNOWLEDGE_ENTRY_TYPES as readonly string[]).includes(raw)) return raw as KnowledgeEntryType;
  const alias = LEGACY_TYPE_ALIASES[raw] ?? LEGACY_TYPE_ALIASES[value.trim().toLowerCase()];
  return alias;
}

export function parseKnowledgeStatus(value: unknown): KnowledgeStatus | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const raw = value.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if ((KNOWLEDGE_STATUSES as readonly string[]).includes(raw)) return raw as KnowledgeStatus;
  // Common synonyms already seen in vaults / seeds
  if (raw === 'active' || raw === 'published' || raw === 'verified') return 'approved';
  if (raw === 'review' || raw === 'in_review') return 'under_review';
  if (raw === 'obsolete') return 'deprecated';
  return undefined;
}

export function parseKnowledgeAuthority(value: unknown): KnowledgeAuthority | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const raw = value.trim().toLowerCase();
  if (raw === 'advisory' || raw === 'optional' || raw === 'guidance') return 'advisory';
  if (raw === 'mandatory' || raw === 'required' || raw === 'binding') return 'mandatory';
  return undefined;
}

export function parseKnowledgeRelations(value: unknown): KnowledgeRelation[] {
  if (!Array.isArray(value)) return [];
  const out: KnowledgeRelation[] = [];
  for (const item of value) {
    if (typeof item === 'string' && item.trim()) {
      out.push({ type: 'related_to', id: item.trim() });
      continue;
    }
    if (!item || typeof item !== 'object') continue;
    const row = item as { type?: unknown; id?: unknown; target?: unknown };
    const id = typeof row.id === 'string' && row.id.trim()
      ? row.id.trim()
      : typeof row.target === 'string' && row.target.trim()
        ? row.target.trim()
        : '';
    if (!id) continue;
    const typeRaw = typeof row.type === 'string' ? row.type.trim().toLowerCase().replace(/[\s-]+/g, '_') : 'related_to';
    const type = (KNOWLEDGE_RELATION_TYPES as readonly string[]).includes(typeRaw)
      ? typeRaw as KnowledgeRelationType
      : 'related_to';
    out.push({ type, id });
  }
  return out;
}

export function parseKnowledgeProvenance(value: unknown): KnowledgeProvenance[] {
  if (!Array.isArray(value)) return [];
  const out: KnowledgeProvenance[] = [];
  for (const item of value) {
    if (typeof item === 'string' && item.trim()) {
      const kind = normalizeProvenanceKind(item);
      if (kind) out.push({ kind, verified: kind !== 'ai_generated_draft' });
      continue;
    }
    if (!item || typeof item !== 'object') continue;
    const row = item as { kind?: unknown; note?: unknown; verified?: unknown };
    const kind = normalizeProvenanceKind(row.kind);
    if (!kind) continue;
    out.push({
      kind,
      note: typeof row.note === 'string' && row.note.trim() ? row.note.trim() : undefined,
      verified: typeof row.verified === 'boolean' ? row.verified : kind !== 'ai_generated_draft',
    });
  }
  return out;
}

function normalizeProvenanceKind(value: unknown): KnowledgeProvenanceKind | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const raw = value.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if ((KNOWLEDGE_PROVENANCE_KINDS as readonly string[]).includes(raw)) return raw as KnowledgeProvenanceKind;
  const aliases: Record<string, KnowledgeProvenanceKind> = {
    context_seed: 'business_context_seed',
    seed: 'business_context_seed',
    docs: 'repository_documentation',
    documentation: 'repository_documentation',
    human: 'human_authored',
    ai: 'ai_generated_draft',
    ai_draft: 'ai_generated_draft',
    adr: 'architecture_decision',
    incident: 'incident_review',
    test: 'benchmark_or_test',
    benchmark: 'benchmark_or_test',
  };
  return aliases[raw];
}

export type KnowledgeMetadataFinding = {
  severity: 'warning' | 'error';
  code:
    | 'missing-id'
    | 'missing-required-metadata'
    | 'unknown-type'
    | 'unknown-status'
    | 'unknown-authority'
    | 'invalid-relation'
    | 'broken-relation'
    | 'deprecated-reference'
    | 'invalid-status-transition'
    | 'skill-without-skill-id'
    | 'mandatory-non-standard'
    | 'unverified-ai-as-fact'
    | 'duplicate-id';
  message: string;
};

/**
 * Validate foundation metadata on a parsed page.
 * Pages without `type` are ordinary wiki notes — no foundation rules apply.
 */
export function validateKnowledgeMetadata(input: {
  relativePath: string;
  id: string;
  title?: string;
  knowledgeType?: KnowledgeEntryType;
  /** Raw frontmatter `type` when present but unrecognised. */
  rawType?: unknown;
  status?: string;
  parsedStatus?: KnowledgeStatus;
  /** Previous status when a transition is being checked. */
  previousStatus?: KnowledgeStatus;
  authority?: KnowledgeAuthority;
  rawAuthority?: unknown;
  skillId?: string;
  provenance: readonly KnowledgeProvenance[];
  rawRelations?: unknown;
  relations?: readonly KnowledgeRelation[];
  /** Map of stable id → knowledge status for relation targets. */
  idStatus?: ReadonlyMap<string, KnowledgeStatus | undefined>;
  /** Other page paths that claim the same stable id (excluding this page). */
  duplicatePaths?: readonly string[];
}): KnowledgeMetadataFinding[] {
  const findings: KnowledgeMetadataFinding[] = [];
  const hasFoundationHint = input.knowledgeType !== undefined
    || (typeof input.rawType === 'string' && input.rawType.trim().length > 0)
    || input.authority !== undefined
    || (typeof input.rawAuthority === 'string' && input.rawAuthority.trim().length > 0)
    || input.provenance.length > 0;

  if (!hasFoundationHint) return findings;

  if (!input.id.trim() || input.id === input.relativePath) {
    findings.push({
      severity: 'error',
      code: 'missing-id',
      message: 'Foundation knowledge pages need a stable id in frontmatter, not only a file path.',
    });
  }

  if (input.knowledgeType && (!input.title || !input.title.trim())) {
    findings.push({
      severity: 'error',
      code: 'missing-required-metadata',
      message: 'Foundation knowledge pages require a title.',
    });
  }

  if (input.knowledgeType && !input.parsedStatus) {
    findings.push({
      severity: 'error',
      code: 'missing-required-metadata',
      message: 'Foundation knowledge pages require a valid status.',
    });
  }

  if (typeof input.rawType === 'string' && input.rawType.trim() && !input.knowledgeType) {
    findings.push({
      severity: 'error',
      code: 'unknown-type',
      message: `Unknown knowledge type “${input.rawType}”. Use glossary, procedure, standard, pattern, decision, lesson, reference, or skill.`,
    });
  }

  if (typeof input.status === 'string' && input.status.trim() && !input.parsedStatus) {
    findings.push({
      severity: 'warning',
      code: 'unknown-status',
      message: `Unrecognised status “${input.status}”. Prefer draft, proposed, under_review, approved, deprecated, superseded, or archived.`,
    });
  }

  if (input.previousStatus && input.parsedStatus && !isValidKnowledgeStatusTransition(input.previousStatus, input.parsedStatus)) {
    findings.push({
      severity: 'error',
      code: 'invalid-status-transition',
      message: `Status cannot move from ${input.previousStatus} to ${input.parsedStatus}.`,
    });
  }

  if (typeof input.rawAuthority === 'string' && input.rawAuthority.trim() && !input.authority) {
    findings.push({
      severity: 'warning',
      code: 'unknown-authority',
      message: `Unrecognised authority “${input.rawAuthority}”. Use advisory or mandatory.`,
    });
  }

  for (const rel of parseRawRelationTypes(input.rawRelations)) {
    if (!rel.known) {
      findings.push({
        severity: 'error',
        code: 'invalid-relation',
        message: `Unknown relationship type “${rel.rawType}”.`,
      });
    }
  }

  if (input.idStatus) {
    for (const rel of input.relations ?? []) {
      if (!input.idStatus.has(rel.id)) {
        findings.push({
          severity: 'warning',
          code: 'broken-relation',
          message: `Related id “${rel.id}” is not present in the vault.`,
        });
        continue;
      }
      const targetStatus = input.idStatus.get(rel.id);
      if (targetStatus === 'deprecated' || targetStatus === 'superseded' || targetStatus === 'archived') {
        findings.push({
          severity: 'warning',
          code: 'deprecated-reference',
          message: `Related id “${rel.id}” is ${targetStatus}. Prefer a current successor.`,
        });
      }
    }
  }

  if (input.knowledgeType === 'skill' && !input.skillId?.trim()) {
    findings.push({
      severity: 'error',
      code: 'skill-without-skill-id',
      message: 'A skill knowledge page must set skillId to a Skills Bank id. Markdown alone is not executable capability.',
    });
  }

  if (input.authority === 'mandatory' && input.knowledgeType && input.knowledgeType !== 'standard' && input.knowledgeType !== 'procedure') {
    findings.push({
      severity: 'warning',
      code: 'mandatory-non-standard',
      message: 'Mandatory authority is for standards or procedures. Patterns, decisions, and lessons stay advisory unless they are standards.',
    });
  }

  for (const entry of input.provenance) {
    if (entry.kind === 'ai_generated_draft' && entry.verified) {
      findings.push({
        severity: 'warning',
        code: 'unverified-ai-as-fact',
        message: 'AI-generated drafts must not be marked verified without human review.',
      });
    }
  }

  if (input.duplicatePaths && input.duplicatePaths.length > 0) {
    findings.push({
      severity: 'error',
      code: 'duplicate-id',
      message: `Stable id “${input.id}” is also used by ${input.duplicatePaths.join(', ')}.`,
    });
  }

  return findings;
}

export function defaultAuthorityForType(type: KnowledgeEntryType): KnowledgeAuthority {
  return type === 'standard' || type === 'procedure' ? 'mandatory' : 'advisory';
}

/** Allowed content-status transitions. Unknown from→to is invalid. */
const STATUS_TRANSITIONS: Record<KnowledgeStatus, readonly KnowledgeStatus[]> = {
  draft: ['proposed', 'under_review', 'archived'],
  proposed: ['draft', 'under_review', 'archived'],
  under_review: ['draft', 'proposed', 'approved', 'archived'],
  approved: ['deprecated', 'superseded', 'archived'],
  deprecated: ['archived', 'approved'],
  superseded: ['archived'],
  archived: [],
};

export function isValidKnowledgeStatusTransition(from: KnowledgeStatus, to: KnowledgeStatus): boolean {
  if (from === to) return true;
  return STATUS_TRANSITIONS[from]?.includes(to) === true;
}

export function parseRawRelationTypes(value: unknown): Array<{ rawType: string; id: string; known: boolean }> {
  if (!Array.isArray(value)) return [];
  const out: Array<{ rawType: string; id: string; known: boolean }> = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const row = item as { type?: unknown; id?: unknown; target?: unknown };
    const id = typeof row.id === 'string' && row.id.trim()
      ? row.id.trim()
      : typeof row.target === 'string' && row.target.trim()
        ? row.target.trim()
        : '';
    if (!id || typeof row.type !== 'string' || !row.type.trim()) continue;
    const rawType = row.type.trim();
    const normalised = rawType.toLowerCase().replace(/[\s-]+/g, '_');
    out.push({
      rawType,
      id,
      known: (KNOWLEDGE_RELATION_TYPES as readonly string[]).includes(normalised),
    });
  }
  return out;
}
