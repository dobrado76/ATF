import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initLibrary } from '@mmg/domain';

const electronState = vi.hoisted(() => ({ userData: '' }));

vi.mock('electron', () => ({
  app: {
    getPath: () => electronState.userData,
  },
}));

import { provisionTestInstallAuth } from './setup/installAuth.js';
import { libraryService } from '../apps/desktop/src/main/libraryService.js';
import {
  appendExternalActionAudit,
  applyIntegrationProposal,
  importResult,
  listAudit,
  listIntegrationProposals,
  saveIntegration,
  setIntegrationProposalStatus,
} from '../apps/desktop/src/main/integrationsService.js';

const tempDirs: string[] = [];
const ipId = 'MMG-IP-01J2Z6M5Y7E6K4H0F8N9XQ3R2T';
const assetId = 'MMG-ASSET-01J2Z6M5Y7E6K4H0F8N9XQ3R2T';

beforeEach(() => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-integration-user-'));
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-integration-library-'));
  tempDirs.push(userData, root);
  electronState.userData = userData;
  provisionTestInstallAuth(userData);
  initLibrary({ root, name: 'Integration proposal test' });
  expect(libraryService.open(root).ok).toBe(true);
  expect(
    libraryService.create({
      entityType: 'ip',
      record: { id: ipId, title: 'Test IP', slug: 'test-ip', status: 'active' },
    }).ok,
  ).toBe(true);
  expect(
    libraryService.create({
      entityType: 'asset',
      ipSlug: 'test-ip',
      record: {
        id: assetId,
        title: 'Source Asset',
        slug: 'source-asset',
        assetType: 'article',
        status: 'published',
        ipId,
      },
    }).ok,
  ).toBe(true);
});

afterEach(() => {
  libraryService.close();
  electronState.userData = '';
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function registerIntegration(): string {
  return saveIntegration({
    name: 'Flowise marketing',
    kind: 'flowise',
    permissions: ['return_proposal', 'import_result'],
  }).id;
}

describe('integration marketing proposal service', () => {
  it('requires approval before apply and marks only successful apply as applied', () => {
    const integrationId = registerIntegration();
    const imported = importResult({
      integrationId,
      raw: {
        title: 'Coverage follow-up',
        kind: 'campaign',
        payload: { ipId, assetIds: [assetId], channels: ['linkedin'] },
      },
    });
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;

    expect(applyIntegrationProposal(imported.proposalId)).toMatchObject({ ok: false });
    expect(listIntegrationProposals()[0]?.status).toBe('pending');

    setIntegrationProposalStatus(imported.proposalId, 'approved');
    expect(applyIntegrationProposal(imported.proposalId)).toMatchObject({ ok: true });
    expect(listIntegrationProposals()[0]?.status).toBe('applied');
    expect(libraryService.query({ entityType: 'campaign' })[0]?.approvalState).toBe(
      'pending_review',
    );
    expect(libraryService.query({ entityType: 'promotion' })).toHaveLength(0);
  });

  it('leaves a failed approved proposal un-applied', () => {
    const integrationId = registerIntegration();
    const imported = importResult({
      integrationId,
      raw: {
        title: 'Malformed Promotion',
        kind: 'promotion',
        payload: { assetId, channel: 'linkedin', scheduledAt: '2026-09-20T00:00:00Z' },
      },
    });
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;

    setIntegrationProposalStatus(imported.proposalId, 'approved');
    expect(applyIntegrationProposal(imported.proposalId)).toMatchObject({ ok: false });
    expect(listIntegrationProposals()[0]?.status).toBe('approved');
    expect(libraryService.query({ entityType: 'promotion' })).toHaveLength(0);
  });

  it('retains approved-only summary apply behavior', () => {
    const integrationId = registerIntegration();
    const imported = importResult({
      integrationId,
      raw: {
        title: 'Asset summary',
        kind: 'summary',
        payload: { entityId: assetId, summary: 'A reviewed integration summary.' },
      },
    });
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;

    expect(applyIntegrationProposal(imported.proposalId)).toMatchObject({ ok: false });
    setIntegrationProposalStatus(imported.proposalId, 'approved');
    expect(applyIntegrationProposal(imported.proposalId)).toMatchObject({ ok: true });
    expect(
      libraryService.readMarkdown('ip/test-ip/assets/source-asset/summary.md'),
    ).toContain('A reviewed integration summary.');
  });

  it('redacts structured external-action audit errors', () => {
    appendExternalActionAudit({
      integrationId: 'integration-1',
      provider: 'buffer',
      operationId: 'operation-1',
      sourceRecordId: 'MMG-PROMO-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
      sourceRevision: 'rev-1',
      destinationKey: 'linkedin-mmg',
      permission: 'marketing_transport',
      action: 'schedule',
      status: 'failed',
      safeErrorSummary:
        'Authorization: Bearer top-secret token=also-secret post body=private copy',
    });

    const event = listAudit()[0]!;
    expect(event).toMatchObject({
      provider: 'buffer',
      operationId: 'operation-1',
      sourceRecordId: 'MMG-PROMO-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
      sourceRevision: 'rev-1',
      destinationKey: 'linkedin-mmg',
      permission: 'marketing_transport',
      action: 'schedule',
      status: 'failed',
      ok: false,
    });
    expect(JSON.stringify(event)).not.toContain('top-secret');
    expect(JSON.stringify(event)).not.toContain('also-secret');
    expect(JSON.stringify(event)).not.toContain('private copy');
    expect(event.safeErrorSummary).toContain('[redacted]');
  });
});
