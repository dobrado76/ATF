import fs from 'node:fs';
import path from 'node:path';
import AjvModule from 'ajv/dist/2020.js';
import addFormatsModule from 'ajv-formats';
import type { ValidationFinding, ValidationResult } from './findings.js';
import { resolveSchemasRoot } from './schemasPath.js';

const Ajv2020 = (AjvModule as unknown as { default?: typeof AjvModule }).default ?? AjvModule;
const addFormats =
  (addFormatsModule as unknown as { default?: typeof addFormatsModule }).default ??
  addFormatsModule;

const schemasRoot = resolveSchemasRoot();

const ENTITY_SCHEMA_FILES: Record<string, string> = {
  library: 'entities/library.schema.json',
  company: 'entities/company.schema.json',
  ip: 'entities/ip.schema.json',
  asset: 'entities/asset.schema.json',
  source: 'entities/source.schema.json',
  publication: 'entities/publication.schema.json',
  promotion: 'entities/promotion.schema.json',
  marketing_idea: 'entities/marketing_idea.schema.json',
  marketing_profile: 'entities/marketing_profile.schema.json',
  project: 'entities/project.schema.json',
  sprint: 'entities/sprint.schema.json',
  task: 'entities/task.schema.json',
  campaign: 'entities/campaign.schema.json',
  relationship: 'entities/relationship.schema.json',
  external_reference: 'entities/external-reference.schema.json',
  job_request: 'entities/job-request.schema.json',
  provider: 'entities/provider.schema.json',
  job_proposal: 'entities/job-proposal.schema.json',
  engagement: 'entities/engagement.schema.json',
  milestone: 'entities/milestone.schema.json',
  submission: 'entities/submission.schema.json',
  review: 'entities/review.schema.json',
  revision: 'entities/revision.schema.json',
  payment: 'entities/payment.schema.json',
  rights: 'entities/rights.schema.json',
  metric_definition: 'entities/metric-definition.schema.json',
  metric_observation: 'entities/metric-observation.schema.json',
  organisation: 'entities/organisation.schema.json',
  contact: 'entities/contact.schema.json',
  decision: 'entities/decision.schema.json',
  version: 'entities/version.schema.json',
  release: 'entities/release.schema.json',
  distribution: 'entities/distribution.schema.json',
  report: 'entities/report.schema.json',
  import_session: 'entities/import-session.schema.json',
  journal_article: 'entities/journal_article.schema.json',
  blog: 'entities/blog.schema.json',
  soe: 'entities/soe.schema.json',
  org_unit: 'entities/org_unit.schema.json',
  position: 'entities/position.schema.json',
  employee: 'entities/employee.schema.json',
  assignment_team: 'entities/assignment_team.schema.json',
  workforce_proposal: 'entities/workforce_proposal.schema.json',
  workforce_plan: 'entities/workforce_plan.schema.json',
  workforce_execution: 'entities/workforce_execution.schema.json',
  workforce_event: 'entities/workforce_event.schema.json',
  budget_policy: 'entities/budget_policy.schema.json',
  capability_gap: 'entities/capability_gap.schema.json',
  agent_intent: 'entities/agent_intent.schema.json',
};

const EXTRA_SCHEMA_FILES = [
  'knowledge/config.schema.json',
  'knowledge/page-state.schema.json',
  'workforce/skill-record.schema.json',
] as const;

/** Schema files read while the validator is created. A packaged app must ship every one of these. */
export const STARTUP_SCHEMA_FILES = [
  'common/entity-id.schema.json',
  'common/asset-link.schema.json',
  'common/documents-catalogue.schema.json',
  ...Object.values(ENTITY_SCHEMA_FILES),
  ...EXTRA_SCHEMA_FILES,
];

const ENTITY_ID_REF = 'mmg://schemas/common/entity-id';
const ASSET_LINK_REF = 'mmg://schemas/common/asset-link';

/**
 * Rewrite relative common-schema $refs to registered ids (any depth).
 */
function rewriteCommonRefs(node: unknown): void {
  if (Array.isArray(node)) {
    for (const item of node) rewriteCommonRefs(item);
    return;
  }
  if (!node || typeof node !== 'object') return;
  const obj = node as Record<string, unknown>;
  const ref = obj.$ref;
  if (typeof ref === 'string') {
    if (ref.includes('common/entity-id')) obj.$ref = ENTITY_ID_REF;
    if (ref.includes('common/asset-link')) obj.$ref = ASSET_LINK_REF;
  }
  for (const value of Object.values(obj)) rewriteCommonRefs(value);
}

function createAjv() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ajv = new (Ajv2020 as any)({
    allErrors: true,
    strict: false,
    validateSchema: false,
  });
  (addFormats as unknown as (instance: unknown) => void)(ajv);

  const entityIdSchema = JSON.parse(
    fs.readFileSync(path.join(schemasRoot, 'common/entity-id.schema.json'), 'utf8'),
  );
  ajv.addSchema(entityIdSchema);

  const assetLinkSchema = JSON.parse(
    fs.readFileSync(path.join(schemasRoot, 'common/asset-link.schema.json'), 'utf8'),
  );
  ajv.addSchema(assetLinkSchema);

  const documentsCatalogueSchema = JSON.parse(
    fs.readFileSync(path.join(schemasRoot, 'common/documents-catalogue.schema.json'), 'utf8'),
  ) as Record<string, unknown>;
  rewriteCommonRefs(documentsCatalogueSchema);
  ajv.addSchema(documentsCatalogueSchema);

  for (const rel of Object.values(ENTITY_SCHEMA_FILES)) {
    const schema = JSON.parse(fs.readFileSync(path.join(schemasRoot, rel), 'utf8')) as Record<
      string,
      unknown
    >;
    rewriteCommonRefs(schema);
    ajv.addSchema(schema);
  }

  for (const rel of EXTRA_SCHEMA_FILES) {
    ajv.addSchema(JSON.parse(fs.readFileSync(path.join(schemasRoot, rel), 'utf8')));
  }

  return ajv;
}

const ajv = createAjv();

function pushFinding(
  findings: ValidationFinding[],
  finding: ValidationFinding,
): void {
  findings.push(finding);
}

export function validateRecord(record: unknown, filePath?: string): ValidationResult {
  const findings: ValidationFinding[] = [];

  if (!record || typeof record !== 'object') {
    pushFinding(findings, {
      severity: 'critical',
      code: 'not_object',
      message: 'Record is not a JSON object',
      ...(filePath ? { path: filePath } : {}),
    });
    return { ok: false, findings };
  }

  const entityType = (record as { entityType?: string }).entityType;
  if (!entityType || !(entityType in ENTITY_SCHEMA_FILES)) {
    pushFinding(findings, {
      severity: 'error',
      code: 'unknown_entity_type',
      message: `Unknown or missing entityType: ${String(entityType)}`,
      ...(filePath ? { path: filePath } : {}),
    });
    return { ok: false, findings };
  }

  const schemaId = `mmg://schemas/${entityType === 'external_reference' ? 'external-reference' : entityType}/1.0.0`;
  const validate = ajv.getSchema(schemaId);
  if (!validate) {
    pushFinding(findings, {
      severity: 'critical',
      code: 'schema_missing',
      message: `Schema not loaded: ${schemaId}`,
      ...(filePath ? { path: filePath } : {}),
    });
    return { ok: false, findings };
  }

  const ok = validate(record) as boolean;
  if (!ok && validate.errors) {
    for (const err of validate.errors) {
      const entityId = (record as { id?: string }).id;
      pushFinding(findings, {
        severity: 'error',
        code: err.keyword ?? 'schema',
        message: `${err.instancePath || '/'} ${err.message ?? 'invalid'}`.trim(),
        ...(filePath ? { path: filePath } : {}),
        ...(entityId ? { entityId } : {}),
      });
    }
  }

  return { ok: findings.length === 0, findings };
}

const DOCUMENTS_CATALOGUE_SCHEMA_ID = 'mmg://schemas/documents-catalogue/2.0.0';

/** Validate library documents/catalogue.json against its schema. */
export function validateDocumentsCatalogue(catalogue: unknown, filePath?: string): ValidationResult {
  const findings: ValidationFinding[] = [];
  if (!catalogue || typeof catalogue !== 'object') {
    pushFinding(findings, {
      severity: 'critical',
      code: 'not_object',
      message: 'Documents catalogue is not a JSON object',
      ...(filePath ? { path: filePath } : {}),
    });
    return { ok: false, findings };
  }

  const validate = ajv.getSchema(DOCUMENTS_CATALOGUE_SCHEMA_ID);
  if (!validate) {
    pushFinding(findings, {
      severity: 'critical',
      code: 'schema_missing',
      message: `Schema not loaded: ${DOCUMENTS_CATALOGUE_SCHEMA_ID}`,
      ...(filePath ? { path: filePath } : {}),
    });
    return { ok: false, findings };
  }

  const ok = validate(catalogue) as boolean;
  if (!ok && validate.errors) {
    for (const err of validate.errors) {
      pushFinding(findings, {
        severity: 'error',
        code: err.keyword ?? 'schema',
        message: `${err.instancePath || '/'} ${err.message ?? 'invalid'}`.trim(),
        ...(filePath ? { path: filePath } : {}),
      });
    }
  }

  return { ok: findings.length === 0, findings };
}

function validateSchema(schemaId: string, value: unknown, filePath?: string): ValidationResult {
  const findings: ValidationFinding[] = [];
  const validate = ajv.getSchema(schemaId);
  if (!validate) {
    pushFinding(findings, {
      severity: 'critical',
      code: 'schema_missing',
      message: `Schema not loaded: ${schemaId}`,
      ...(filePath ? { path: filePath } : {}),
    });
    return { ok: false, findings };
  }
  const ok = validate(value) as boolean;
  if (!ok && validate.errors) {
    for (const err of validate.errors) {
      pushFinding(findings, {
        severity: 'error',
        code: err.keyword ?? 'schema',
        message: `${err.instancePath || '/'} ${err.message ?? 'invalid'}`.trim(),
        ...(filePath ? { path: filePath } : {}),
      });
    }
  }
  return { ok: findings.length === 0, findings };
}

export function validateKnowledgeConfig(value: unknown, filePath?: string): ValidationResult {
  return validateSchema('mmg://schemas/knowledge-config/1.0.0', value, filePath);
}

export function validatePageState(value: unknown, filePath?: string): ValidationResult {
  return validateSchema('mmg://schemas/knowledge-page-state/1.0.0', value, filePath);
}

export function validateSkillRecord(value: unknown, filePath?: string): ValidationResult {
  return validateSchema('mmg://schemas/skill-record/1.0.0', value, filePath);
}
