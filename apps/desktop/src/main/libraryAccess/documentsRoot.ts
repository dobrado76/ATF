import fs from 'node:fs';
import { DROPBOX_ROOT_ALIAS } from '@mmg/domain';
import { loadSettings } from '../settingsStore.js';

/** This computer's Documents Dropbox folder, from the setting or the DropboxRoot alias. */
export function configuredDocumentsDropboxRoot(): string | null {
  const settings = loadSettings();
  const raw = settings.documentsDropboxRoot?.trim() || settings.pathAliases?.[DROPBOX_ROOT_ALIAS]?.trim() || '';
  return raw || null;
}

/** The folder when it exists on this computer. */
export function documentsDropboxDirectory(): string | null {
  const root = configuredDocumentsDropboxRoot();
  if (!root) return null;
  try {
    if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) return null;
  } catch {
    return null;
  }
  return root;
}

export const DOCUMENTS_DROPBOX_MISSING =
  'The Documents Dropbox folder on this computer does not exist. Choose it again in Settings → General.';
