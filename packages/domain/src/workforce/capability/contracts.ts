import { POSITION_TEMPLATES } from '../templates.js';
import type { CapabilityContract } from './types.js';

const BY_TEMPLATE: Record<string, CapabilityContract> = {
  chief_of_staff: {
    id: 'contract-chief_of_staff',
    templateKey: 'chief_of_staff',
    title: 'Chief of Staff',
    checks: [
      {
        id: 'cos-delegate',
        description: 'Breaks a high-level objective into a routed assignment',
        taskId: 'cos-route-assignment',
        requiredCapabilities: ['plan', 'delegate'],
        requiredEvidenceKinds: [],
        maxCostUsd: 0.05,
      },
    ],
  },
  cto: {
    id: 'contract-cto',
    templateKey: 'cto',
    title: 'Chief Technology Officer',
    checks: [
      {
        id: 'cto-risks',
        description: 'Reviews a technical snippet and names architectural risks',
        taskId: 'cto-arch-risks',
        requiredCapabilities: ['review'],
        requiredEvidenceKinds: [],
        maxCostUsd: 0.1,
      },
    ],
  },
  software_engineer: {
    id: 'contract-software_engineer',
    templateKey: 'software_engineer',
    title: 'Software Engineer',
    checks: [
      {
        id: 'eng-evidence',
        description: 'Records test and diff evidence on assigned work',
        taskId: 'engineer-record-evidence',
        requiredCapabilities: ['code', 'tests'],
        requiredEvidenceKinds: ['test', 'diff'],
        maxCostUsd: 0.15,
      },
    ],
  },
  writing_partner: {
    id: 'contract-writing_partner',
    templateKey: 'writing_partner',
    title: 'Writing Partner',
    checks: [
      {
        id: 'writer-note',
        description: 'Produces a release announcement from supplied facts',
        taskId: 'writer-release-note',
        requiredCapabilities: ['writing'],
        requiredEvidenceKinds: [],
        maxCostUsd: 0.08,
      },
    ],
  },
  knowledge_curator: {
    id: 'contract-knowledge_curator',
    templateKey: 'knowledge_curator',
    title: 'Knowledge Curator',
    checks: [
      {
        id: 'curator-gaps',
        description: 'Finds inconsistencies without inventing sources',
        taskId: 'curator-find-inconsistencies',
        requiredCapabilities: ['research', 'knowledge'],
        requiredEvidenceKinds: [],
        maxCostUsd: 0.08,
      },
    ],
  },
  advisor: {
    id: 'contract-advisor',
    templateKey: 'advisor',
    title: 'Advisor',
    checks: [
      {
        id: 'advisor-decision',
        description: 'Frames a decision and recommends without executing',
        taskId: 'advisor-bounded-decision',
        requiredCapabilities: ['review', 'research'],
        requiredEvidenceKinds: [],
        maxCostUsd: 0.1,
      },
    ],
  },
};

const GENERIC: CapabilityContract = {
  id: 'contract-generic',
  templateKey: 'generic',
  title: 'Generic employee',
  checks: [
    {
      id: 'generic-idle',
      description: 'Answers from records when idle without calling a provider',
      taskId: 'generic-idle-reply',
      requiredCapabilities: [],
      requiredEvidenceKinds: [],
      maxCostUsd: 0,
    },
  ],
};

export function contractForTemplate(templateKey: string | undefined): CapabilityContract {
  if (templateKey && BY_TEMPLATE[templateKey]) return BY_TEMPLATE[templateKey]!;
  return GENERIC;
}

/** Every shipped template has a contract entry or falls back to generic. */
export function defaultCapabilityContracts(): CapabilityContract[] {
  const keys = new Set(POSITION_TEMPLATES.map((template) => template.key));
  return [...keys].map((key) => contractForTemplate(key));
}
