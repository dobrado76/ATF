import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import {
  INSTALL_AUTH_FILENAME,
  decodeAuthFile,
  encodeAuthFile,
  type InstallAuthRecord,
} from '@mmg/domain/installAuth';

export function installAuthPath(userDataDir = app.getPath('userData')): string {
  return path.join(userDataDir, INSTALL_AUTH_FILENAME);
}

export function readInstallAuthFile(userDataDir?: string): unknown | null {
  const file = installAuthPath(userDataDir);
  if (!fs.existsSync(file)) return null;
  try {
    return decodeAuthFile(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

export function writeInstallAuthFile(record: InstallAuthRecord, userDataDir?: string): void {
  const file = installAuthPath(userDataDir);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, encodeAuthFile(record), { encoding: 'utf8', mode: 0o600 });
}
