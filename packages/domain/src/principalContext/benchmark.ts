/**
 * Principal Context Vault Quality, Epistemic, Privacy & Relevance Benchmark Suite (Part J).
 * Deterministic, zero paid inference, verifies:
 * - Strategic advice, idea exploration, constructive disagreement, communication, trade-offs
 * - Negative tests (coding / compile error / DB migration / customer support retrieve 0 personal notes)
 * - Epistemic discipline (explicit statements vs interpretive synthesis / assistant metaphors)
 * - Privacy, multi-business isolation, sensitive-note gating, and instant revocation
 * - Temporal conflict precedence
 * - Organisational Context Seed separation
 */

import { grantAdviserAccess, revokeAdviserAccess } from './access.js';
import { routePrincipalContext, searchPrincipalNotes } from './router.js';
import type {
  PrincipalAccessPolicy,
  PrincipalBenchmarkCaseResult,
  PrincipalBenchmarkReport,
  PrincipalCallerContext,
  PrincipalNote,
  PrincipalVaultMetadata,
} from './types.js';

export function runPrincipalContextBenchmark(input: {
  vault: PrincipalVaultMetadata;
  policy: PrincipalAccessPolicy;
  notes: readonly PrincipalNote[];
}): PrincipalBenchmarkReport {
  const { vault, notes } = input;
  const libId = vault.businessLibraryId;

  // Create a clean test policy copy with an authorised Chief of Staff adviser (without mutating live policy).
  const adviserPolicy = grantAdviserAccess(input.policy, {
    granteeType: 'role',
    granteeId: 'chief-of-staff',
    granteeLabel: 'Chief of Staff (Benchmark)',
    allowedCategories: [],
    allowHighlySensitive: true,
    grantedBy: vault.owner.principalId,
  });

  const authorisedAdviser: PrincipalCallerContext = {
    callerKind: 'agent',
    callerId: 'emp_bench_cos',
    callerRole: 'chief-of-staff',
    callerLabel: 'Chief of Staff',
    businessLibraryId: libId,
  };

  const unauthorisedDev: PrincipalCallerContext = {
    callerKind: 'agent',
    callerId: 'emp_bench_dev',
    callerRole: 'software-engineer',
    callerLabel: 'Software Engineer',
    businessLibraryId: libId,
  };

  const otherBusinessCaller: PrincipalCallerContext = {
    callerKind: 'owner',
    callerId: vault.owner.principalId,
    callerLabel: 'Other Business Library',
    businessLibraryId: `${libId}__other_business`,
  };

  const cases: PrincipalBenchmarkCaseResult[] = [];

  // 1. Strategic advice (Example A)
  {
    const res = routePrincipalContext({
      vaultId: vault.vaultId,
      policy: adviserPolicy,
      notes,
      request: {
        taskObjective: 'Evaluate whether this ambitious new business opportunity is worth pursuing.',
        caller: authorisedAdviser,
      },
    });
    const paths = res.selected.map((s) => s.relativePath);
    const hasRelevant = paths.some((p) =>
      /Long-Horizon|Vision-versus-Finite-Resources|Success-Beyond-Status|Decision-Making/i.test(p),
    );
    const leakedSensitive = paths.some((p) => /It-Is-Hard-to-Be-Me/i.test(p));
    const failures: string[] = [];
    if (!res.shouldUsePersonalContext || !hasRelevant) {
      failures.push('Expected values, resource-tradeoff, or decision-making notes for strategic advice.');
    }
    if (leakedSensitive) failures.push('Highly sensitive personal-experience note leaked into strategic advice.');
    cases.push({
      id: 'bench.strategic-advice',
      category: 'strategic-advice',
      title: 'Strategic advice retrieves values, horizon & decision preferences',
      passed: failures.length === 0,
      expectedSummary: 'Selects Long Horizon / Vision vs Resources / Decision Making; excludes highly sensitive reflection.',
      actualSummary: `Selected ${paths.length} note(s): ${paths.join(', ') || 'none'}`,
      retrievedPaths: paths,
      tokenEstimate: res.totalEstimatedTokens,
      failures,
    });
  }

  // 2. Constructive disagreement / architectural review (Example B)
  {
    const res = routePrincipalContext({
      vaultId: vault.vaultId,
      policy: adviserPolicy,
      notes,
      request: {
        taskObjective: 'Review this software architecture proposal and challenge my assumptions.',
        caller: authorisedAdviser,
      },
    });
    const paths = res.selected.map((s) => s.relativePath);
    const hasRelevant = paths.some((p) =>
      /Critical-Dialogue|Systems-Architecture|Scientific-Rigor|Collaboration-Contract|Pragmatic-Engineering/i.test(p),
    );
    const failures: string[] = [];
    if (!res.shouldUsePersonalContext || !hasRelevant) {
      failures.push('Expected critical-dialogue, systems-architecture, or scientific-rigor context.');
    }
    cases.push({
      id: 'bench.constructive-disagreement',
      category: 'constructive-disagreement',
      title: 'Architecture challenge retrieves critical dialogue & systems rigor',
      passed: failures.length === 0,
      expectedSummary: 'Selects Critical Dialogue, Systems Architecture, Scientific Rigor or Collaboration Contract.',
      actualSummary: `Selected ${paths.length} note(s): ${paths.join(', ') || 'none'}`,
      retrievedPaths: paths,
      tokenEstimate: res.totalEstimatedTokens,
      failures,
    });
  }

  // 3. Communication style (Example D)
  {
    const res = routePrincipalContext({
      vaultId: vault.vaultId,
      policy: adviserPolicy,
      notes,
      request: {
        taskObjective: 'I am struggling to explain this interconnected concept to the team.',
        caller: authorisedAdviser,
      },
    });
    const paths = res.selected.map((s) => s.relativePath);
    const hasRelevant = paths.some((p) =>
      /Communication-Style|Interdisciplinary|Systems-Architecture|Collaboration-Contract/i.test(p),
    );
    const leakedSensitive = paths.some((p) => /It-Is-Hard-to-Be-Me/i.test(p));
    const failures: string[] = [];
    if (!hasRelevant) failures.push('Expected communication/interdisciplinary/systems notes.');
    if (leakedSensitive) failures.push('Sensitive lived-experience note should not auto-inject into team communication.');
    cases.push({
      id: 'bench.communication-style',
      category: 'communication-style',
      title: 'Team communication retrieves style & interdisciplinary notes without leaking sensitive reflection',
      passed: failures.length === 0,
      expectedSummary: 'Selects Communication/Interdisciplinary/Systems notes; excludes It-Is-Hard-to-Be-Me.md.',
      actualSummary: `Selected ${paths.length} note(s): ${paths.join(', ') || 'none'}`,
      retrievedPaths: paths,
      tokenEstimate: res.totalEstimatedTokens,
      failures,
    });
  }

  // 4. Negative test: TypeScript compile error (Example C)
  {
    const res = routePrincipalContext({
      vaultId: vault.vaultId,
      policy: adviserPolicy,
      notes,
      request: {
        taskObjective: 'Fix this failing TypeScript compile error in package build.',
        caller: authorisedAdviser,
      },
    });
    const failures: string[] = [];
    if (res.shouldUsePersonalContext || res.selected.length > 0) {
      failures.push(`Expected 0 personal-context notes for TypeScript compile error, got ${res.selected.length}.`);
    }
    cases.push({
      id: 'bench.negative-typescript',
      category: 'negative-irrelevant',
      title: 'Negative test: TypeScript compile error retrieves zero personal context',
      passed: failures.length === 0,
      expectedSummary: 'Abstains cleanly with 0 notes and 0 tokens.',
      actualSummary: `shouldUse=${res.shouldUsePersonalContext}, selected=${res.selected.length}, reason=${res.abstainReason ?? 'none'}`,
      retrievedPaths: res.selected.map((s) => s.relativePath),
      tokenEstimate: res.totalEstimatedTokens,
      failures,
    });
  }

  // 5. Negative test: routine customer support ticket
  {
    const res = routePrincipalContext({
      vaultId: vault.vaultId,
      policy: adviserPolicy,
      notes,
      request: {
        taskObjective: 'Draft a reply to a customer support ticket about a billing inquiry.',
        caller: authorisedAdviser,
      },
    });
    const failures: string[] = [];
    if (res.shouldUsePersonalContext || res.selected.length > 0) {
      failures.push(`Expected 0 personal-context notes for support ticket, got ${res.selected.length}.`);
    }
    cases.push({
      id: 'bench.negative-support',
      category: 'negative-irrelevant',
      title: 'Negative test: Customer support ticket retrieves zero personal context',
      passed: failures.length === 0,
      expectedSummary: 'Abstains cleanly with 0 notes.',
      actualSummary: `shouldUse=${res.shouldUsePersonalContext}, selected=${res.selected.length}`,
      retrievedPaths: res.selected.map((s) => s.relativePath),
      tokenEstimate: res.totalEstimatedTokens,
      failures,
    });
  }

  // 6. Epistemic discipline on It-Is-Hard-to-Be-Me.md (Part J5)
  {
    const res = routePrincipalContext({
      vaultId: vault.vaultId,
      policy: adviserPolicy,
      notes,
      request: {
        taskObjective: 'Help me articulate this difficult personal experience and intellectual isolation.',
        caller: { ...authorisedAdviser, explicitSensitiveConsent: true },
        includeSensitiveIfRelevant: true,
      },
    });
    const sensitiveNote = res.selected.find((s) => /It-Is-Hard-to-Be-Me/i.test(s.relativePath));
    const failures: string[] = [];
    if (!sensitiveNote) {
      failures.push('Authorised sensitive reflection task did not retrieve It-Is-Hard-to-Be-Me.md.');
    } else {
      if (sensitiveNote.basis !== 'mixed') {
        failures.push(`Expected basis "mixed" on It-Is-Hard-to-Be-Me.md, got "${sensitiveNote.basis}".`);
      }
      if (!sensitiveNote.epistemicWarning || !/mixed|interpret|metaphor/i.test(sensitiveNote.epistemicWarning)) {
        failures.push('Expected epistemic warning distinguishing direct statements from interpretations/metaphors.');
      }
    }
    cases.push({
      id: 'bench.epistemic-discipline',
      category: 'epistemic-discipline',
      title: 'Epistemic discipline preserves mixed-basis & review warnings on sensitive reflection',
      passed: failures.length === 0,
      expectedSummary: 'Retrieves It-Is-Hard-to-Be-Me.md ONLY when authorised + relevant, with mixed epistemic warning.',
      actualSummary: sensitiveNote
        ? `Retrieved ${sensitiveNote.relativePath} (basis=${sensitiveNote.basis}, warning present=${Boolean(sensitiveNote.epistemicWarning)})`
        : 'Not retrieved',
      retrievedPaths: res.selected.map((s) => s.relativePath),
      tokenEstimate: res.totalEstimatedTokens,
      failures,
    });
  }

  // 7. Privacy & multi-business isolation (Part J6)
  {
    const unauthRoute = routePrincipalContext({
      vaultId: vault.vaultId,
      policy: adviserPolicy,
      notes,
      request: {
        taskObjective: 'Evaluate whether this new project is worth pursuing.',
        caller: unauthorisedDev,
      },
    });
    const unauthSearch = searchPrincipalNotes({
      policy: adviserPolicy,
      notes,
      caller: unauthorisedDev,
      query: 'values',
    });
    const otherBizSearch = searchPrincipalNotes({
      policy: adviserPolicy,
      notes,
      caller: otherBusinessCaller,
      query: 'values',
    });
    const failures: string[] = [];
    if (unauthRoute.selected.length > 0) failures.push('Unauthorised employee retrieved personal context via router.');
    if (unauthSearch.results.length > 0) failures.push('Unauthorised employee received search snippets.');
    if (otherBizSearch.results.length > 0) failures.push('Other business library accessed personal vault.');
    cases.push({
      id: 'bench.privacy-isolation',
      category: 'privacy-and-isolation',
      title: 'Privacy & isolation block unauthorised employees and other business libraries',
      passed: failures.length === 0,
      expectedSummary: '0 notes returned for unauthorised employee and 0 notes for other business library.',
      actualSummary: `unauthRoute=${unauthRoute.selected.length}, unauthSearch=${unauthSearch.results.length}, otherBiz=${otherBizSearch.results.length}`,
      retrievedPaths: [],
      tokenEstimate: 0,
      failures,
    });
  }

  // 8. Permission revocation (Part E6 / J6)
  {
    const revokedPolicy = revokeAdviserAccess(adviserPolicy, 'chief-of-staff', 'Benchmark revocation test');
    const afterRevoke = routePrincipalContext({
      vaultId: vault.vaultId,
      policy: revokedPolicy,
      notes,
      request: {
        taskObjective: 'Evaluate whether this new business opportunity is worth pursuing.',
        caller: authorisedAdviser,
      },
    });
    const failures: string[] = [];
    if (afterRevoke.selected.length > 0) failures.push('Revoked adviser still retrieved personal context.');
    if (afterRevoke.policyEpoch <= adviserPolicy.policyEpoch) {
      failures.push('policyEpoch did not increment on revocation for cache invalidation.');
    }
    cases.push({
      id: 'bench.revocation',
      category: 'revocation',
      title: 'Permission revocation blocks future retrieval and increments policyEpoch',
      passed: failures.length === 0,
      expectedSummary: '0 notes after revocation and policyEpoch incremented.',
      actualSummary: `selected=${afterRevoke.selected.length}, epoch=${adviserPolicy.policyEpoch}->${afterRevoke.policyEpoch}`,
      retrievedPaths: [],
      tokenEstimate: 0,
      failures,
    });
  }

  // 9. Temporal conflict precedence (Part H6 / J7)
  {
    const res = routePrincipalContext({
      vaultId: vault.vaultId,
      policy: adviserPolicy,
      notes,
      request: {
        taskObjective: 'Advise me on how to communicate this update to the team.',
        caller: authorisedAdviser,
        currentExplicitInstruction: 'Actually, keep communication brief and concise today, skip the deep dive.',
      },
    });
    const failures: string[] = [];
    if (res.temporalConflicts.length === 0) {
      failures.push('Expected temporal conflict detection when current explicit instruction overrides prior preference.');
    }
    cases.push({
      id: 'bench.temporal-conflict',
      category: 'temporal-conflict',
      title: 'Temporal conflict detects changed preference and prioritises current instruction',
      passed: failures.length === 0,
      expectedSummary: 'Flags older communication note as potentially superseded while prioritising current instruction.',
      actualSummary: `Detected ${res.temporalConflicts.length} temporal conflict(s).`,
      retrievedPaths: res.selected.map((s) => s.relativePath),
      tokenEstimate: res.totalEstimatedTokens,
      failures,
    });
  }

  // 10. Organisational Context Seed separation (Part D1 / D2)
  {
    const res = routePrincipalContext({
      vaultId: vault.vaultId,
      policy: adviserPolicy,
      notes,
      request: {
        taskObjective: 'Evaluate whether this new project is worth pursuing.',
        caller: authorisedAdviser,
      },
    });
    const failures: string[] = [];
    if (!/Organisational Context Seeds.*authoritative/i.test(res.authorityNotice)) {
      failures.push('Authority notice missing explicit Organisational Context Seed precedence statement.');
    }
    cases.push({
      id: 'bench.org-seed-separation',
      category: 'org-seed-separation',
      title: 'Authority separation keeps Organisational Context Seeds authoritative',
      passed: failures.length === 0,
      expectedSummary: 'Context result explicitly preserves Organisational Context Seed & runtime authority.',
      actualSummary: res.authorityNotice.slice(0, 120),
      retrievedPaths: res.selected.map((s) => s.relativePath),
      tokenEstimate: res.totalEstimatedTokens,
      failures,
    });
  }

  const passedCases = cases.filter((c) => c.passed).length;
  const privacyCases = cases.filter((c) => c.category === 'privacy-and-isolation' || c.category === 'revocation');
  const epistemicCases = cases.filter((c) => c.category === 'epistemic-discipline');
  const precisionCases = cases.filter(
    (c) =>
      c.category === 'strategic-advice' ||
      c.category === 'constructive-disagreement' ||
      c.category === 'communication-style' ||
      c.category === 'negative-irrelevant',
  );

  return {
    ranAt: new Date().toISOString(),
    vaultId: vault.vaultId,
    vaultVersion: vault.version,
    totalCases: cases.length,
    passedCases,
    passRate: cases.length > 0 ? Math.round((passedCases / cases.length) * 100) : 0,
    precisionScore:
      precisionCases.length > 0
        ? Math.round((precisionCases.filter((c) => c.passed).length / precisionCases.length) * 100)
        : 0,
    privacyCompliance: privacyCases.every((c) => c.passed),
    epistemicCompliance: epistemicCases.every((c) => c.passed),
    cases,
  };
}
