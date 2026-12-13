import fs from 'node:fs';
import path from 'node:path';
import {
  INSTALL_AUTH_FILENAME,
  encodeAuthFile,
  fingerprintFromBindingMaterial,
  makeTestLicence,
} from '@mmg/domain/installAuth';

/** Synthetic binding shared by E2E env and licence file. */
export const E2E_AUTH_SYNTHETIC = 'mmg-e2e-install-auth';

export function installE2eAuthLicence(userDataDir: string): void {
  const fingerprint = fingerprintFromBindingMaterial(E2E_AUTH_SYNTHETIC);
  const record = makeTestLicence({ fingerprint, purpose: 'test' });
  fs.mkdirSync(userDataDir, { recursive: true });
  fs.writeFileSync(path.join(userDataDir, INSTALL_AUTH_FILENAME), encodeAuthFile(record), 'utf8');
}
