import { describe, expect, it } from 'vitest';
import {
  authorizeExternalSideEffect,
  authorizeToolCall,
  createIntegrationId,
  parseWorkflowResult,
  recordAudit,
} from './gateway.js';
import { validateIntegrationProposal } from './proposalValidation.js';
import { invokeRegisteredWorkflow } from './workflows.js';
import type { RegisteredIntegration } from './types.js';

const base: RegisteredIntegration = {
  id: createIntegrationId(),
  name: 'Flowise demo',
  kind: 'flowise',
  enabled: true,
  endpointUrl: 'http://127.0.0.1:9/flow',
  permissions: ['read_context', 'return_proposal', 'export_package', 'import_result'],
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

describe('agent tool gateway', () => {
  it('rejects unregistered integrations', () => {
    const result = authorizeToolCall([], {
      tool: 'read_context_package',
      integrationId: 'missing',
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('unregistered');
  });

  it('rejects tools without permission', () => {
    const limited = { ...base, permissions: ['read_context' as const] };
    const result = authorizeToolCall([limited], {
      tool: 'submit_proposal',
      integrationId: limited.id,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('forbidden');
  });

  it('blocks Hermes without security review', () => {
    const hermes = {
      ...base,
      id: createIntegrationId(),
      kind: 'hermes' as const,
      securityReviewAccepted: false,
    };
    const result = authorizeToolCall([hermes], {
      tool: 'read_context_package',
      integrationId: hermes.id,
    });
    expect(result.ok).toBe(false);
  });

  it('parses workflow results into proposal-shaped data', () => {
    const parsed = parseWorkflowResult({
      title: 'Campaign draft',
      kind: 'campaign',
      payload: { channels: ['x'] },
    });
    expect(parsed.ok).toBe(true);
  });

  it('surfaces unreachable workflows without throwing', async () => {
    const result = await invokeRegisteredWorkflow({
      integration: base,
      payload: { hello: true },
      fetchImpl: async () => {
        throw new Error('ECONNREFUSED');
      },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('unreachable');
  });

  it('records audit events', () => {
    const events = recordAudit([], {
      action: 'tool.read_context_package',
      ok: false,
      detail: 'unregistered',
      integrationId: 'x',
    });
    expect(events).toHaveLength(1);
    expect(events[0]?.ok).toBe(false);
  });

  it('forces integration Campaign creates to pending review', () => {
    const result = validateIntegrationProposal({
      kind: 'campaign',
      title: 'Coverage campaign',
      payload: {
        ipId: 'MMG-IP-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
        status: 'planned',
        channels: ['linkedin'],
      },
    });
    expect(result).toMatchObject({
      ok: true,
      value: {
        kind: 'campaign_create',
        record: {
          title: 'Coverage campaign',
          status: 'planned',
          approvalState: 'pending_review',
        },
      },
    });
  });

  it('rejects malformed and privileged Campaign or Promotion proposal fields', () => {
    expect(
      validateIntegrationProposal({
        kind: 'campaign',
        title: 'Unsafe campaign',
        payload: {
          ipId: 'MMG-IP-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
          approvalState: 'approved',
        },
      }),
    ).toMatchObject({ ok: false });
    expect(
      validateIntegrationProposal({
        kind: 'promotion',
        title: 'Missing asset',
        payload: { channel: 'linkedin' },
      }),
    ).toMatchObject({ ok: false });
    for (const forbidden of [
      'status',
      'approval',
      'approvalState',
      'schedule',
      'scheduledAt',
      'destination',
      'destinationKey',
      'transport',
      'delivery',
      'deliveryError',
      'publication',
      'publishedAt',
      'url',
      'external-action',
      'externalAction',
      'side-effect',
      'sideEffect',
    ]) {
      expect(
        validateIntegrationProposal({
          kind: 'promotion',
          title: 'Unsafe promotion',
          payload: {
            assetId: 'MMG-ASSET-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
            channel: 'linkedin',
            [forbidden]: forbidden === 'approvalState' ? 'approved' : 'unsafe',
          },
        }),
        forbidden,
      ).toMatchObject({ ok: false });
    }
  });

  it('shapes integration Promotions as local drafts only', () => {
    const result = validateIntegrationProposal({
      kind: 'promotion',
      title: 'Draft post',
      payload: {
        assetId: 'MMG-ASSET-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
        campaignId: 'MMG-CAMP-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
        channel: 'linkedin',
        body: 'Review this copy.',
        targetUrl: 'https://example.com',
      },
    });
    expect(result).toMatchObject({
      ok: true,
      value: {
        kind: 'promotion_create',
        record: { status: 'planned', approvalState: 'draft' },
      },
    });
  });

  it('authorizes explicit user transport but not proposal approval', () => {
    const contract = {
      actor: { kind: 'user' as const },
      provider: 'buffer',
      permission: 'marketing_transport' as const,
      sourcePromotionId: 'MMG-PROMO-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
      expectedRevision: 'rev-1',
      currentRevision: 'rev-1',
      destinationKey: 'linkedin-mmg',
      action: 'schedule' as const,
    };
    expect(authorizeExternalSideEffect([], contract)).toMatchObject({ ok: true });
    expect(authorizeExternalSideEffect([], { ...contract, provider: 'manual', action: 'publish_now' })).toMatchObject({
      ok: false,
      code: 'forbidden',
    });
    expect(
      authorizeExternalSideEffect([], {
        ...contract,
        actor: { kind: 'proposal', proposalId: 'approved-proposal' },
      } as never),
    ).toMatchObject({ ok: false, code: 'forbidden' });
  });

  it('requires current revision and least-privilege integration permission', () => {
    const contract = {
      actor: { kind: 'integration' as const, integrationId: base.id },
      provider: 'buffer',
      permission: 'marketing_transport' as const,
      sourcePromotionId: 'MMG-PROMO-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
      expectedRevision: 'rev-1',
      currentRevision: 'rev-1',
      destinationKey: 'linkedin-mmg',
      action: 'schedule' as const,
    };
    expect(authorizeExternalSideEffect([base], contract)).toMatchObject({
      ok: false,
      code: 'forbidden',
    });
    expect(
      authorizeExternalSideEffect(
        [{ ...base, permissions: [...base.permissions, 'marketing_transport'] }],
        { ...contract, currentRevision: 'rev-2' },
      ),
    ).toMatchObject({ ok: false, code: 'stale_revision' });
    expect(
      authorizeExternalSideEffect(
        [{ ...base, permissions: [...base.permissions, 'marketing_transport'] }],
        contract,
      ),
    ).toMatchObject({ ok: true });
    expect(
      authorizeExternalSideEffect(
        [
          {
            ...base,
            kind: 'hermes',
            securityReviewAccepted: false,
            permissions: [...base.permissions, 'marketing_transport'],
          },
        ],
        contract,
      ),
    ).toMatchObject({ ok: false, code: 'forbidden' });
  });
});
