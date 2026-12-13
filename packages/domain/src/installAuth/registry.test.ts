import { describe, expect, it } from 'vitest';
import { makeTestLicence } from './fixtures.js';
import {
  decideAccess,
  emptyInstallAuthRegistry,
  submitAccessRequest,
  ticketForFingerprint,
  toAccessRegistryView,
} from './registry.js';

const host = { fingerprint: 'host-fp', label: 'Host', isHost: true as const };
const fp = 'device-aaaaaaaa';

describe('install-auth registry', () => {
  it('request → grant → ticket ready', () => {
    let reg = emptyInstallAuthRegistry('host-1');
    const submitted = submitAccessRequest(reg, {
      fingerprint: fp,
      computerName: 'Laptop',
      requestPayload: { schema: 'mcc.install-auth-request', machineFingerprint: fp },
      nowMs: 1_700_000_000_000,
      idFactory: () => 'req-1',
    });
    expect(submitted.ok).toBe(true);
    if (!submitted.ok) return;
    expect(submitted.status).toBe('pending');
    reg = submitted.registry;

    const licence = makeTestLicence({ fingerprint: fp });
    const granted = decideAccess(reg, {
      actor: host,
      fingerprint: fp,
      decision: 'grant',
      tier: 'admin',
      licenceRecord: licence,
      nowMs: 1_700_000_000_100,
    });
    expect(granted.ok).toBe(true);
    if (!granted.ok) return;
    reg = granted.registry;

    const ticket = ticketForFingerprint(reg, fp);
    expect(ticket.status).toBe('ready');
    expect(ticket.licenceRecord?.payload.machineFingerprint).toBe(fp);
  });

  it('block refuses request; unblock allows request without granting', () => {
    let reg = emptyInstallAuthRegistry('host-1');
    const blocked = decideAccess(reg, {
      actor: host,
      fingerprint: fp,
      decision: 'block',
      note: 'lost laptop',
    });
    expect(blocked.ok).toBe(true);
    if (!blocked.ok) return;
    reg = blocked.registry;

    const refused = submitAccessRequest(reg, {
      fingerprint: fp,
      computerName: 'Laptop',
      requestPayload: {},
    });
    expect(refused.ok).toBe(false);
    if (refused.ok) return;
    expect(refused.code).toBe('blocked');

    const unblocked = decideAccess(reg, { actor: host, fingerprint: fp, decision: 'unblock' });
    expect(unblocked.ok).toBe(true);
    if (!unblocked.ok) return;
    reg = unblocked.registry;

    const again = submitAccessRequest(reg, {
      fingerprint: fp,
      computerName: 'Laptop',
      requestPayload: {},
    });
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(again.status).toBe('pending');
    expect(ticketForFingerprint(again.registry, fp).status).toBe('pending');
  });

  it('non-admin cannot decide; admin can', () => {
    let reg = emptyInstallAuthRegistry('host-1');
    const licence = makeTestLicence({ fingerprint: 'admin-fp' });
    const makeAdmin = decideAccess(reg, {
      actor: host,
      fingerprint: 'admin-fp',
      decision: 'grant',
      tier: 'admin',
      licenceRecord: licence,
    });
    expect(makeAdmin.ok).toBe(true);
    if (!makeAdmin.ok) return;
    reg = makeAdmin.registry;

    const pending = submitAccessRequest(reg, {
      fingerprint: fp,
      computerName: 'Third',
      requestPayload: {},
    });
    expect(pending.ok).toBe(true);
    if (!pending.ok) return;
    reg = pending.registry;

    const operatorLicence = makeTestLicence({ fingerprint: 'op-fp' });
    const makeOp = decideAccess(reg, {
      actor: host,
      fingerprint: 'op-fp',
      decision: 'grant',
      tier: 'operator',
      licenceRecord: operatorLicence,
    });
    expect(makeOp.ok).toBe(true);
    if (!makeOp.ok) return;
    reg = makeOp.registry;

    const denied = decideAccess(reg, {
      actor: { fingerprint: 'op-fp', label: 'Operator' },
      fingerprint: fp,
      decision: 'block',
    });
    expect(denied.ok).toBe(false);
    if (denied.ok) return;
    expect(denied.code).toBe('forbidden');

    const thirdLicence = makeTestLicence({ fingerprint: fp });
    const allowed = decideAccess(reg, {
      actor: { fingerprint: 'admin-fp', label: 'Admin laptop' },
      fingerprint: fp,
      decision: 'grant',
      tier: 'operator',
      licenceRecord: thirdLicence,
    });
    expect(allowed.ok).toBe(true);
  });

  it('protects last admin unless break-glass', () => {
    let reg = emptyInstallAuthRegistry('host-1');
    const licence = makeTestLicence({ fingerprint: 'only-admin' });
    const granted = decideAccess(reg, {
      actor: host,
      fingerprint: 'only-admin',
      decision: 'grant',
      tier: 'admin',
      licenceRecord: licence,
    });
    expect(granted.ok).toBe(true);
    if (!granted.ok) return;
    reg = granted.registry;

    const blocked = decideAccess(reg, {
      actor: host,
      fingerprint: 'only-admin',
      decision: 'revoke',
    });
    expect(blocked.ok).toBe(false);
    if (blocked.ok) return;
    expect(blocked.code).toBe('last_admin');

    const forced = decideAccess(reg, {
      actor: host,
      fingerprint: 'only-admin',
      decision: 'revoke',
      breakGlassLastAdmin: true,
    });
    expect(forced.ok).toBe(true);
  });

  it('toAccessRegistryView omits licence blobs', () => {
    let reg = emptyInstallAuthRegistry('host-1');
    const licence = makeTestLicence({ fingerprint: fp });
    const granted = decideAccess(reg, {
      actor: host,
      fingerprint: fp,
      decision: 'grant',
      tier: 'operator',
      licenceRecord: licence,
    });
    expect(granted.ok).toBe(true);
    if (!granted.ok) return;
    const view = toAccessRegistryView(granted.registry, { signingReady: true, actor: host });
    expect(view.canManage).toBe(true);
    expect(view.granted[0]).not.toHaveProperty('licenceRecord');
    expect(JSON.stringify(view)).not.toContain('signature');
  });
});
