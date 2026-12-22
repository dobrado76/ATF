import type { BillingKind } from '@mmg/domain/workforce';
import { copilotInstallReport } from './copilotInstall.js';

export type WorkforceProviderReport = {
  id: string;
  billing: BillingKind;
  capabilities: string[];
  available: boolean;
  liveVerified: boolean;
  missingTelemetry: string[];
  note: string;
  runtime: 'coding' | 'api' | 'local';
};

export type WorkforceExecutionEvent = {
  category: string;
  title: string;
  confidentiality: 'business' | 'technical';
};

const CATALOG: WorkforceProviderReport[] = [
  {
    id: 'copilot',
    billing: 'subscription',
    capabilities: ['code', 'tests', 'plan', 'sessions', 'delegate', 'operations', 'review', 'writing', 'marketing', 'research', 'knowledge', 'knowledge-wiki', 'design', 'media', 'image'],
    available: true,
    liveVerified: false,
    missingTelemetry: ['assistant_stream', 'tool_call', 'file_diff', 'terminal_output', 'usage', 'permission_request'],
    note: 'Uses the installed GitHub Copilot CLI. Authentication is validated at dispatch; the binary alone is not proof of login.',
    runtime: 'coding',
  },
  {
    id: 'claude_code',
    billing: 'subscription',
    capabilities: ['code', 'tests', 'plan', 'sessions', 'delegate', 'operations', 'review', 'writing', 'marketing', 'research', 'knowledge'],
    available: true,
    liveVerified: false,
    missingTelemetry: ['reported_cost'],
    note: 'Claude Code is a local coding runtime. It is not an Anthropic API key.',
    runtime: 'coding',
  },
  {
    id: 'anthropic',
    billing: 'metered',
    capabilities: ['writing', 'marketing', 'review', 'plan', 'delegate', 'operations', 'research', 'knowledge'],
    available: true,
    liveVerified: false,
    missingTelemetry: ['file_changed', 'command_started'],
    note: 'Anthropic API access is metered and separate from a Claude subscription.',
    runtime: 'api',
  },
  {
    id: 'codex',
    billing: 'subscription',
    capabilities: ['code', 'tests', 'plan', 'sessions', 'review', 'writing', 'marketing', 'research'],
    available: true,
    liveVerified: false,
    missingTelemetry: [],
    note: 'Mocked Codex app-server. Live use needs an explicit opt-in.',
    runtime: 'coding',
  },
  {
    id: 'openai',
    billing: 'metered',
    capabilities: ['writing', 'marketing', 'review', 'plan', 'delegate', 'operations', 'research', 'knowledge', 'design', 'media', 'image'],
    available: true,
    liveVerified: false,
    missingTelemetry: ['command_started', 'file_changed'],
    note: 'OpenAI API is metered. A ChatGPT subscription is not an API credential.',
    runtime: 'api',
  },
  {
    id: 'gemini',
    billing: 'metered',
    capabilities: ['writing', 'marketing', 'plan', 'review', 'research', 'knowledge'],
    available: true,
    liveVerified: false,
    missingTelemetry: ['command_started', 'file_changed'],
    note: 'Gemini API is metered.',
    runtime: 'api',
  },
  {
    id: 'grok',
    billing: 'metered',
    capabilities: ['review', 'writing', 'marketing', 'plan', 'research', 'knowledge', 'code', 'tests'],
    available: true,
    liveVerified: false,
    missingTelemetry: ['command_started', 'file_changed'],
    note: 'xAI API is metered and independent of other providers.',
    runtime: 'api',
  },
  {
    id: 'lm_studio',
    billing: 'local',
    capabilities: ['writing', 'marketing', 'research', 'operations', 'review', 'plan', 'computer_use'],
    available: true,
    liveVerified: false,
    missingTelemetry: ['file_changed', 'command_started', 'test_result'],
    note: 'LM Studio is local inference, not a coding-agent runtime.',
    runtime: 'local',
  },
];

export function listWorkforceProviders(): WorkforceProviderReport[] {
  const copilot = copilotInstallReport();
  return CATALOG.map((provider) => ({
    ...provider,
    available: provider.id === 'copilot' ? copilot.cliOnPath : provider.available,
    capabilities: [...provider.capabilities],
    missingTelemetry: [...provider.missingTelemetry],
    note: provider.id === 'copilot' && copilot.blockedReason ? copilot.blockedReason : provider.note,
  }));
}

export function validateProviderConnection(input: {
  providerId: string;
  live: boolean;
  hasCredential: boolean;
}): { ok: boolean; liveVerified: false; message: string } {
  const provider = CATALOG.find((item) => item.id === input.providerId);
  if (!provider) return { ok: false, liveVerified: false, message: `Unknown provider ${input.providerId}.` };
  if (input.providerId === 'copilot') {
    const status = copilotInstallReport();
    if (!status.cliOnPath) {
      return { ok: false, liveVerified: false, message: status.blockedReason ?? 'GitHub Copilot CLI is not installed.' };
    }
    return {
      ok: false,
      liveVerified: false,
      message: status.blockedReason ?? 'GitHub Copilot login is unverified until a live dispatch succeeds.',
    };
  }
  if (input.live && !input.hasCredential && provider.billing !== 'local') {
    return { ok: false, liveVerified: false, message: `${provider.id} rejected the connection. No credential is stored, and nothing was sent.` };
  }
  if (input.live) {
    return {
      ok: false,
      liveVerified: false,
      message: `${provider.id} has no live adapter in this build. The check did not call the network.`,
    };
  }
  return { ok: true, liveVerified: false, message: `${provider.id} mock connection is available. This is not live verification.` };
}

export function cancelProviderExecution(providerId: string): { supported: false; message: string } {
  return {
    supported: false,
    message: `${providerId} cannot confirm a stop from this build. The cancel request stays unconfirmed.`,
  };
}

export function providerUsage(providerId: string): {
  providerId: string;
  billingKind: BillingKind;
  reportedCost?: number;
  estimatedCost?: number;
  costPrecision: 'unknown';
  missingTelemetry: string[];
} {
  const provider = CATALOG.find((item) => item.id === providerId);
  return {
    providerId,
    billingKind: provider?.billing ?? 'unknown',
    costPrecision: 'unknown',
    missingTelemetry: provider ? [...provider.missingTelemetry, 'reported_cost'] : ['provider'],
  };
}

export function executeMockProvider(input: {
  providerId: string;
  taskTitle: string;
  live: boolean;
  hasCredential: boolean;
}): { ok: true; events: WorkforceExecutionEvent[]; sessionId: string; liveVerified: false; missingTelemetry: string[] } | { ok: false; message: string } {
  const provider = CATALOG.find((item) => item.id === input.providerId);
  if (!provider) return { ok: false, message: `Unknown provider ${input.providerId}.` };
  if (input.live) {
    if (!input.hasCredential && provider.billing !== 'local') {
      return { ok: false, message: `${provider.id} has no stored credential. Nothing was sent.` };
    }
    return {
      ok: false,
      message: `${provider.id} live execution is not connected in this build. The mock path did not call the network, and this run is not live-verified.`,
    };
  }
  return {
    ok: true,
    liveVerified: false,
    sessionId: `mock-${provider.id}`,
    missingTelemetry: provider.missingTelemetry,
    events: [
      { category: 'execution_started', title: `${provider.id} started ${input.taskTitle}`, confidentiality: 'business' },
      { category: 'test_result', title: 'Mock evidence recorded. This is not a live provider verification.', confidentiality: 'technical' },
    ],
  };
}
