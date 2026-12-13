#!/usr/bin/env node
/**
 * Owner provisioning for MCC installation authorisation (offline Ed25519).
 *
 * Commands:
 *   keygen --out <dir>
 *   request [--out request.json]
 *   sign --key <pkcs8.b64> --request <file> [--out licence.json] [--purpose production|development]
 *   install --licence <file> [--user-data <dir>]
 *   status [--user-data <dir>]
 *   issue-test [--fingerprint <hex>] [--out licence.json]
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  INSTALL_AUTH_FILENAME,
  INSTALL_AUTH_SCHEMA,
  INSTALL_AUTH_SCHEMA_VERSION,
  TEST_PRIVATE_KEY_PKCS8_B64,
  encodeAuthFile,
  fingerprintFromBindingMaterial,
  generateEd25519KeyPairB64,
  signPayload,
  verifyInstallAuth,
  type InstallAuthPayload,
  type InstallAuthPurpose,
} from '../packages/domain/src/installAuth/index.ts';

function arg(name: string): string | undefined {
  const idx = process.argv.indexOf(name);
  if (idx < 0) return undefined;
  return process.argv[idx + 1];
}

function readWindowsMachineGuid(): string | null {
  if (process.platform !== 'win32') return null;
  try {
    const out = execSync(
      'reg query "HKLM\\SOFTWARE\\Microsoft\\Cryptography" /v MachineGuid',
      { encoding: 'utf8', windowsHide: true, timeout: 5000 },
    );
    const match = /MachineGuid\s+REG_SZ\s+([0-9A-Fa-f-]+)/.exec(out);
    return match?.[1]?.trim() ?? null;
  } catch {
    return null;
  }
}

function machineFingerprint(): { fingerprint: string; computerName: string; binding: string } {
  const computerName = os.hostname();
  const guid = readWindowsMachineGuid();
  if (guid) {
    return {
      fingerprint: fingerprintFromBindingMaterial(`win-machine-guid:${guid}`),
      computerName,
      binding: 'windows-machine-guid',
    };
  }
  const fallback = `${os.hostname()}|${os.userInfo().username}|${process.platform}`;
  return {
    fingerprint: fingerprintFromBindingMaterial(`fallback:${fallback}`),
    computerName,
    binding: 'synthetic',
  };
}

/**
 * Electron userData folders that have existed across package names.
 * Prefer the profile that already has library/settings state so `install` / `status`
 * match the running app (dev uses `@mmg/desktop`; packaged uses product name).
 */
function defaultUserData(): string {
  const appData =
    process.platform === 'win32'
      ? process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming')
      : path.join(os.homedir(), '.config');
  const preferred = path.join(appData, 'Business-Control-Centre');
  const candidates =
    process.platform === 'win32'
      ? [
          path.join(appData, '@mmg', 'desktop'),
          preferred,
          path.join(appData, 'Business Control Centre'),
        ]
      : [preferred, path.join(appData, 'Business Control Centre')];
  for (const candidate of candidates) {
    if (
      fs.existsSync(path.join(candidate, 'library-access.json')) ||
      fs.existsSync(path.join(candidate, 'settings.json')) ||
      fs.existsSync(path.join(candidate, INSTALL_AUTH_FILENAME))
    ) {
      return candidate;
    }
  }
  return preferred;
}

function cmdKeygen(): void {
  const out = arg('--out') ?? path.join(process.cwd(), '.mmg-owner');
  fs.mkdirSync(out, { recursive: true });
  const pair = generateEd25519KeyPairB64();
  const privPath = path.join(out, 'install-auth-ed25519.pkcs8.b64');
  const pubPath = path.join(out, 'install-auth-ed25519.spki.b64');
  fs.writeFileSync(privPath, `${pair.privateKeyPkcs8B64}\n`, { mode: 0o600 });
  fs.writeFileSync(pubPath, `${pair.publicKeySpkiB64}\n`, { mode: 0o600 });
  console.log(`Wrote private key: ${privPath}`);
  console.log(`Wrote public key:  ${pubPath}`);
  console.log('Embed the public key in packages/domain/src/installAuth/keys.ts as PRODUCTION_PUBLIC_KEY_SPKI_B64.');
  console.log('Keep the private key offline. Never commit it.');
}

function cmdRequest(): void {
  const id = machineFingerprint();
  const request = {
    schema: 'mcc.install-auth-request',
    schemaVersion: 1,
    createdAt: new Date().toISOString(),
    machineFingerprint: id.fingerprint,
    computerName: id.computerName,
    binding: id.binding,
  };
  const out = arg('--out') ?? path.join(process.cwd(), 'mmg-auth-request.json');
  fs.writeFileSync(out, `${JSON.stringify(request, null, 2)}\n`);
  console.log(`Wrote request: ${out}`);
  console.log(`Fingerprint: ${id.fingerprint}`);
}

function cmdSign(): void {
  const keyPath = arg('--key');
  const requestPath = arg('--request');
  if (!keyPath || !requestPath) {
    console.error('Usage: sign --key <pkcs8.b64> --request <request.json> [--out licence.json] [--purpose production|development]');
    process.exit(1);
  }
  const privateKey = fs.readFileSync(keyPath, 'utf8').trim();
  const request = JSON.parse(fs.readFileSync(requestPath, 'utf8')) as {
    machineFingerprint: string;
    computerName?: string;
  };
  const purpose = (arg('--purpose') ?? 'production') as InstallAuthPurpose;
  if (purpose === 'test') {
    console.error('Use issue-test for test licences.');
    process.exit(1);
  }
  const payload: InstallAuthPayload = {
    schema: INSTALL_AUTH_SCHEMA,
    schemaVersion: INSTALL_AUTH_SCHEMA_VERSION,
    licenceId: `lic-${Date.now().toString(36)}`,
    issuedAt: new Date().toISOString(),
    expiresAt: null,
    machineFingerprint: request.machineFingerprint,
    ...(request.computerName ? { computerName: request.computerName } : {}),
    purpose,
  };
  const record = signPayload(payload, privateKey);
  const out = arg('--out') ?? path.join(process.cwd(), 'mmg-auth-licence.json');
  fs.writeFileSync(out, encodeAuthFile(record), { mode: 0o600 });
  console.log(`Wrote signed licence: ${out}`);
}

function cmdInstall(): void {
  const licencePath = arg('--licence');
  if (!licencePath) {
    console.error('Usage: install --licence <licence.json> [--user-data <dir>]');
    process.exit(1);
  }
  const userData = arg('--user-data') ?? defaultUserData();
  const dest = path.join(userData, INSTALL_AUTH_FILENAME);
  fs.mkdirSync(userData, { recursive: true });
  fs.copyFileSync(licencePath, dest);
  try {
    fs.chmodSync(dest, 0o600);
  } catch {
    // Windows may ignore mode
  }
  console.log(`Installed authorisation to ${dest}`);
}

function cmdStatus(): void {
  const userData = arg('--user-data') ?? defaultUserData();
  const file = path.join(userData, INSTALL_AUTH_FILENAME);
  const id = machineFingerprint();
  if (!fs.existsSync(file)) {
    console.log(`Missing ${file}`);
    console.log(`This machine fingerprint: ${id.fingerprint}`);
    process.exit(1);
  }
  const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
  const result = verifyInstallAuth({
    record: raw,
    machineFingerprint: id.fingerprint,
    packagedProduction: false,
  });
  console.log(result.ok ? `Authorised (${result.diagnostic})` : `Not authorised: ${'code' in result ? result.code : '?'} (${result.diagnostic})`);
  console.log(`Fingerprint: ${id.fingerprint}`);
  if (!result.ok) process.exit(1);
}

function cmdIssueTest(): void {
  const fingerprint = arg('--fingerprint') ?? machineFingerprint().fingerprint;
  const payload: InstallAuthPayload = {
    schema: INSTALL_AUTH_SCHEMA,
    schemaVersion: INSTALL_AUTH_SCHEMA_VERSION,
    licenceId: `test-${Date.now().toString(36)}`,
    issuedAt: new Date().toISOString(),
    expiresAt: null,
    machineFingerprint: fingerprint,
    computerName: os.hostname(),
    purpose: 'test',
  };
  const record = signPayload(payload, TEST_PRIVATE_KEY_PKCS8_B64);
  const out = arg('--out') ?? path.join(process.cwd(), 'mmg-auth-test-licence.json');
  fs.writeFileSync(out, encodeAuthFile(record));
  console.log(`Wrote TEST licence: ${out}`);
}

const cmd = process.argv[2];
switch (cmd) {
  case 'keygen':
    cmdKeygen();
    break;
  case 'request':
    cmdRequest();
    break;
  case 'sign':
    cmdSign();
    break;
  case 'install':
    cmdInstall();
    break;
  case 'status':
    cmdStatus();
    break;
  case 'issue-test':
    cmdIssueTest();
    break;
  default:
    console.log('Usage: tsx scripts/mmg-install-auth.ts <keygen|request|sign|install|status|issue-test> ...');
    process.exit(cmd ? 1 : 0);
}
