/**
 * Independent QA verification gate between Software Engineer checks and Owner Approve.
 *
 * Pure domain helpers:
 * - locate the active QA Engineer (`qa_engineer` template)
 * - detect touched phone/desktop UI surfaces from changed file paths
 * - build the read-only QA verification prompt
 * - parse structured PASS/FAIL verdicts and concrete findings
 * - record, inspect, and clear QA evidence on task assignments
 */

export const QA_ENGINEER_TEMPLATE_KEY = 'qa_engineer';
export const QA_EVIDENCE_KIND = 'qa';
export const QA_BYPASS_REF = 'qa_bypass';

export type QaEvidenceItem = {
  kind: string;
  ref: string;
  note?: string;
  independent?: boolean;
};

export type QaCandidateEmployee = {
  id: string;
  name?: string;
  title?: string;
  status?: string;
  positionId?: string;
  preferredModelId?: string;
};

export type QaCandidatePosition = {
  id: string;
  title?: string;
  templateKey?: string;
  status?: string;
};

export type QaSurfaceReport = {
  uiTouched: boolean;
  phoneSurfaces: string[];
  desktopSurfaces: string[];
};

export type QaPromptInput = {
  taskTitle: string;
  branch: string;
  acceptanceCriteria?: string;
  diffStat: string;
  changedFiles: readonly string[];
  engineerSummary?: string;
  qaRound?: number;
  /** Total QA rounds before the owner is asked (shown so QA knows the loop is bounded). */
  maxQaRounds?: number;
  /** One line per MMG-run check (typecheck, tests), e.g. `- Desktop typecheck: passed`. */
  checkSummary?: readonly string[];
};

export type QaVerifiability = 'objective_testable' | 'mixed' | 'qualitative_subjective';
export type QaConfidence = 'high' | 'medium' | 'low';

export type QaVerdict =
  | {
    outcome: 'pass';
    summary: string;
    findings: string[];
    verifiability?: QaVerifiability;
    confidence?: QaConfidence;
    confidenceReason?: string;
    verifiedCriteria: string[];
    subjectiveOrUnverifiedCriteria: string[];
  }
  | {
    outcome: 'fail';
    summary: string;
    findings: string[];
    verifiability?: QaVerifiability;
    confidence?: QaConfidence;
    confidenceReason?: string;
    verifiedCriteria: string[];
    subjectiveOrUnverifiedCriteria: string[];
  };

export type QaEvidenceStatus = {
  state: 'passed' | 'failed' | 'bypassed' | 'none';
  ref?: string;
  note?: string;
};

/**
 * Finds an active employee holding a `qa_engineer` position, excluding the
 * implementing engineer so QA verification is always independent.
 */
export function findActiveQaEngineer(
  snapshot: {
    employees: readonly QaCandidateEmployee[];
    positions: readonly QaCandidatePosition[];
  },
  excludeEmployeeId?: string,
): QaCandidateEmployee | undefined {
  const qaPositionIds = new Set(
    snapshot.positions
      .filter((pos) => pos.templateKey === QA_ENGINEER_TEMPLATE_KEY && pos.status !== 'archived' && pos.status !== 'inactive')
      .map((pos) => pos.id),
  );
  if (qaPositionIds.size === 0) return undefined;
  return snapshot.employees.find(
    (emp) =>
      emp.status === 'active'
      && emp.id !== excludeEmployeeId
      && Boolean(emp.positionId && qaPositionIds.has(emp.positionId)),
  );
}

/**
 * Classifies changed files into touched phone and desktop UI surfaces so QA
 * knows which views to exercise when a task touches the UI.
 */
export function detectUiSurfaces(changedFiles: readonly string[]): QaSurfaceReport {
  const phoneSurfaces = new Set<string>();
  const desktopSurfaces = new Set<string>();

  for (const raw of changedFiles) {
    const file = raw.replace(/\\/g, '/').trim();
    if (!file) continue;
    if (/\.test\.[cm]?[jt]sx?$/i.test(file)) continue;

    if (file.includes('renderer/phone/')) {
      const base = file.split('/').pop() ?? file;
      phoneSurfaces.add(base);
    } else if (file.includes('renderer/modules/')) {
      const match = file.match(/renderer\/modules\/([^/]+)\/(.+)$/);
      desktopSurfaces.add(match ? `${match[1]}/${match[2]}` : file);
    } else if (file.includes('renderer/components/') || file.includes('renderer/styles/') || file.endsWith('.tsx') || file.endsWith('.css')) {
      const base = file.split('/').pop() ?? file;
      desktopSurfaces.add(base);
    }
  }

  return {
    uiTouched: phoneSurfaces.size > 0 || desktopSurfaces.size > 0,
    phoneSurfaces: [...phoneSurfaces].sort(),
    desktopSurfaces: [...desktopSurfaces].sort(),
  };
}

/**
 * Builds the read-only QA verification prompt handed to the active QA Engineer.
 */
export function buildQaVerificationPrompt(input: QaPromptInput): string {
  const surfaces = detectUiSurfaces(input.changedFiles);
  const lines: string[] = [
    'You are the Quality Assurance Engineer for Business Control Centre.',
    `You are performing an independent, READ-ONLY QA verification of branch ${input.branch} in this worktree.`,
    '',
    'Strict rules:',
    '- You are in read-only mode. Do NOT edit files, create commits, or modify the worktree.',
    '- Inspect the git diff, changed files, acceptance criteria, and tests critically.',
    '- Verify edge cases, regressions, schema/type alignment, and user-facing behaviour.',
    '',
    `Assignment: ${input.taskTitle}`,
  ];

  if (input.qaRound && input.qaRound > 1) {
    lines.push(`QA verification round: ${input.qaRound}${input.maxQaRounds ? ` of ${input.maxQaRounds}` : ''} (re-verifying after Software Engineer revision).`);
  }

  if (input.checkSummary && input.checkSummary.length > 0) {
    lines.push('', 'Build and test verification already run by MMG on this branch:', ...input.checkSummary);
  }

  if (input.acceptanceCriteria && input.acceptanceCriteria.trim() && input.acceptanceCriteria.trim() !== input.taskTitle.trim()) {
    lines.push('', 'Acceptance criteria:', input.acceptanceCriteria.trim());
  }

  lines.push('', 'Diff summary:', input.diffStat.trim() || '(no diff stat)');

  if (input.changedFiles.length > 0) {
    lines.push('', 'Changed files:', ...input.changedFiles.map((f) => `- ${f}`));
  }

  if (surfaces.uiTouched) {
    lines.push('', 'UI surfaces touched — exercise and verify these carefully:');
    if (surfaces.phoneSurfaces.length > 0) {
      lines.push(`- Phone surfaces: ${surfaces.phoneSurfaces.join(', ')}`);
    }
    if (surfaces.desktopSurfaces.length > 0) {
      lines.push(`- Desktop surfaces: ${surfaces.desktopSurfaces.join(', ')}`);
    }
  }

  if (input.engineerSummary && input.engineerSummary.trim()) {
    lines.push('', 'Software Engineer summary:', input.engineerSummary.trim().slice(0, 3000));
  }

  lines.push(
    '',
    'Evaluate both verifiability and your verification confidence honestly:',
    '- VERIFIABILITY:',
    '  - objective_testable: every acceptance criterion can be proven quantitatively/objectively via unit, integration, regression, acceptance, or build tests that actually ran and passed.',
    '  - mixed: some criteria are objectively proven by passing tests, while others require qualitative/subjective Owner judgment (visual/UX feel, copy tone, product direction) or cannot be verified end-to-end here.',
    '  - qualitative_subjective: primarily visual/UX taste, aesthetic/layout polish, or open-ended product/design judgment.',
    '- CONFIDENCE:',
    '  - high: ONLY when every objective acceptance criterion is backed by concrete passing automated unit/regression/acceptance/build evidence you actually verified (not self-reported prose).',
    '  - medium: automated checks passed partially or leave gaps you could not verify end-to-end.',
    '  - low: insufficient test proof, untested edge cases, or unable to verify key behaviour.',
    '',
    'End your response with this exact structured verdict block:',
    'VERDICT: PASS   (or VERDICT: FAIL)',
    'VERIFIABILITY: objective_testable   (or mixed | qualitative_subjective)',
    'CONFIDENCE: high — <why; cite concrete passing test/check evidence or remaining gaps>   (or medium — <why> | low — <why>)',
    'SUMMARY: <one concise paragraph of what you verified and why it passes or fails>',
    'VERIFIED_CRITERIA:',
    '- <criterion objectively proven by passing test/check/build evidence, or "- None">',
    'SUBJECTIVE_OR_UNVERIFIED_CRITERIA:',
    '- <qualitative/subjective or unverifiable criterion needing Owner judgment, or "- None">',
    'FINDINGS:',
    '- <if FAIL: concrete, actionable finding citing file/symbol/surface and expected vs actual behaviour; never vague>',
    '- <if PASS: optional notes or "- None">',
  );

  return lines.join('\n');
}

const QA_SECTION_HEAD = '(?:VERDICT|VERIFIABILITY|CONFIDENCE(?:_REASON)?|(?:QA_)?SUMMARY|VERIFIED_CRITERIA|SUBJECTIVE_OR_UNVERIFIED_CRITERIA|FINDINGS)';

function extractQaSection(text: string, headerPattern: string): string {
  const re = new RegExp(
    `(?:^|\\n)\\s*\\*{0,2}${headerPattern}\\*{0,2}\\s*:\\s*([\\s\\S]*?)(?=\\n\\s*\\*{0,2}${QA_SECTION_HEAD}\\*{0,2}\\s*:|$)`,
    'i',
  );
  return re.exec(text)?.[1]?.trim() ?? '';
}

function parseBulletSection(raw: string): string[] {
  if (!raw) return [];
  return raw
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim())
    .filter((line) => line.length > 0 && !/^(?:none|n\/a)\.?$/i.test(line));
}

function parseVerifiabilityValue(raw: string): QaVerifiability | undefined {
  const clean = raw.replace(/\*/g, '').trim().toLowerCase();
  const match = /\b(objective_testable|mixed|qualitative_subjective)\b/.exec(clean);
  return match?.[1] as QaVerifiability | undefined;
}

function parseConfidenceValue(raw: string, explicitReason: string): { confidence?: QaConfidence; confidenceReason?: string } {
  const clean = raw.replace(/\*/g, '').trim();
  if (!clean) return explicitReason ? { confidenceReason: explicitReason } : {};
  const match = /^(high|medium|low)\b(?:\s*(?:[—–:\-]|\s-\s)\s*([\s\S]+))?$/i.exec(clean);
  if (!match) return explicitReason ? { confidenceReason: explicitReason } : {};
  const confidence = match[1]!.toLowerCase() as QaConfidence;
  const reason = (match[2]?.trim() || explicitReason || '').replace(/\s+/g, ' ').trim();
  return {
    confidence,
    ...(reason ? { confidenceReason: reason } : {}),
  };
}

/**
 * Parses the QA agent's response into a structured PASS or FAIL verdict,
 * including two-axis verifiability and confidence plus verified vs subjective criteria lists.
 * Any missing/ambiguous verdict defaults to FAIL so unverified code never slips through.
 */
export function parseQaVerdict(rawOutput: string): QaVerdict {
  const text = rawOutput.trim();
  if (!text) {
    return {
      outcome: 'fail',
      summary: 'QA agent returned an empty response without a PASS verdict.',
      findings: ['QA verification produced no output. Re-run QA verification before owner approval.'],
      verifiedCriteria: [],
      subjectiveOrUnverifiedCriteria: [],
    };
  }

  const verdictMatch = text.match(/(?:^|\n)\s*\*{0,2}VERDICT\*{0,2}\s*:\s*\*{0,2}(PASS|FAIL)\*{0,2}\b/i);
  const summary = extractQaSection(text, '(?:QA_)?SUMMARY');
  const findings = parseBulletSection(extractQaSection(text, 'FINDINGS'));
  const verifiability = parseVerifiabilityValue(extractQaSection(text, 'VERIFIABILITY'));
  const { confidence, confidenceReason } = parseConfidenceValue(
    extractQaSection(text, 'CONFIDENCE'),
    extractQaSection(text, 'CONFIDENCE_REASON'),
  );
  const verifiedCriteria = parseBulletSection(extractQaSection(text, 'VERIFIED_CRITERIA'));
  const subjectiveOrUnverifiedCriteria = parseBulletSection(extractQaSection(text, 'SUBJECTIVE_OR_UNVERIFIED_CRITERIA'));

  const extra = {
    ...(verifiability ? { verifiability } : {}),
    ...(confidence ? { confidence } : {}),
    ...(confidenceReason ? { confidenceReason } : {}),
    verifiedCriteria,
    subjectiveOrUnverifiedCriteria,
  };

  if (!verdictMatch) {
    return {
      outcome: 'fail',
      summary: summary || 'QA verification did not emit an explicit VERDICT: PASS or VERDICT: FAIL.',
      findings: findings.length > 0
        ? findings
        : [`QA output lacked an explicit verdict. Full note: ${text.slice(0, 600)}`],
      ...extra,
    };
  }

  const outcome = (verdictMatch[1] ?? '').toUpperCase() === 'PASS' ? 'pass' : 'fail';
  if (outcome === 'pass') {
    return {
      outcome: 'pass',
      summary: summary || 'Independent QA verification passed.',
      findings,
      ...extra,
    };
  }

  const concreteFindings = findings.length > 0
    ? findings
    : [summary || text.slice(0, 600)];

  return {
    outcome: 'fail',
    summary: summary || concreteFindings[0] || 'QA verification failed.',
    findings: concreteFindings,
    ...extra,
  };
}

/**
 * Formats concrete QA findings into revision feedback for the Software Engineer.
 */
export function formatQaRevisionFeedback(qaName: string, verdict: QaVerdict): string {
  const header = `QA verification by ${qaName} FAILED. Address every concrete finding below, then finish so checks and QA can re-run.`;
  const summaryLine = verdict.summary ? `\nSummary: ${verdict.summary}` : '';
  const findingLines = verdict.findings.length > 0
    ? `\n\nConcrete findings:\n${verdict.findings.map((item, idx) => `${idx + 1}. ${item}`).join('\n')}`
    : '';
  return `${header}${summaryLine}${findingLines}`;
}

export function makeQaPassEvidence(qaEmployeeId: string, qaName: string, summary: string): QaEvidenceItem {
  const clean = summary.trim() || 'Independent QA verification passed.';
  return {
    kind: QA_EVIDENCE_KIND,
    ref: qaEmployeeId,
    note: `Passed (${qaName}): ${clean.slice(0, 1500)}`,
    independent: true,
  };
}

export function makeQaBypassEvidence(reason?: string): QaEvidenceItem {
  const clean = reason?.trim() || 'No active QA Engineer staffed.';
  return {
    kind: QA_EVIDENCE_KIND,
    ref: QA_BYPASS_REF,
    note: `Bypassed: ${clean}`,
    independent: false,
  };
}

/**
 * Strips any prior QA evidence so a Softeng revision / Suggest cycle must pass QA again.
 */
export function stripQaEvidence<T extends QaEvidenceItem>(evidence: readonly T[] | undefined): T[] {
  return (evidence ?? []).filter((item) => item.kind !== QA_EVIDENCE_KIND);
}

/**
 * Inspects assignment evidence to determine whether QA passed, was explicitly bypassed, or has not run.
 */
export function getQaEvidenceStatus(evidence: readonly QaEvidenceItem[] | undefined): QaEvidenceStatus {
  const qa = (evidence ?? []).find((item) => item.kind === QA_EVIDENCE_KIND);
  if (!qa) return { state: 'none' };
  if (qa.ref === QA_BYPASS_REF || qa.note?.startsWith('Bypassed:')) {
    return { state: 'bypassed', ref: qa.ref, note: qa.note };
  }
  if (qa.note?.startsWith('Passed')) {
    return { state: 'passed', ref: qa.ref, note: qa.note };
  }
  if (qa.note?.startsWith('Failed')) {
    return { state: 'failed', ref: qa.ref, note: qa.note };
  }
  return { state: 'none', ref: qa.ref, note: qa.note };
}
