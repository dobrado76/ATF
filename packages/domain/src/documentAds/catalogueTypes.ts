/** Minimal Documents catalogue shapes for ADS eligibility (mirrors desktop overlay model). */

export type DocumentOverlayEntry = {
  id: string;
  kind: 'file' | 'folder';
  relativePath: string;
  title?: string;
  hidden?: boolean;
  missing?: boolean;
};

export type DocumentCategory = {
  id: string;
  title: string;
  rootFolder?: string;
  entries: DocumentOverlayEntry[];
};

export type DocumentsCatalogue = {
  $schema?: string;
  schemaVersion?: string;
  categories: DocumentCategory[];
};

export type DocumentEntry = DocumentOverlayEntry;
