import type { SkillRecord } from './skills.js';
import type { SkillBankEntry } from './skillsBank.js';

export type RuntimeCapability =
  | 'instruction'
  | 'resource_files'
  | 'shell'
  | 'filesystem_read'
  | 'filesystem_write'
  | 'network'
  | 'native_skill_dirs'
  | 'mcp_tools';

export type RuntimeCapabilities = {
  id: string;
  label: string;
  known: boolean;
  capabilities: Partial<Record<RuntimeCapability, boolean | 'unknown'>>;
};

export type CompatibilityStatus = 'compatible' | 'limited' | 'incompatible' | 'unknown';

export type CompatibilityFinding = {
  capability: RuntimeCapability;
  status: 'available' | 'missing' | 'unknown';
  detail: string;
};

export type CompatibilityResult = {
  status: CompatibilityStatus;
  findings: CompatibilityFinding[];
  summary: string;
};

export type SkillRuntimeAdapter = {
  id: string;
  label: string;
  getCapabilities(): RuntimeCapabilities;
  assessCompatibility(skill: Pick<SkillRecord, 'id' | 'scriptPaths' | 'description' | 'title'>): CompatibilityResult;
};

const PROVIDER_MATRIX: Record<string, RuntimeCapabilities> = {
  copilot: {
    id: 'copilot',
    label: 'GitHub Copilot',
    known: true,
    capabilities: {
      instruction: true,
      resource_files: true,
      shell: true,
      filesystem_read: true,
      filesystem_write: true,
      network: true,
      native_skill_dirs: true,
      mcp_tools: true,
    },
  },
  claude_code: {
    id: 'claude_code',
    label: 'Claude Code',
    known: true,
    capabilities: {
      instruction: true,
      resource_files: true,
      shell: true,
      filesystem_read: true,
      filesystem_write: true,
      network: true,
      native_skill_dirs: true,
      mcp_tools: true,
    },
  },
  codex: {
    id: 'codex',
    label: 'OpenAI Codex',
    known: true,
    capabilities: {
      instruction: true,
      resource_files: true,
      shell: true,
      filesystem_read: true,
      filesystem_write: true,
      network: true,
      native_skill_dirs: true,
      mcp_tools: 'unknown',
    },
  },
  openai: {
    id: 'openai',
    label: 'OpenAI API',
    known: true,
    capabilities: {
      instruction: true,
      resource_files: false,
      shell: false,
      filesystem_read: false,
      filesystem_write: false,
      network: false,
      native_skill_dirs: false,
      mcp_tools: false,
    },
  },
  grok: {
    id: 'grok',
    label: 'Grok',
    known: false,
    capabilities: {
      instruction: true,
      resource_files: 'unknown',
      shell: 'unknown',
      filesystem_read: 'unknown',
      filesystem_write: 'unknown',
      network: 'unknown',
      native_skill_dirs: 'unknown',
      mcp_tools: 'unknown',
    },
  },
  mock: {
    id: 'mock',
    label: 'Mock',
    known: true,
    capabilities: {
      instruction: true,
      resource_files: false,
      shell: false,
      filesystem_read: false,
      filesystem_write: false,
      network: false,
      native_skill_dirs: false,
      mcp_tools: false,
    },
  },
};

function inferRequiredCapabilities(skill: Pick<SkillRecord, 'scriptPaths'>): RuntimeCapability[] {
  const required: RuntimeCapability[] = ['instruction'];
  if (skill.scriptPaths?.length) {
    required.push('shell', 'filesystem_read');
  }
  return required;
}

export function capabilitiesForProvider(providerId: string): RuntimeCapabilities {
  const key = providerId.trim().toLowerCase();
  return PROVIDER_MATRIX[key] ?? {
    id: key || 'unknown',
    label: providerId || 'Unknown runtime',
    known: false,
    capabilities: {
      instruction: 'unknown',
      resource_files: 'unknown',
      shell: 'unknown',
      filesystem_read: 'unknown',
      filesystem_write: 'unknown',
      network: 'unknown',
      native_skill_dirs: 'unknown',
      mcp_tools: 'unknown',
    },
  };
}

export function assessSkillCompatibility(
  skill: Pick<SkillRecord, 'id' | 'scriptPaths' | 'description' | 'title'>,
  providerId: string,
): CompatibilityResult {
  const runtime = capabilitiesForProvider(providerId);
  const required = inferRequiredCapabilities(skill);
  const findings: CompatibilityFinding[] = required.map((capability) => {
    const value = runtime.capabilities[capability];
    if (value === true) return { capability, status: 'available' as const, detail: `${capability} available` };
    if (value === false) return { capability, status: 'missing' as const, detail: `${capability} not available on ${runtime.label}` };
    return { capability, status: 'unknown' as const, detail: `${capability} not verified for ${runtime.label}` };
  });
  const missing = findings.filter((item) => item.status === 'missing');
  const unknown = findings.filter((item) => item.status === 'unknown');
  if (missing.length && missing.some((item) => item.capability === 'instruction')) {
    return { status: 'incompatible', findings, summary: 'Runtime cannot load skill instructions.' };
  }
  if (missing.length) {
    return {
      status: 'limited',
      findings,
      summary: `Limited: missing ${missing.map((item) => item.capability).join(', ')}. Instructions may still be useful.`,
    };
  }
  if (unknown.length || !runtime.known) {
    return { status: 'unknown', findings, summary: 'Compatibility not fully verified for this runtime.' };
  }
  return { status: 'compatible', findings, summary: 'Compatible with this runtime.' };
}

export function createSkillRuntimeAdapter(providerId: string): SkillRuntimeAdapter {
  const caps = capabilitiesForProvider(providerId);
  return {
    id: caps.id,
    label: caps.label,
    getCapabilities: () => capabilitiesForProvider(providerId),
    assessCompatibility: (skill) => assessSkillCompatibility(skill, providerId),
  };
}

export function summariseBankCompatibility(
  skills: readonly SkillBankEntry[],
  providerId: string,
): Array<{ skillId: string; result: CompatibilityResult }> {
  return skills.map((skill) => ({
    skillId: skill.id,
    result: assessSkillCompatibility(skill, providerId),
  }));
}
