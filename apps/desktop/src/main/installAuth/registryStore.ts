import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import {
  emptyInstallAuthRegistry,
  parseInstallAuthRegistry,
  type InstallAuthRegistry,
} from '@mmg/domain/installAuth';
import { renameSyncWithRetry } from '@mmg/domain';

const REGISTRY_FILENAME = 'install-auth-registry.json';

export function installAuthRegistryPath(userDataDir = app.getPath('userData')): string {
  return path.join(userDataDir, REGISTRY_FILENAME);
}

export function loadInstallAuthRegistry(hostInstanceId: string, userDataDir?: string): InstallAuthRegistry {
  const file = installAuthRegistryPath(userDataDir);
  if (!fs.existsSync(file)) return emptyInstallAuthRegistry(hostInstanceId);
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    return parseInstallAuthRegistry(raw, hostInstanceId);
  } catch {
    return emptyInstallAuthRegistry(hostInstanceId);
  }
}

export function saveInstallAuthRegistry(registry: InstallAuthRegistry, userDataDir?: string): void {
  const file = installAuthRegistryPath(userDataDir);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(registry, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  renameSyncWithRetry(tmp, file);
}
