import { MCC_MFE_FIELD_KEYS } from './types.js';

/**
 * MyFileExplorer metadata-set definition pack (definitions only — no folder bindings).
 * Import via MFE Metadata manager → Pack → Apply after inspecting USER_METADATA.md.
 * Bindings must be assigned by the user to the Documents category root folders.
 */
export type MfeMetadataPackField = {
  id: string;
  key: string;
  name: string;
  type: 'text' | 'multiChoice' | 'date';
  showAsColumn?: boolean;
  columnWidthHint?: number;
};

export type MfeMetadataPackSet = {
  id: string;
  name: string;
  fields: MfeMetadataPackField[];
};

export type MfeMetadataPackExport = {
  format: 'MCC.MyFileExplorer.MetadataPack';
  version: 1;
  generatedAt: string;
  notes: string[];
  sets: MfeMetadataPackSet[];
  /** Empty by design — MCC never writes MFE folder bindings without authorisation. */
  bindings: [];
};

const FIELD_LABELS: Record<(typeof MCC_MFE_FIELD_KEYS)[number], string> = {
  mcc_category: 'MCC category',
  mcc_document_type: 'MCC document type',
  mcc_status: 'MCC status',
  mcc_review_state: 'MCC review state',
  mcc_title: 'MCC title',
  mcc_summary: 'MCC summary',
  mcc_keywords: 'MCC keywords',
  mcc_project: 'MCC project',
  mcc_owner: 'MCC owner',
  mcc_updated: 'MCC updated',
  mcc_source: 'MCC source',
};

export function buildMfeMetadataPack(generatedAt = new Date().toISOString()): MfeMetadataPackExport {
  const fields: MfeMetadataPackField[] = MCC_MFE_FIELD_KEYS.map((key) => {
    const type: MfeMetadataPackField['type'] = key === 'mcc_updated' ? 'date' : 'text';
    return {
      id: `mcc_mf_${key}`,
      key,
      name: FIELD_LABELS[key],
      type,
      showAsColumn: ['mcc_title', 'mcc_status', 'mcc_review_state', 'mcc_category', 'mcc_owner'].includes(
        key,
      ),
      columnWidthHint: key === 'mcc_summary' ? 240 : key === 'mcc_title' ? 180 : 120,
    };
  });

  return {
    format: 'MCC.MyFileExplorer.MetadataPack',
    version: 1,
    generatedAt,
    notes: [
      'Import definitions into MyFileExplorer (Settings → Metadata → Manage sets → Pack).',
      'Then assign this set to each Documents category root folder (exact or recursive).',
      'Structured columns and meta.* Power Search require the set binding; mcc_document remains visible via ADS Manager without it.',
      'MCC never overwrites non-mcc_* keys in mfe_meta.',
    ],
    sets: [
      {
        id: 'mcc_documents_set',
        name: 'MCC Documents',
        fields,
      },
    ],
    bindings: [],
  };
}
