import { fingerprintMccDocumentPayload } from './fingerprint.js';
import type { DocumentAdsCategoryPolicy } from './types.js';
import {
  MCC_DOCUMENT_ADS_FORMAT,
  MCC_DOCUMENT_ADS_VERSION,
  type EligibleDocumentFile,
  type MccDocumentAdsPayload,
  type MccMfeFieldKey,
  type MetadataProvenanceKind,
} from './types.js';

export type BuildDocumentAdsInput = {
  file: EligibleDocumentFile;
  /** Optional enrichment from canonical MCC records (never invent authoritative states). */
  enrichment?: {
    description?: string;
    summary?: string;
    keywords?: string[];
    topics?: string[];
    language?: string;
    documentType?: string;
    lifecycleStatus?: string;
    reviewStatus?: string;
    verificationStatus?: string;
    createdAt?: string;
    updatedAt?: string;
    responsibleEmployeeId?: string;
    responsibleEmployeeTitle?: string;
    relatedProjectIds?: string[];
    relatedWorkSpecIds?: string[];
    relatedPublicationIds?: string[];
    sourceRefs?: string[];
    documentRevision?: string;
    extensions?: MccDocumentAdsPayload['extensions'];
    fieldProvenance?: Record<string, MetadataProvenanceKind>;
  };
  policy: DocumentAdsCategoryPolicy;
  projectedAt?: string;
};

export type DocumentAdsProjectionPlan = {
  mccDocument: MccDocumentAdsPayload;
  mfeValues: Partial<Record<MccMfeFieldKey, string | number | boolean | string[] | null>>;
  writeMfeMeta: boolean;
};

export function buildDocumentAdsProjection(input: BuildDocumentAdsInput): DocumentAdsProjectionPlan {
  const e = input.enrichment ?? {};
  const exclude = new Set(input.policy.excludeGroups ?? []);
  const fieldProvenance: Record<string, MetadataProvenanceKind> = {
    title: input.file.title ? 'canonical' : 'extracted',
    ...(e.fieldProvenance ?? {}),
  };

  const body: Omit<MccDocumentAdsPayload, 'projectedAt' | 'projectionFingerprint'> = {
    format: MCC_DOCUMENT_ADS_FORMAT,
    version: MCC_DOCUMENT_ADS_VERSION,
    documentId: input.file.documentId,
    libraryId: input.file.libraryId,
    categories: input.file.categories,
    title: input.file.title,
    ...(e.documentRevision ? { documentRevision: e.documentRevision } : {}),
    ...(e.documentType ? { documentType: e.documentType } : {}),
    ...(e.description ? { description: e.description } : {}),
    ...(input.policy.includeSummary && e.summary && !exclude.has('summary')
      ? { summary: e.summary }
      : {}),
    ...(input.policy.includeKeywords && e.keywords?.length && !exclude.has('keywords')
      ? { keywords: e.keywords }
      : {}),
    ...(e.topics?.length && !exclude.has('topics') ? { topics: e.topics } : {}),
    ...(e.language ? { language: e.language } : {}),
    ...(e.lifecycleStatus ? { lifecycleStatus: e.lifecycleStatus } : {}),
    ...(e.reviewStatus ? { reviewStatus: e.reviewStatus } : {}),
    ...(e.verificationStatus ? { verificationStatus: e.verificationStatus } : {}),
    ...(e.createdAt ? { createdAt: e.createdAt } : {}),
    ...(e.updatedAt ? { updatedAt: e.updatedAt } : {}),
    ...(e.responsibleEmployeeId ? { responsibleEmployeeId: e.responsibleEmployeeId } : {}),
    ...(e.responsibleEmployeeTitle
      ? { responsibleEmployeeTitle: e.responsibleEmployeeTitle }
      : {}),
    ...(e.relatedProjectIds?.length ? { relatedProjectIds: e.relatedProjectIds } : {}),
    ...(e.relatedWorkSpecIds?.length ? { relatedWorkSpecIds: e.relatedWorkSpecIds } : {}),
    ...(e.relatedPublicationIds?.length
      ? { relatedPublicationIds: e.relatedPublicationIds }
      : {}),
    ...(e.sourceRefs?.length ? { sourceRefs: e.sourceRefs } : {}),
    ...(e.extensions && !exclude.has('extensions') ? { extensions: e.extensions } : {}),
    fieldProvenance,
    ...(exclude.size ? { excludedGroups: [...exclude] } : {}),
  };

  const projectionFingerprint = fingerprintMccDocumentPayload(body);
  const projectedAt = input.projectedAt ?? new Date().toISOString();
  const mccDocument: MccDocumentAdsPayload = {
    ...body,
    projectedAt,
    projectionFingerprint,
  };

  const mfeValues: Partial<Record<MccMfeFieldKey, string | number | boolean | string[] | null>> = {
    mcc_category: input.file.categories.map((c) => c.title).join(', ') || null,
    mcc_document_type: e.documentType ?? inferDocumentType(input.file.relativePath),
    mcc_status: e.lifecycleStatus ?? null,
    mcc_review_state: e.reviewStatus ?? null,
    mcc_title: input.file.title,
    mcc_summary:
      input.policy.includeSummary && e.summary && !exclude.has('summary') ? e.summary : null,
    mcc_keywords:
      input.policy.includeKeywords && e.keywords?.length && !exclude.has('keywords')
        ? e.keywords.join(', ')
        : null,
    mcc_project: e.relatedProjectIds?.[0] ?? null,
    mcc_owner: e.responsibleEmployeeTitle ?? e.responsibleEmployeeId ?? null,
    mcc_updated: e.updatedAt ?? projectedAt,
    mcc_source: 'MCC Documents',
  };

  return {
    mccDocument,
    mfeValues,
    writeMfeMeta: input.policy.writeMfeMeta,
  };
}

function inferDocumentType(relativePath: string): string {
  const ext = relativePath.includes('.')
    ? relativePath.slice(relativePath.lastIndexOf('.') + 1).toLowerCase()
    : '';
  switch (ext) {
    case 'md':
    case 'markdown':
      return 'markdown';
    case 'pdf':
      return 'pdf';
    case 'docx':
    case 'doc':
      return 'word';
    case 'xlsx':
    case 'xls':
    case 'csv':
      return 'spreadsheet';
    case 'pptx':
    case 'ppt':
      return 'presentation';
    case 'txt':
      return 'text';
    case 'html':
    case 'htm':
      return 'html';
    case 'json':
      return 'json';
    default:
      return ext || 'file';
  }
}
