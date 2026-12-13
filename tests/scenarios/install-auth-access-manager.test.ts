/**
 * Cross-system: Access Manager request → grant → ticket; block/unblock; last-admin protect.
 * No Electron, no paid inference.
 */
import { describe, expect, it } from 'vitest';
import {
  decideAccess,
  emptyInstallAuthRegistry,
  submitAccessRequest,
  ticketForFingerprint,
} from '@mmg/domain/installAuth';
import { makeTestLicence } from '@mmg/domain/installAuth';

const host = { fingerprint: 'host', label: 'Host', isHost: true as const };

describe('scenario: install-auth Access Manager', () => {
  it('request → admin grant → ready ticket; third device via admin actor', () => {
    let reg = emptyInstallAuthRegistry('home-1');
    const laptopFp = 'laptop-fp-1';
    const thirdFp = 'third-fp-1';

    const req = submitAccessRequest(reg, {
      fingerprint: laptopFp,
      computerName: 'Laptop',
      requestPayload: { machineFingerprint: laptopFp },
    });
    expect(req.ok && req.status).toBe('pending');
    if (!req.ok) return;
    reg = req.registry;

    const grantLaptop = decideAccess(reg, {
      actor: host,
      fingerprint: laptopFp,
      decision: 'grant',
      tier: 'admin',
      licenceRecord: makeTestLicence({ fingerprint: laptopFp }),
    });
    expect(grantLaptop.ok).toBe(true);
    if (!grantLaptop.ok) return;
    reg = grantLaptop.registry;
    expect(ticketForFingerprint(reg, laptopFp).status).toBe('ready');

    const thirdReq = submitAccessRequest(reg, {
      fingerprint: thirdFp,
      computerName: 'Field PC',
      requestPayload: {},
    });
    expect(thirdReq.ok).toBe(true);
    if (!thirdReq.ok) return;
    reg = thirdReq.registry;

    const grantThird = decideAccess(reg, {
      actor: { fingerprint: laptopFp, label: 'Laptop' },
      fingerprint: thirdFp,
      decision: 'grant',
      tier: 'operator',
      licenceRecord: makeTestLicence({ fingerprint: thirdFp }),
    });
    expect(grantThird.ok).toBe(true);
    if (!grantThird.ok) return;
    expect(ticketForFingerprint(grantThird.registry, thirdFp).status).toBe('ready');
  });

  it('block then unblock allows request without auto-grant', () => {
    let reg = emptyInstallAuthRegistry('home-1');
    const fp = 'blocked-device';
    const blocked = decideAccess(reg, { actor: host, fingerprint: fp, decision: 'block', note: 'lost' });
    expect(blocked.ok).toBe(true);
    if (!blocked.ok) return;
    reg = blocked.registry;

    const refused = submitAccessRequest(reg, { fingerprint: fp, computerName: 'X', requestPayload: {} });
    expect(refused.ok).toBe(false);

    const unblocked = decideAccess(reg, { actor: host, fingerprint: fp, decision: 'unblock' });
    expect(unblocked.ok).toBe(true);
    if (!unblocked.ok) return;
    reg = unblocked.registry;

    const again = submitAccessRequest(reg, { fingerprint: fp, computerName: 'X', requestPayload: {} });
    expect(again.ok && again.status).toBe('pending');
    if (!again.ok) return;
    expect(ticketForFingerprint(again.registry, fp).status).toBe('pending');
  });
});
