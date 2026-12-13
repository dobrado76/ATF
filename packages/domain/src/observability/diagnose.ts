import type {
  DiagnosticFinding,
  ExecutionTrace,
  FailureCategory,
  OrganisationHealthSnapshot,
  TraceDiagnostics,
} from './types.js';

function classifyError(text: string): FailureCategory {
  const t = text.toLowerCase();
  if (/permission|authoris|authoriz|forbidden|eacces|denied/.test(t)) return 'permission_failure';
  if (/timeout|econn|enotfound|429|5\d\d|provider|rate.?limit|quota/.test(t)) return 'provider_failure';
  if (/gpu|vram|oom|out of memory|disk full|resource/.test(t)) return 'resource_exhaustion';
  if (/tool|ffmpeg|comfy|stt|tts|adapter/.test(t)) return 'tool_failure';
  if (/context|retrieval|rag|irrelevant|seed/.test(t)) return 'context_failure';
  if (/verif|criterion|acceptance|evidence/.test(t)) return 'verification_failure';
  if (/delegat|handoff|orchestr/.test(t)) return 'orchestration_failure';
  if (/model|capability|token/.test(t)) return 'model_capability_mismatch';
  if (/invalid|parse|schema|malformed/.test(t)) return 'invalid_output';
  return 'unknown';
}

/**
 * Deterministic diagnostics over a projected ExecutionTrace.
 * Hypotheses are labelled; missing evidence is not inventing root causes.
 */
export function diagnoseExecutionTrace(trace: ExecutionTrace): TraceDiagnostics {
  const findings: DiagnosticFinding[] = [];
  const costBySpan = trace.spans
    .filter((s) => (s.costUsd ?? 0) > 0)
    .map((s) => ({
      spanId: s.spanId,
      name: s.name,
      costUsd: s.costUsd ?? 0,
      provenance: s.costProvenance ?? 'unknown',
    }))
    .sort((a, b) => b.costUsd - a.costUsd);

  const failed = trace.spans.filter((s) => s.status === 'failed' || s.error);
  for (const span of failed) {
    const category = classifyError(`${span.error ?? ''} ${span.name}`);
    findings.push({
      id: `fail:${span.spanId}`,
      severity: 'critical',
      category,
      observation: span.error
        ? `Span “${span.name}” failed: ${span.error}`
        : `Span “${span.name}” ended in failed status`,
      evidenceSpanIds: [span.spanId],
      confidence: span.error ? 'high' : 'medium',
      hypotheses: [
        `Classified as ${category} from span text — confirm against provider/tool logs if needed.`,
      ],
      suggestedRemediation: 'Inspect the span evidence refs; retry only after addressing the classified failure class.',
    });
  }

  const doneWork = trace.spans.filter(
    (s) => (s.kind === 'employee_work' || s.kind === 'tool') && s.status === 'done',
  );
  if (
    trace.outcome === 'delivered_unverified' ||
    trace.outcome === 'unverified' ||
    (doneWork.length > 0 && trace.outcome !== 'verified' && trace.outcome !== 'partial')
  ) {
    findings.push({
      id: `outcome:unverified:${trace.traceId}`,
      severity: trace.outcome === 'in_progress' ? 'info' : 'warning',
      category: 'verification_failure',
      observation:
        doneWork.length && trace.outcome === 'in_progress'
          ? 'One or more steps are done, but the work outcome is not verified. Step completion is activity, not verification.'
          : 'Work lacks a verified outcome. Step completion alone is not verification.',
      evidenceSpanIds: [trace.rootSpanId, ...doneWork.map((s) => s.spanId)].slice(0, 6),
      confidence: 'high',
      hypotheses: ['Employees may have claimed done without admissible evidence.'],
      suggestedRemediation: 'Require Independent Verification evidence before treating this as an accomplishment.',
    });
  }

  const handoffs = trace.spans.filter((s) => s.kind === 'delegate');
  if (handoffs.length >= 4) {
    findings.push({
      id: `delegation:high:${trace.traceId}`,
      severity: 'warning',
      category: 'delegation',
      observation: `High handoff count (${handoffs.length}) on this workflow.`,
      evidenceSpanIds: handoffs.map((h) => h.spanId),
      confidence: 'medium',
      hypotheses: [
        'Possible excessive delegation — or legitimate specialist review chain. Inspect handoff reasons before simplifying.',
      ],
      suggestedRemediation: 'Compare handoff reasons; collapse only redundant clarification loops.',
    });
  }

  const retries = trace.spans.filter(
    (s) => s.kind === 'retry' || /retry/i.test(s.name) || (s.notes ?? []).some((n) => /retry/i.test(n)),
  );
  const retryCount = retries.length + trace.spans.filter((s) => /step_retry/i.test(s.name)).length;

  if (costBySpan.length && costBySpan[0]!.costUsd >= Math.max(0.05, trace.totalCostUsd * 0.5)) {
    const top = costBySpan[0]!;
    findings.push({
      id: `cost:hotspot:${top.spanId}`,
      severity: 'info',
      category: 'cost',
      observation: `Largest measured cost contributor: “${top.name}” ($${top.costUsd.toFixed(4)}, ${top.provenance}).`,
      evidenceSpanIds: [top.spanId],
      confidence: top.provenance === 'measured' ? 'high' : 'low',
      hypotheses: ['Model or tool stage dominates spend for this objective.'],
      suggestedRemediation: 'Compare with MIR routing for a cheaper capable model on similar task types.',
      estimatedImpact: 'Potential savings if a cheaper viable model exists — do not sacrifice required capability.',
    });
  }

  const long = trace.spans
    .filter((s) => (s.durationMs ?? 0) >= 5 * 60_000)
    .sort((a, b) => (b.durationMs ?? 0) - (a.durationMs ?? 0));
  if (long[0]) {
    findings.push({
      id: `bottleneck:${long[0].spanId}`,
      severity: 'warning',
      category: 'bottleneck',
      observation: `Longest span “${long[0].name}” lasted ${Math.round((long[0].durationMs ?? 0) / 1000)}s.`,
      evidenceSpanIds: [long[0].spanId],
      confidence: 'high',
      hypotheses: ['Waiting on human, provider, or resource contention — check span kind.'],
      suggestedRemediation: 'Inspect whether this was wait_approval, provider latency, or tool stall.',
    });
  }

  const root = trace.spans.find((s) => s.spanId === trace.rootSpanId);
  const summaryParts = [
    `Trace ${trace.traceId}: outcome=${trace.outcome}, cost=$${trace.totalCostUsd.toFixed(4)} (${trace.costProvenance}), modelCalls=${trace.totalModelCalls}.`,
    findings.length
      ? `${findings.length} diagnostic finding(s).`
      : 'No deterministic anomalies flagged.',
  ];

  return {
    traceId: trace.traceId,
    findings,
    costBySpan,
    handoffCount: handoffs.length,
    retryCount,
    failedSpanCount: failed.length,
    durationMs: root?.durationMs,
    summary: summaryParts.join(' '),
  };
}

export function buildOrganisationHealth(input: {
  libraryId: string;
  traces: ExecutionTrace[];
  now?: string;
}): OrganisationHealthSnapshot {
  const diagnostics = input.traces.map((t) => diagnoseExecutionTrace(t));
  const topFindings = diagnostics
    .flatMap((d) => d.findings)
    .filter((f) => f.severity !== 'info')
    .slice(0, 12);

  return {
    libraryId: input.libraryId,
    at: input.now ?? new Date().toISOString(),
    activeWork: input.traces.filter((t) => t.outcome === 'in_progress').length,
    queuedOrBlocked: input.traces.filter((t) =>
      t.spans.some((s) => s.status === 'blocked' || s.status === 'pending'),
    ).length,
    awaitingApproval: input.traces.filter((t) =>
      t.spans.some((s) => s.kind === 'wait_approval' && (s.status === 'blocked' || s.status === 'pending')),
    ).length,
    failedOperations: input.traces.filter(
      (t) => t.outcome === 'failed' || t.spans.some((s) => s.status === 'failed'),
    ).length,
    verifiedOutcomes: input.traces.filter((t) => t.outcome === 'verified').length,
    deliveredUnverified: input.traces.filter((t) => t.outcome === 'delivered_unverified').length,
    totalMeasuredCostUsd: input.traces.reduce((sum, t) => sum + t.totalCostUsd, 0),
    topFindings,
    measured: true,
    note: 'Counts projected from Work Specifications. Synthetic production metrics are never invented.',
  };
}
