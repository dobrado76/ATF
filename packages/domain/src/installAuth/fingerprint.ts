import { createHash } from 'node:crypto';

/**
 * Stable machine fingerprint from a binding material string.
 * Prefer Windows MachineGuid (survives rename); never store the raw GUID in the licence UI.
 */
export function fingerprintFromBindingMaterial(material: string): string {
  return createHash('sha256').update(`mcc-install-auth:v1:${material.trim()}`, 'utf8').digest('hex');
}
