import { publishingProviders, type PublishingProviderDescriptor } from './publishingProvider.js';

export const PROVIDER_READINESS_STATES = [
  'unsupported',
  'not_configured',
  'awaiting_credentials',
  'awaiting_authorization',
  'ready_for_validation',
  'mock_tested',
  'live_tested',
  'operational',
  'degraded',
] as const;

export type ProviderReadinessState = (typeof PROVIDER_READINESS_STATES)[number];

export type ProviderReadinessInput = {
  providerId: string;
  destinationConfigured?: boolean;
  secretPresent?: boolean;
  authorizationPending?: boolean;
  billingBlocked?: boolean;
  lastLiveAuth?: boolean;
  lastLivePublish?: boolean;
  lastLiveFailure?: boolean;
  degraded?: boolean;
};

export type ProviderReadiness = {
  providerId: string;
  label: string;
  state: ProviderReadinessState;
  verification: PublishingProviderDescriptor['verification'] | 'none';
  nextStep: string;
  capabilities: string[];
};

export function providerReadiness(input: ProviderReadinessInput): ProviderReadiness {
  const provider = publishingProviders.get(input.providerId);
  const label = provider?.label ?? input.providerId;
  const capabilities = provider ? [...provider.capabilities] : [];
  const verification = provider?.verification ?? 'none';

  if (!provider || capabilities.length === 0 || input.billingBlocked) {
    return finish(input.providerId, label, 'unsupported', verification, capabilities,
      provider?.notes ?? 'This provider is unavailable until it is authorized.');
  }
  if (input.lastLiveFailure || input.degraded) {
    return finish(input.providerId, label, 'degraded', verification, capabilities,
      'The last live call failed. Reconnect or inspect the operation journal.');
  }
  if (input.lastLivePublish && input.lastLiveAuth) {
    return finish(input.providerId, label, 'operational', verification, capabilities,
      'Live publication has succeeded for this destination.');
  }
  if (input.lastLiveAuth) {
    return finish(input.providerId, label, 'live_tested', verification, capabilities,
      'Live authentication succeeded. An authorized disposable post is still required.');
  }
  if (input.authorizationPending) {
    return finish(input.providerId, label, 'awaiting_authorization', verification, capabilities,
      'Finish the provider OAuth or app-review step.');
  }
  if (!input.destinationConfigured) {
    return finish(input.providerId, label, 'not_configured', verification, capabilities,
      'Add this destination on Settings → Integrations.');
  }
  if (!input.secretPresent) {
    return finish(input.providerId, label, 'awaiting_credentials', verification, capabilities,
      'Store the official credential in MCC secure storage.');
  }
  if (verification === 'fixture') {
    return finish(input.providerId, label, 'mock_tested', verification, capabilities,
      'Fixture tests passed. Live authentication has not been verified.');
  }
  return finish(input.providerId, label, 'ready_for_validation', verification, capabilities,
    'Credentials are stored. Run a non-destructive connection check.');
}

function finish(
  providerId: string,
  label: string,
  state: ProviderReadinessState,
  verification: PublishingProviderDescriptor['verification'] | 'none',
  capabilities: string[],
  nextStep: string,
): ProviderReadiness {
  return { providerId, label, state, verification, nextStep, capabilities };
}
