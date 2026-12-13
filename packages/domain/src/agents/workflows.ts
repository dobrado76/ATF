import type { RegisteredIntegration } from './types.js';

export type WorkflowInvokeResult =
  | { ok: true; status: number; body: unknown }
  | { ok: false; code: 'unreachable' | 'http_error' | 'invalid'; message: string };

/**
 * Invoke a registered HTTP workflow (AnythingLLM / Flowise / custom).
 * Failures are returned — never thrown into core catalogue paths.
 */
export async function invokeRegisteredWorkflow(input: {
  integration: RegisteredIntegration;
  payload: Record<string, unknown>;
  fetchImpl?: typeof fetch;
}): Promise<WorkflowInvokeResult> {
  const { integration } = input;
  if (!integration.endpointUrl) {
    return { ok: false, code: 'invalid', message: 'Integration has no endpoint URL' };
  }
  if (integration.kind === 'hermes' && !integration.securityReviewAccepted) {
    return {
      ok: false,
      code: 'invalid',
      message: 'Hermes requires security review acceptance before delegation',
    };
  }

  const fetchImpl = input.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl(integration.endpointUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source: 'mmg-control-centre',
        integrationId: integration.id,
        kind: integration.kind,
        payload: input.payload,
      }),
    });
    if (!response.ok) {
      return {
        ok: false,
        code: 'http_error',
        message: `Upstream HTTP ${response.status}`,
      };
    }
    const body = await response.json().catch(() => null);
    return { ok: true, status: response.status, body };
  } catch (err) {
    return {
      ok: false,
      code: 'unreachable',
      message: err instanceof Error ? err.message : String(err),
    };
  }
}
