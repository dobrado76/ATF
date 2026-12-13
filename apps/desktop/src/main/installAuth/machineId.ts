import { execSync } from 'node:child_process';
import os from 'node:os';
import { fingerprintFromBindingMaterial, type MachineIdentity } from '@mmg/domain/installAuth';

/**
 * Windows MachineGuid is stable across ordinary renames and app updates.
 * Hardware replacement / OS reinstall typically changes it → reprovision required.
 */
export function readWindowsMachineGuid(): string | null {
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

export function collectMachineIdentity(syntheticMaterial?: string): MachineIdentity {
  const computerName = os.hostname();
  if (syntheticMaterial) {
    return {
      fingerprint: fingerprintFromBindingMaterial(syntheticMaterial),
      computerName,
      binding: 'synthetic',
    };
  }
  const guid = readWindowsMachineGuid();
  if (guid) {
    return {
      fingerprint: fingerprintFromBindingMaterial(`win-machine-guid:${guid}`),
      computerName,
      binding: 'windows-machine-guid',
    };
  }
  // Non-Windows / missing GUID — weaker but still machine-local binding for development hosts.
  const fallback = `${os.hostname()}|${os.userInfo().username}|${process.platform}`;
  return {
    fingerprint: fingerprintFromBindingMaterial(`fallback:${fallback}`),
    computerName,
    binding: 'synthetic',
  };
}
