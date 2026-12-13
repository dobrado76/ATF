export const MCC_DOCUMENT_ADS_FORMAT = 'MCC.DocumentMetadata' as const;
export const MCC_DOCUMENT_ADS_VERSION = 1 as const;
export const MCC_DOCUMENT_STREAM = 'mcc_document' as const;
export const MFE_META_STREAM = 'mfe_meta' as const;
export const MFE_META_FORMAT = 'MyFileExplorer.UserMetadata' as const;

/** Keys MCC may write into `mfe_meta.values`. Never wipe unrelated keys. */
export const MCC_MFE_FIELD_KEYS = [
  'mcc_category',
  'mcc_document_type',
  'mcc_status',
  'mcc_review_state',
  'mcc_title',
  'mcc_summary',
  'mcc_keywords',
  'mcc_project',
  'mcc_owner',
  'mcc_updated',
  'mcc_source',
] as const;

export type MccMfeFieldKey = (typeof MCC_MFE_FIELD_KEYS)[number];

export type MetadataProvenanceKind =
  | 'explicit'
  | 'canonical'
  | 'extracted'
  | 'imported'
  | 'ai_inferred';

export type ProvenancedValue<T> = {
  value: T;
  provenance: MetadataProvenanceKind;
};

export type MccDocumentAdsPayload = {
  format: typeof MCC_DOCUMENT_ADS_FORMAT;
  version: typeof MCC_DOCUMENT_ADS_VERSION;
  documentId: string;
  documentRevision?: string;
  libraryId: string;
  categories: Array<{ id: string; title: string }>;
  documentType?: string;
  title: string;
  description?: string;
  summary?: string;
  keywords?: string[];
  topics?: string[];
  language?: string;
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
  extensions?: {
    research?: Record<string, unknown>;
    fiction?: Record<string, unknown>;
    business?: Record<string, unknown>;
    technical?: Record<string, unknown>;
  };
  fieldProvenance?: Record<string, MetadataProvenanceKind>;
  projectedAt: string;
  projectionFingerprint: string;
  /** Privacy: which groups were excluded from this projection. */
  excludedGroups?: string[];
};

export type MfeMetaDocument = {
  format: typeof MFE_META_FORMAT;
  version: 1;
  updatedAt: string;
  values: Record<string, string | number | boolean | string[] | null>;
};

export type DocumentAdsProjectionStatus =
  | 'up_to_date'
  | 'pending'
  | 'unsupported_filesystem'
  | 'permission_denied'
  | 'conflict'
  | 'file_unavailable'
  | 'failed'
  | 'stale'
  | 'not_managed';

export type DocumentAdsProjectionRecord = {
  documentId: string;
  absolutePath: string;
  categoryIds: string[];
  status: DocumentAdsProjectionStatus;
  fingerprint?: string;
  lastSuccessAt?: string;
  lastAttemptAt?: string;
  lastError?: string;
  mccStreamPresent?: boolean;
  mfeKeysWritten?: string[];
};

export type DocumentAdsCategoryPolicy = {
  categoryId: string;
  enabled: boolean;
  writeMfeMeta: boolean;
  includeSummary: boolean;
  includeKeywords: boolean;
  /** Exclude sensitive groups from mcc_document (e.g. fiction spoilers). */
  excludeGroups?: string[];
};

export type DocumentAdsStore = {
  schema: 'mcc.document-ads-projection';
  schemaVersion: 1;
  libraryId: string;
  defaultEnabled: boolean;
  defaultWriteMfeMeta: boolean;
  categoryPolicies: DocumentAdsCategoryPolicy[];
  projections: DocumentAdsProjectionRecord[];
  updatedAt: string;
};

export type EligibleDocumentFile = {
  documentId: string;
  libraryId: string;
  absolutePath: string;
  relativePath: string;
  categoryIds: string[];
  categories: Array<{ id: string; title: string }>;
  title: string;
  hidden?: boolean;
  fingerprint?: string;
};
