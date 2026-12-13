import { shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Open a path in MyFileExplorer via the registered `mfe://` protocol
 * (registry-handled — no install path needed).
 *
 * - Files → `mfe://reveal?path=…` (parent folder + selection)
 * - Directories → `mfe://open?path=…` (open as a tab)
 */
export async function revealInMyFileExplorer(
  absolutePath: string,
): Promise<{ ok: boolean; message?: string }> {
  const normalised = path.resolve(absolutePath);
  if (!path.isAbsolute(normalised)) {
    return { ok: false, message: 'Path must be absolute' };
  }
  if (!fs.existsSync(normalised)) {
    return { ok: false, message: 'Folder or file does not exist' };
  }

  let action: 'reveal' | 'open' = 'reveal';
  try {
    if (fs.statSync(normalised).isDirectory()) action = 'open';
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : String(err),
    };
  }

  const url = `mfe://${action}?path=${encodeURIComponent(normalised)}`;
  try {
    await shell.openExternal(url);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? err.message
          : 'Could not open MyFileExplorer (is the mfe:// protocol registered?)',
    };
  }
}
