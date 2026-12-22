import fs from 'node:fs';
import path from 'node:path';
import { normaliseLibraryProfile, type ProfileIssue } from './normalise.js';
import { emptyLibraryProfile, LIBRARY_PROFILE_FILE, type LibraryProfile } from './types.js';
import { renameSyncWithRetry } from '../atomicWriteText.js';

export function libraryProfilePath(root: string): string {
  return path.join(root, LIBRARY_PROFILE_FILE);
}

/** A missing file is the default profile. A malformed file is reported, never rewritten. */
export function readLibraryProfile(root: string): { profile: LibraryProfile; issues: ProfileIssue[]; exists: boolean } {
  const file = libraryProfilePath(root);
  if (!fs.existsSync(file)) return { profile: emptyLibraryProfile(), issues: [], exists: false };
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return {
      profile: emptyLibraryProfile(),
      issues: [{ field: '', message: `${LIBRARY_PROFILE_FILE} is not valid JSON. MCC left it unchanged.` }],
      exists: true,
    };
  }
  return { ...normaliseLibraryProfile(raw), exists: true };
}

export function writeLibraryProfile(root: string, raw: unknown): { profile: LibraryProfile; issues: ProfileIssue[] } {
  const result = normaliseLibraryProfile(raw);
  const file = libraryProfilePath(root);
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(result.profile, null, 2)}\n`, 'utf8');
  renameSyncWithRetry(temp, file);
  return result;
}
