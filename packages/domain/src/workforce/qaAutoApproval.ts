/**
 * QA-driven Engineering auto-approval policy (pure, browser-safe).
 *
 * The QA Engineer (`qa_engineer`, any name) independently verifies Engineering work, iterates
 * with the assignee inside the department on objective failures, and may auto-merge objectively
 * verifiable work into LOCAL `main` when QA proves completion with high confidence.
 * Work that is qualitative/subjective (visual/UX judgment, product direction), where QA cannot
 * verify end-to-end with high confidence, or that touches a hard owner-required boundary always
 * escalates to Owner Approve.
 * Nothing here pushes, publishes, deploys or approves an external action — a QA auto-merge only
 * ever lands a `wf/*` branch on the local `main` checkout.
 *
 * Owner of the policy: this module. The desktop `workforceService` calls it; it keeps no copy.
 */
import {
  QA_ENGINEER_TEMPLATE_KEY,
  QA_EVIDENCE_KIND,
  type QaCandidateEmployee,
  type QaCandidatePosition,
  type QaConfidence,
  type QaEvidenceItem,
  type QaVerifiability,
} from './qaGate.js';

export type { QaConfidence, QaVerifiability };

/** Standing authority the owner grants to a QA Engineer. Off unless granted. */
export const APPROVE_ENGINEERING_QA = 'approve_engineering_qa';
export const APPROVE_ENGINEERING_QA_LABEL = 'Approve & merge objectively verifiable Engineering work (QA)';

/** QA verification rounds before the work is escalated to the owner. */
export const DEFAULT_MAX_QA_ROUNDS = 2;
export const DEFAULT_LARGE_DIFF_MAX_FILES = 12;
export const DEFAULT_LARGE_DIFF_MAX_LINES = 600;

export type EngineeringApprovalTier = 'qa_autonomous' | 'owner_required';

export type ApprovalTierThresholds = {
  maxFiles: number;
  maxLines: number;
  maxQaRounds: number;
};

export const DEFAULT_APPROVAL_THRESHOLDS: ApprovalTierThresholds = {
  maxFiles: DEFAULT_LARGE_DIFF_MAX_FILES,
  maxLines: DEFAULT_LARGE_DIFF_MAX_LINES,
  maxQaRounds: DEFAULT_MAX_QA_ROUNDS,
};

export type ApprovalTierInput = {
  title: string;
  criteria?: string;
  files: readonly string[];
  /** Added + removed lines across the branch diff. */
  lineDelta?: number;
  /** Task carries an explicit `require_owner_approval` flag. */
  explicitOwnerReview?: boolean;
  /** QA verification rounds that already failed on this branch. */
  qaFailedRounds?: number;
  thresholds?: Partial<ApprovalTierThresholds>;
};

export type ApprovalTierResult = {
  /** Hard boundary tier (`owner_required` if any hard boundary is touched; otherwise eligible for QA two-axis gate). */
  tier: EngineeringApprovalTier;
  /** Static verifiability signal from the assignment before QA's own verification report. */
  verifiability: QaVerifiability;
  /** Stable machine categories, e.g. `security_auth`, `schema_storage`. */
  categories: string[];
  /** Explicit, human-readable hard-boundary reasons. Empty when no hard boundary is touched. */
  reasons: string[];
  /** Human-readable reason if the assignment itself signals qualitative/subjective judgment. */
  verifiabilityReason?: string;
};

export type QaVerificationAssessment = {
  verifiability?: QaVerifiability;
  qaConfidence?: QaConfidence;
  confidenceReason?: string;
  /** Acceptance criteria objectively verified by QA with concrete passing test/check proof. */
  verifiedCriteria?: readonly string[];
  /** Qualitative, subjective, or unverifiable criteria that require Owner judgment. */
  subjectiveOrUnverifiedCriteria?: readonly string[];
};

export const REQUIRE_OWNER_APPROVAL_FLAG = 'require_owner_approval';

/**
 * A task is flagged when its assignment carries `{ kind: 'flag', ref: 'require_owner_approval' }` evidence,
 * or its acceptance criteria / title contain the literal token `require_owner_approval`.
 */
export function hasRequireOwnerApprovalFlag(input: {
  evidence?: readonly QaEvidenceItem[];
  title?: string;
  criteria?: string;
}): boolean {
  if ((input.evidence ?? []).some((item) => item.kind === 'flag' && item.ref === REQUIRE_OWNER_APPROVAL_FLAG)) return true;
  return `${input.title ?? ''}\n${input.criteria ?? ''}`.includes(REQUIRE_OWNER_APPROVAL_FLAG);
}

type PathRule = { category: string; label: string; test: RegExp };

/** Matched against the lower-cased, forward-slash path. Deliberately conservative: a false positive only escalates. */
const PATH_RULES: PathRule[] = [
  {
    category: 'security_auth',
    label: 'security, authentication, credentials, install authorisation or library access policy',
    test: /auth(?!or(?:s|ed|ing)?\b)|security|credential|secret|keychain|safestorage|install[-_ ]?auth|library[-_ ]?access|permission[-_ ]?polic/,
  },
  {
    category: 'autonomy_policy',
    label: 'autonomy policy or QA approval policy',
    test: /autonomy|workforce\/qaautoapproval|workforce\/qagate|\.github\/copilot-instructions\.md|architecture-conformance/,
  },
  {
    category: 'schema_storage',
    label: 'JSON schemas, canonical storage or library loading/migration',
    test: /^packages\/schemas\/|\.schema\.json$|loadlibrary|initlibrary|\/migrations?\//,
  },
  {
    category: 'build_packaging',
    label: 'build, packaging, dependencies or supervisor core',
    test: /electron\.vite\.config|electron-builder|forge\.config|(^|\/)packaging\/|mmg-supervisor|supervisor(client)?\.[cm]?[jt]s$|(^|\/)package(-lock)?\.json$|(^|\/)\.github\/workflows\//,
  },
  {
    category: 'external_actions',
    label: 'outbound publishing or human-approval (HITL) external actions',
    test: /marketingpublishing|publishingexecutor|hitl|human-in-the-loop|localpublishqueue/,
  },
];

type TextRule = { category: string; label: string; test: RegExp };

const TEXT_RULES: TextRule[] = [
  {
    category: 'security_auth',
    label: 'security, authentication, credentials, install authorisation or library access',
    test: /\b(security|authenticat\w*|authoris(?:e|ation)|authoriz(?:e|ation)|credentials?|passwords?|oauth|api keys?|install[- ]auth\w*|library[- ]access)\b/i,
  },
  { category: 'autonomy_policy', label: 'autonomy policy', test: /\bautonomy (?:polic\w*|level\w*)\b/i },
  {
    category: 'schema_storage',
    label: 'schema or canonical storage migration',
    test: /\b(json schemas?|schema migration|storage migration|migrate (?:the )?library|canonical storage)\b/i,
  },
  {
    category: 'build_packaging',
    label: 'packaging or supervisor',
    test: /\b(packaging|installer|electron[- ]builder|supervisor core|electron\.vite\.config)\b/i,
  },
  {
    category: 'external_actions',
    label: 'publishing or external actions',
    test: /\b(publish(?:ing)? (?:service|executor)|git push|push to origin|deploy(?:ment)?|send(?:ing)? (?:an? )?(?:email|post))\b/i,
  },
];

const QUALITATIVE_TEXT_RULE = /\b(visual\s+polish|ux\s+polish|ui\s+polish|look\s+and\s+feel|aesthetics?|visual\s+hierarchy|visual\s+appeal|brand\s+(?:feel|voice|tone)|copy\s+tone|product\s+direction|design\s+direction|subjective|ux\s+taste|visual\s+taste|feel\s+right|looks?\s+(?:good|clean|balanced|better|nice|polished))\b/i;

function normalizePath(file: string): string {
  return file.replace(/\\/g, '/').replace(/^\.\//, '').trim().toLowerCase();
}

/**
 * Classifies an Engineering branch against hard owner-required boundaries and detects
 * static qualitative/subjective signals from the assignment text.
 * `qa_autonomous` means no hard boundary was touched; auto-merge still requires
 * `objective_testable` verifiability + `high` QA confidence + `approve_engineering_qa` authority.
 */
export function classifyEngineeringApprovalTier(input: ApprovalTierInput): ApprovalTierResult {
  const thresholds: ApprovalTierThresholds = { ...DEFAULT_APPROVAL_THRESHOLDS, ...(input.thresholds ?? {}) };
  const categories = new Set<string>();
  const reasons: string[] = [];
  const add = (category: string, reason: string) => {
    categories.add(category);
    if (!reasons.includes(reason)) reasons.push(reason);
  };

  if (input.explicitOwnerReview) add('explicit_flag', 'Task is flagged require_owner_approval.');

  const hits = new Map<string, string[]>();
  for (const raw of input.files) {
    const file = normalizePath(raw);
    if (!file) continue;
    for (const rule of PATH_RULES) {
      if (rule.test.test(file)) hits.set(rule.category, [...(hits.get(rule.category) ?? []), raw.replace(/\\/g, '/')]);
    }
  }
  for (const rule of PATH_RULES) {
    const matched = hits.get(rule.category);
    if (!matched?.length) continue;
    const shown = matched.slice(0, 3).join(', ');
    add(rule.category, `Touches ${rule.label}: ${shown}${matched.length > 3 ? ` (+${matched.length - 3} more)` : ''}.`);
  }

  const text = `${input.title}\n${input.criteria ?? ''}`;
  for (const rule of TEXT_RULES) {
    if (categories.has(rule.category)) continue;
    if (rule.test.test(text)) add(rule.category, `Assignment mentions ${rule.label}.`);
  }

  if (input.files.length > thresholds.maxFiles) {
    add('large_diff', `Large cross-cutting change: ${input.files.length} files (limit ${thresholds.maxFiles}).`);
  }
  if ((input.lineDelta ?? 0) > thresholds.maxLines) {
    add('large_diff', `Large cross-cutting change: ${input.lineDelta} changed lines (limit ${thresholds.maxLines}).`);
  }

  if ((input.qaFailedRounds ?? 0) >= thresholds.maxQaRounds) {
    add('qa_rounds_exceeded', `QA found problems in ${input.qaFailedRounds} verification round(s) (limit ${thresholds.maxQaRounds}).`);
  }

  const qualitativeMatch = QUALITATIVE_TEXT_RULE.exec(text);
  const verifiability: QaVerifiability = qualitativeMatch ? 'qualitative_subjective' : 'objective_testable';
  const verifiabilityReason = qualitativeMatch
    ? `Assignment calls for qualitative/subjective judgment (“${qualitativeMatch[0]}”).`
    : undefined;

  return {
    tier: reasons.length ? 'owner_required' : 'qa_autonomous',
    verifiability,
    categories: [...categories],
    reasons,
    ...(verifiabilityReason ? { verifiabilityReason } : {}),
  };
}

/* ---------------------------------------------------------------- authority */

export type QaApproverEmployee = QaCandidateEmployee & {
  unitId?: string;
  standingAuthority?: readonly string[];
  actorKind?: string;
};

export type QaApproverUnit = { id: string; parentUnitId?: string };

export type QaApproverSnapshot = {
  employees: readonly QaApproverEmployee[];
  positions: readonly QaCandidatePosition[];
  units?: readonly QaApproverUnit[];
};

export function hasQaApprovalAuthority(employee: { standingAuthority?: readonly string[] } | undefined): boolean {
  return Boolean(employee?.standingAuthority?.includes(APPROVE_ENGINEERING_QA));
}

/** Same department: same unit, or a direct parent/child unit (e.g. Engineering and a sub-team). */
export function inSameDepartment(
  a: { unitId?: string } | undefined,
  b: { unitId?: string } | undefined,
  units: readonly QaApproverUnit[] = [],
): boolean {
  if (!a?.unitId || !b?.unitId) return false;
  if (a.unitId === b.unitId) return true;
  const parentOf = (id: string) => units.find((unit) => unit.id === id)?.parentUnitId;
  return parentOf(a.unitId) === b.unitId || parentOf(b.unitId) === a.unitId;
}

export type QaSelection = {
  qaEngineer: QaApproverEmployee;
  sameDepartment: boolean;
  authorityGranted: boolean;
  /** Why auto-approval is unavailable. Empty when granted. */
  authorityNote: string;
};

/**
 * Picks the active QA Engineer for a task (never the implementing engineer).
 * Prefers a same-department QA Engineer who holds `approve_engineering_qa`, then any same-department one,
 * then any active QA Engineer (verification still runs, but cannot auto-approve).
 */
export function selectQaEngineer(snapshot: QaApproverSnapshot, assigneeEmployeeId: string): QaSelection | undefined {
  const qaPositionIds = new Set(
    snapshot.positions
      .filter((pos) => pos.templateKey === QA_ENGINEER_TEMPLATE_KEY && pos.status !== 'archived' && pos.status !== 'inactive')
      .map((pos) => pos.id),
  );
  if (!qaPositionIds.size) return undefined;
  const assignee = snapshot.employees.find((emp) => emp.id === assigneeEmployeeId);
  const candidates = snapshot.employees
    .filter((emp) => emp.status === 'active' && emp.id !== assigneeEmployeeId && Boolean(emp.positionId && qaPositionIds.has(emp.positionId)))
    .map((qaEngineer) => {
      const sameDepartment = inSameDepartment(qaEngineer, assignee, snapshot.units);
      const granted = hasQaApprovalAuthority(qaEngineer);
      const authorityGranted = sameDepartment && granted;
      const authorityNote = authorityGranted
        ? ''
        : !granted
          ? `${qaEngineer.name || qaEngineer.title || 'QA Engineer'} has not been granted ${APPROVE_ENGINEERING_QA}.`
          : `${qaEngineer.name || qaEngineer.title || 'QA Engineer'} is not in the assignee's department.`;
      return { qaEngineer, sameDepartment, authorityGranted, authorityNote, rank: authorityGranted ? 0 : sameDepartment ? 1 : 2 };
    })
    .sort((a, b) => a.rank - b.rank);
  const best = candidates[0];
  if (!best) return undefined;
  const { rank: _rank, ...selection } = best;
  return selection;
}

/* ---------------------------------------------------------------- decision */

export type QaGateDecision =
  /** QA passed, objectively verifiable with high-confidence test proof, no hard boundary, authority granted: land on local main. */
  | {
    action: 'auto_merge';
    tier: EngineeringApprovalTier;
    verifiability: QaVerifiability;
    qaConfidence: QaConfidence;
    reasons: string[];
    verifiedCriteria: string[];
    subjectiveOrUnverifiedCriteria: string[];
  }
  /** QA failed with rounds left: send objective findings back to the assignee on the same branch. */
  | {
    action: 'bounce';
    round: number;
    maxRounds: number;
    reasons: string[];
  }
  /** QA passed objective checks, but the Owner must decide (hard boundary, qualitative/mixed criteria, non-high confidence, or missing authority). */
  | {
    action: 'owner_review';
    tier: EngineeringApprovalTier;
    verifiability: QaVerifiability;
    qaConfidence: QaConfidence;
    reasons: string[];
    verifiedCriteria: string[];
    subjectiveOrUnverifiedCriteria: string[];
  }
  /** QA failed and rounds are exhausted: the owner gets QA's failure report. */
  | {
    action: 'escalate_owner';
    round: number;
    maxRounds: number;
    reasons: string[];
  };

function cleanItems(items: readonly string[] | undefined): string[] {
  return (items ?? []).map((item) => item.trim()).filter(Boolean);
}

/**
 * Decides what happens after one QA verification using the two-axis model
 * (`verifiability` x `qaConfidence`) plus hard owner-required boundaries and standing authority.
 * `failedRoundsBefore` counts earlier failed rounds; this verification is round `failedRoundsBefore + 1`.
 */
export function decideQaGateOutcome(input: {
  verdict: 'pass' | 'fail';
  tier: ApprovalTierResult;
  authorityGranted: boolean;
  authorityNote?: string;
  failedRoundsBefore: number;
  maxQaRounds?: number;
  /** Whether automated unit/regression/build checks actually ran and passed. Defaults to true when omitted. */
  automatedChecksPassed?: boolean;
  assessment?: QaVerificationAssessment;
}): QaGateDecision {
  const maxRounds = Math.max(1, input.maxQaRounds ?? DEFAULT_MAX_QA_ROUNDS);
  const round = input.failedRoundsBefore + 1;

  if (input.verdict === 'fail') {
    if (round < maxRounds) return { action: 'bounce', round, maxRounds, reasons: [] };
    return {
      action: 'escalate_owner',
      round,
      maxRounds,
      reasons: [`QA still found problems after ${round} verification round(s).`, ...input.tier.reasons.filter((r) => !/^QA found problems/.test(r))],
    };
  }

  const verifiedCriteria = cleanItems(input.assessment?.verifiedCriteria);
  const subjectiveOrUnverifiedCriteria = cleanItems(input.assessment?.subjectiveOrUnverifiedCriteria);
  const reportedVerifiability = input.assessment?.verifiability;
  const reportedConfidence = input.assessment?.qaConfidence;
  const confidenceReason = input.assessment?.confidenceReason?.trim();

  // Conservative effective verifiability: static qualitative signal or QA's subjective/mixed report prevents auto-merge.
  const verifiability: QaVerifiability =
    reportedVerifiability === 'qualitative_subjective' || input.tier.verifiability === 'qualitative_subjective'
      ? 'qualitative_subjective'
      : reportedVerifiability === 'mixed' || input.tier.verifiability === 'mixed' || subjectiveOrUnverifiedCriteria.length > 0
        ? 'mixed'
        : reportedVerifiability === 'objective_testable'
          ? 'objective_testable'
          : 'mixed';

  // Conservative effective confidence: high confidence requires passing automated checks + concrete test/check proof + no unverified subjective criteria.
  const checksOk = input.automatedChecksPassed !== false;
  let qaConfidence: QaConfidence = reportedConfidence ?? 'low';
  if (!checksOk) {
    qaConfidence = 'low';
  } else if (qaConfidence === 'high' && (verifiedCriteria.length === 0 || subjectiveOrUnverifiedCriteria.length > 0)) {
    qaConfidence = 'medium';
  }

  // 1. Hard owner-required boundaries always escalate to Owner, even when tests pass with high confidence.
  if (input.tier.tier === 'owner_required') {
    return {
      action: 'owner_review',
      tier: input.tier.tier,
      verifiability,
      qaConfidence,
      reasons: input.tier.reasons,
      verifiedCriteria,
      subjectiveOrUnverifiedCriteria,
    };
  }

  // 2. Standing authority gate.
  if (!input.authorityGranted) {
    return {
      action: 'owner_review',
      tier: input.tier.tier,
      verifiability,
      qaConfidence,
      reasons: [input.authorityNote?.trim() || `QA Engineer does not hold ${APPROVE_ENGINEERING_QA}.`],
      verifiedCriteria,
      subjectiveOrUnverifiedCriteria,
    };
  }

  // 3. Two-axis gate: require objective_testable AND high QA confidence backed by concrete passing test/check evidence.
  const gateReasons: string[] = [];
  if (verifiability === 'qualitative_subjective') {
    gateReasons.push(
      input.tier.verifiabilityReason
        ?? 'Requires Owner judgment: task involves qualitative/subjective criteria that cannot be auto-approved by QA.',
    );
  } else if (verifiability === 'mixed') {
    if (!reportedVerifiability) {
      gateReasons.push('QA did not attest objective_testable verifiability.');
    } else if (subjectiveOrUnverifiedCriteria.length > 0) {
      gateReasons.push('Mixed verifiability: some criteria require qualitative/subjective Owner judgment.');
    } else {
      gateReasons.push('Mixed verifiability: not all acceptance criteria are objectively testable.');
    }
  }

  if (qaConfidence !== 'high') {
    if (!checksOk) {
      gateReasons.push('Automated checks did not pass.');
    } else if (!reportedConfidence) {
      gateReasons.push('QA did not report high confidence with passing test/check evidence.');
    } else if (reportedConfidence === 'high' && verifiedCriteria.length === 0) {
      gateReasons.push('QA reported high confidence but cited no concrete passing test/check evidence covering the acceptance criteria.');
    } else if (reportedConfidence === 'high' && subjectiveOrUnverifiedCriteria.length > 0) {
      gateReasons.push('Unverified or subjective criteria remain for Owner judgment.');
    } else {
      gateReasons.push(
        `QA confidence is ${qaConfidence} (high confidence with passing test/check evidence is required for auto-merge)${confidenceReason ? `: ${confidenceReason}` : '.'}`,
      );
    }
  }

  if (gateReasons.length > 0) {
    return {
      action: 'owner_review',
      tier: input.tier.tier,
      verifiability,
      qaConfidence,
      reasons: gateReasons,
      verifiedCriteria,
      subjectiveOrUnverifiedCriteria,
    };
  }

  return {
    action: 'auto_merge',
    tier: input.tier.tier,
    verifiability,
    qaConfidence,
    reasons: [],
    verifiedCriteria,
    subjectiveOrUnverifiedCriteria,
  };
}

/* ---------------------------------------------------------------- visibility */

export const QA_LOOP_EVIDENCE_KIND = 'qa_loop';

export type QaLoopState = 'verifying' | 'iterating' | 'auto_merged' | 'escalated';
export type QaLoopTone = 'info' | 'warn' | 'ok' | 'danger';

export type QaLoopStatus = {
  state: QaLoopState;
  round: number;
  maxRounds: number;
  /** For `escalated`: the first reason the owner is needed. */
  reason?: string;
  label: string;
  tone: QaLoopTone;
  /** Full note (all reasons / QA summary). */
  detail?: string;
  /** Criteria objectively verified by QA (when escalated with a split report). */
  verifiedCriteria?: string[];
  /** Qualitative/subjective or unverifiable criteria needing Owner judgment. */
  subjectiveOrUnverifiedCriteria?: string[];
};

const VERIFIED_SECTION_HEAD = 'Verified objectively by QA:';
const OWNER_JUDGMENT_SECTION_HEAD = 'Needs Owner judgment:';

/**
 * Formats an owner escalation note with a clear split between what QA proved objectively
 * and what requires Owner judgment.
 */
export function formatOwnerEscalationNote(input: {
  reasons?: readonly string[];
  verifiedCriteria?: readonly string[];
  subjectiveOrUnverifiedCriteria?: readonly string[];
}): string {
  const verified = cleanItems(input.verifiedCriteria);
  const subjective = cleanItems(input.subjectiveOrUnverifiedCriteria);
  const reasons = cleanItems(input.reasons);
  const needsOwner = [...subjective];
  for (const reason of reasons) {
    if (!needsOwner.includes(reason)) needsOwner.push(reason);
  }
  if (!verified.length && !subjective.length) {
    return reasons.join(' ');
  }
  const sections: string[] = [];
  if (verified.length) {
    sections.push(`${VERIFIED_SECTION_HEAD}\n${verified.map((item) => `- ${item}`).join('\n')}`);
  }
  if (needsOwner.length) {
    sections.push(`${OWNER_JUDGMENT_SECTION_HEAD}\n${needsOwner.map((item) => `- ${item}`).join('\n')}`);
  }
  return sections.join('\n');
}

function parseSplitEscalationNote(note: string | undefined): {
  verifiedCriteria?: string[];
  subjectiveOrUnverifiedCriteria?: string[];
} {
  if (!note || (!note.includes(VERIFIED_SECTION_HEAD) && !note.includes(OWNER_JUDGMENT_SECTION_HEAD))) {
    return {};
  }
  const readList = (heading: string, stopHeading: string): string[] => {
    const start = note.indexOf(heading);
    if (start < 0) return [];
    const after = note.slice(start + heading.length);
    const stop = after.indexOf(stopHeading);
    const chunk = (stop >= 0 ? after.slice(0, stop) : after).trim();
    return chunk
      .split(/\r?\n/)
      .map((line) => line.replace(/^\s*[-*•]\s*/, '').trim())
      .filter(Boolean);
  };
  const verifiedCriteria = readList(VERIFIED_SECTION_HEAD, OWNER_JUDGMENT_SECTION_HEAD);
  const subjectiveOrUnverifiedCriteria = readList(OWNER_JUDGMENT_SECTION_HEAD, VERIFIED_SECTION_HEAD);
  return {
    ...(verifiedCriteria.length ? { verifiedCriteria } : {}),
    ...(subjectiveOrUnverifiedCriteria.length ? { subjectiveOrUnverifiedCriteria } : {}),
  };
}

export function qaLoopLabel(state: QaLoopState, round: number, maxRounds: number, reason?: string): string {
  switch (state) {
    case 'verifying':
      return `QA verifying (round ${round}/${maxRounds})`;
    case 'iterating':
      return `QA iterating (round ${round}/${maxRounds})`;
    case 'auto_merged':
      return 'QA auto-merged';
    case 'escalated':
      return `Escalated to Owner: ${reason?.trim() || 'owner judgement needed'}`;
  }
}

/** Evidence recorded on the assignment so desktop and phone can show the same badge. */
export function makeQaLoopEvidence(input: {
  state: QaLoopState;
  round: number;
  maxRounds: number;
  /** `escalated`: all reasons; others: a short QA summary. */
  detail?: string;
  reasons?: readonly string[];
  verifiedCriteria?: readonly string[];
  subjectiveOrUnverifiedCriteria?: readonly string[];
}): QaEvidenceItem {
  const reasons = cleanItems(input.reasons);
  const hasSplit = cleanItems(input.verifiedCriteria).length > 0 || cleanItems(input.subjectiveOrUnverifiedCriteria).length > 0;
  const note = input.detail?.trim()
    ? input.detail.trim()
    : hasSplit
      ? formatOwnerEscalationNote({
        reasons,
        verifiedCriteria: input.verifiedCriteria,
        subjectiveOrUnverifiedCriteria: input.subjectiveOrUnverifiedCriteria,
      })
      : reasons.join(' ');
  return {
    kind: QA_LOOP_EVIDENCE_KIND,
    ref: `${input.state}|${input.round}/${input.maxRounds}|${reasons[0] ?? ''}`,
    ...(note ? { note: note.slice(0, 1500) } : {}),
    independent: true,
  };
}

/** Replaces any earlier QA loop status; keeps every other evidence item. */
export function withQaLoopEvidence<T extends QaEvidenceItem>(evidence: readonly T[] | undefined, next: T): T[] {
  return [...(evidence ?? []).filter((item) => item.kind !== QA_LOOP_EVIDENCE_KIND), next];
}

export function stripQaLoopEvidence<T extends QaEvidenceItem>(evidence: readonly T[] | undefined): T[] {
  return (evidence ?? []).filter((item) => item.kind !== QA_LOOP_EVIDENCE_KIND);
}

const QA_LOOP_STATES: readonly QaLoopState[] = ['verifying', 'iterating', 'auto_merged', 'escalated'];

export function getQaLoopStatus(evidence: readonly QaEvidenceItem[] | undefined): QaLoopStatus | null {
  const item = (evidence ?? []).find((entry) => entry.kind === QA_LOOP_EVIDENCE_KIND);
  if (!item) return null;
  const [rawState, rounds, ...rest] = item.ref.split('|');
  const state = QA_LOOP_STATES.find((candidate) => candidate === rawState);
  if (!state) return null;
  const match = /^(\d+)\/(\d+)$/.exec(rounds ?? '');
  const round = match ? Number(match[1]) : 1;
  const maxRounds = match ? Number(match[2]) : DEFAULT_MAX_QA_ROUNDS;
  const reason = rest.join('|').trim() || undefined;
  const tone: QaLoopTone = state === 'auto_merged' ? 'ok' : state === 'escalated' ? 'warn' : 'info';
  const split = parseSplitEscalationNote(item.note);
  return {
    state,
    round,
    maxRounds,
    ...(reason ? { reason } : {}),
    label: qaLoopLabel(state, round, maxRounds, reason),
    tone: state === 'iterating' ? 'warn' : tone,
    ...(item.note ? { detail: item.note } : {}),
    ...split,
  };
}

/** Tasks the QA Engineer auto-merged, newest first by id order given. Used for the recent-outcome lists. */
export function qaAutoMergedTasks<T extends { id: string; assignment?: { assigneeEmployeeId?: string; lifecycle?: string; evidence?: readonly QaEvidenceItem[] } }>(
  tasks: readonly T[],
  employeeId?: string,
  limit = 3,
): T[] {
  return tasks
    .filter((task) => task.assignment?.lifecycle === 'completed'
      && getQaLoopStatus(task.assignment.evidence)?.state === 'auto_merged'
      && (!employeeId || task.assignment.assigneeEmployeeId === employeeId))
    .slice(-limit)
    .reverse();
}

export function isQaEvidenceKind(kind: string): boolean {
  return kind === QA_EVIDENCE_KIND || kind === QA_LOOP_EVIDENCE_KIND;
}
