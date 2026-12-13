import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { MMG_APP_ICON } from '../shared/brand.js';

/** Resolve the MMG logo used for BrowserWindow / taskbar icon in dev and packaged builds. */
export function resolveAppIconPath(mainDir: string): string | undefined {
  const fileName = MMG_APP_ICON;
  const candidates = [
    path.join(mainDir, '../../resources/brand', fileName),
    path.join(process.cwd(), 'resources/brand', fileName),
    path.join(app.getAppPath(), 'resources/brand', fileName),
    path.join(process.resourcesPath, 'brand', fileName),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return undefined;
}
