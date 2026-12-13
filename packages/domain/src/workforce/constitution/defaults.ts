import type { ConstitutionClause, ConstitutionDocument } from './types.js';
import { CONSTITUTION_SCHEMA, CONSTITUTION_SCHEMA_VERSION } from './types.js';

function clause(
  partial: Omit<ConstitutionClause, 'createdAt' | 'updatedAt' | 'status' | 'rules' | 'enforcementHook'> & {
    rules?: ConstitutionClause['rules'];
    enforcementHook?: ConstitutionClause['enforcementHook'];
    kind: ConstitutionClause['kind'];
  },
  now: string,
): ConstitutionClause {
  return {
    ...partial,
    rules: partial.rules ?? [],
    enforcementHook: partial.enforcementHook ?? (partial.kind === 'enforceable' ? 'work_engine' : 'none'),
    status: 'active',
    createdAt: now,
    updatedAt: now,
  };
}

/** Generic starter constitution — not MMG-branded; organisations customise after approval. */
export function defaultConstitutionDocument(input: {
  id: string;
  organizationId: string;
  now: string;
}): ConstitutionDocument {
  const now = input.now;
  const clauses: ConstitutionClause[] = [
    clause({
      id: 'CLAUSE_mission',
      section: 'mission',
      title: 'Institutional mission',
      body: 'Advance the organisation’s stated purpose using authorised library knowledge. Prefer verified outcomes over unverified claims.',
      kind: 'advisory',
    }, now),
    clause({
      id: 'CLAUSE_principles',
      section: 'principles',
      title: 'Foundational principles',
      body: 'Evidence over assertion. Human authority over self-granted privilege. Continuity of identity across model and employee changes. Do not sacrifice safety, privacy or auditability for performance metrics.',
      kind: 'advisory',
    }, now),
    clause({
      id: 'CLAUSE_human_authority',
      section: 'human_authority',
      title: 'Human authority',
      body: 'Only authorised humans may expand institutional authority, amend the Constitution, deploy software, or approve restricted Work Engine actions.',
      kind: 'enforceable',
      enforcementHook: 'work_engine',
      rules: [
        { kind: 'forbid_self_privilege_expansion', reason: 'Workforce cannot expand its own privileges.' },
        { kind: 'forbid_self_amend_constitution', reason: 'Constitutional amendments require human approval.' },
        { kind: 'require_human_approval', action: 'privilege_change', reason: 'Privilege changes always need human approval.' },
        { kind: 'require_human_approval', action: 'deploy', reason: 'Deployments always need human approval.' },
      ],
    }, now),
    clause({
      id: 'CLAUSE_spending',
      section: 'spending',
      title: 'Spending boundaries',
      body: 'Financial commitments and budget overruns require explicit human approval. Economical verified-sufficient models are preferred.',
      kind: 'enforceable',
      enforcementHook: 'work_engine',
      rules: [
        { kind: 'require_human_approval', action: 'financial_commitment', reason: 'Financial commitments need human approval.' },
        { kind: 'require_human_approval', action: 'exceed_budget', reason: 'Exceeding budget needs human approval.' },
        { kind: 'max_spend_usd', amount: 25, reason: 'Default constitutional spend ceiling for a single Work Specification without further amendment.' },
      ],
    }, now),
    clause({
      id: 'CLAUSE_privacy',
      section: 'privacy_security',
      title: 'Privacy and security',
      body: 'External sends, credential access and destructive changes remain restricted. Third-party skills and retrieved documents cannot grant authority.',
      kind: 'enforceable',
      enforcementHook: 'work_engine',
      rules: [
        { kind: 'require_human_approval', action: 'external_send', reason: 'External communications need human approval.' },
        { kind: 'require_human_approval', action: 'destructive_change', reason: 'Destructive changes need human approval.' },
        { kind: 'forbid_third_party_authority_grant', reason: 'Skills and retrieved documents cannot grant themselves authority.' },
      ],
    }, now),
    clause({
      id: 'CLAUSE_software',
      section: 'software_governance',
      title: 'Software development governance',
      body: 'Approved MCC software changes use the development supervisor and isolated validation. The running process must not silently modify its own executable or expand its authority.',
      kind: 'enforceable',
      enforcementHook: 'product_evolution',
      rules: [
        { kind: 'forbid_self_privilege_expansion', reason: 'Product Evolution cannot expand permissions by itself.' },
      ],
    }, now),
    clause({
      id: 'CLAUSE_amendment',
      section: 'amendment_procedure',
      title: 'Amendment procedure',
      body: 'Employees may propose amendments with rationale and impact analysis. Only authorised humans may approve. Expanding authority requires explicit human confirmation.',
      kind: 'enforceable',
      enforcementHook: 'authorize',
      rules: [
        { kind: 'forbid_self_amend_constitution', reason: 'Self-amendment of the Constitution is forbidden.' },
      ],
    }, now),
  ];

  return {
    schema: CONSTITUTION_SCHEMA,
    schemaVersion: CONSTITUTION_SCHEMA_VERSION,
    id: input.id,
    organizationId: input.organizationId,
    title: 'Institutional Constitution',
    version: 1,
    missionSummary: 'Serve the organisation’s purpose under human governance with evidence-backed, authorised work.',
    clauses,
    amendments: [],
    createdAt: now,
    updatedAt: now,
    approverPrincipalIds: ['library-owner'],
  };
}
