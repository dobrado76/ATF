import { effectivePricing } from './discovery.js';
import type {
  ModelEvaluationCase,
  ModelEvaluationRun,
  ModelRegistryEntry,
  ModelRegistryStore,
} from './types.js';

export const DEFAULT_MODEL_EVAL_CASES: ModelEvaluationCase[] = [
  {
    id: 'eval-extract-json',
    title: 'Structured JSON extraction',
    domain: 'structured_extraction',
    complexity: 1,
    prompt: 'Return JSON with {"status":"active","count":2}.',
    jsonKeys: ['status', 'count'],
  },
  {
    id: 'eval-coding-fix',
    title: 'Atomic write & error check',
    domain: 'software_development',
    complexity: 3,
    prompt: 'Explain atomic temp-then-rename write safety in one sentence mentioning rename.',
    requiredTerms: ['rename'],
  },
  {
    id: 'eval-research-cite',
    title: 'Evidence-grounded citation check',
    domain: 'evidence_synthesis',
    complexity: 3,
    prompt: 'Cite source TR-002 when stating Disclosure-Stable Prediction.',
    requiredTerms: ['TR-002'],
  },
  {
    id: 'eval-tool-use',
    title: 'Tool call JSON formatting',
    domain: 'tool_use',
    complexity: 2,
    prompt: 'Emit JSON calling searchContextSeeds with query "Agency Depth".',
    jsonKeys: ['tool'],
    requireToolCall: 'searchContextSeeds',
  },
];

export type ModelRunner = (
  entry: ModelRegistryEntry,
  testCase: ModelEvaluationCase,
) => Promise<{ ok: boolean; text: string; latencyMs: number; promptTokens?: number; completionTokens?: number }>;

export async function runModelEvaluationSuite(input: {
  runId: string;
  suiteTitle?: string;
  mode: 'deterministic' | 'live';
  confirmLive?: boolean;
  budgetUsd: number;
  models: readonly ModelRegistryEntry[];
  cases?: readonly ModelEvaluationCase[];
  runner?: ModelRunner;
  now?: string;
}): Promise<{ ok: true; run: ModelEvaluationRun; updatedEntries: ModelRegistryEntry[] } | { ok: false; message: string }> {
  if (input.mode === 'live' && !input.confirmLive) {
    return { ok: false, message: 'Live model evaluation requires explicit confirmation and budget.' };
  }
  const cases = input.cases?.length ? input.cases : DEFAULT_MODEL_EVAL_CASES;
  const startedAt = input.now ?? new Date().toISOString();
  let totalCostUsd = 0;

  const results: ModelEvaluationRun['results'] = [];
  const updatedById = new Map<string, ModelRegistryEntry>();

  for (const entry of input.models) {
    const byDomain = new Map<string, { passed: number; total: number; latencies: number[]; cost: number; details: Array<{ caseId: string; ok: boolean; detail: string }> }>();

    for (const tc of cases) {
      const estCaseCost = entry.isLocal
        ? 0
        : (effectivePricing(entry).inputPerMillion ?? 1) * 0.0005 + (effectivePricing(entry).outputPerMillion ?? 2) * 0.0003;
      if (input.mode === 'live' && totalCostUsd + estCaseCost > input.budgetUsd) {
        break;
      }

      let res: { ok: boolean; text: string; latencyMs: number; promptTokens?: number; completionTokens?: number };
      if (input.mode === 'deterministic' || !input.runner) {
        // Programmatic simulated fixture check: tests capability eligibility + deterministic formatting rules.
        const hasTools = !tc.requireToolCall || entry.metadata.toolCalling !== false;
        const hasJson = !tc.jsonKeys?.length || entry.metadata.structuredOutput !== false;
        const ok = hasTools && hasJson && entry.availability !== 'retired' && entry.availability !== 'disabled_by_policy';
        res = {
          ok,
          text: ok
            ? tc.jsonKeys?.length
              ? JSON.stringify({ status: 'active', count: 2, tool: tc.requireToolCall ?? 'none' })
              : `Verified ${tc.requiredTerms?.join(', ') ?? 'ok'} via simulated fixture.`
            : 'Ineligible for required capability.',
          latencyMs: entry.isLocal ? 120 : 250,
          promptTokens: 0,
          completionTokens: 0,
        };
      } else {
        res = await input.runner(entry, tc);
      }

      const caseCost = input.mode === 'deterministic' || entry.isLocal
        ? 0
        : estCaseCost;
      totalCostUsd += caseCost;

      // Programmatic artefact/JSON grading (never self-weakened by model).
      let graded = res.ok;
      let detail = graded ? 'Passed programmatic checks.' : 'Model call failed.';
      if (graded && tc.requiredTerms?.length) {
        const missing = tc.requiredTerms.filter((t) => !res.text.toLowerCase().includes(t.toLowerCase()));
        if (missing.length) {
          graded = false;
          detail = `Missing required term(s): ${missing.join(', ')}`;
        }
      }
      if (graded && tc.jsonKeys?.length) {
        try {
          const parsed = JSON.parse(res.text) as Record<string, unknown>;
          const missing = tc.jsonKeys.filter((k) => !(k in parsed));
          if (missing.length || (tc.requireToolCall && parsed.tool !== tc.requireToolCall)) {
            graded = false;
            detail = 'JSON payload missing expected keys or tool name.';
          }
        } catch {
          graded = false;
          detail = 'Output was not valid JSON.';
        }
      }

      const bucket = byDomain.get(tc.domain) ?? { passed: 0, total: 0, latencies: [], cost: 0, details: [] };
      bucket.total += 1;
      if (graded) bucket.passed += 1;
      bucket.latencies.push(res.latencyMs);
      bucket.cost += caseCost;
      bucket.details.push({ caseId: tc.id, ok: graded, detail });
      byDomain.set(tc.domain, bucket);
    }

    let nextEntry = {
      ...entry,
      evidenceProfiles: {
        ...entry.evidenceProfiles,
        mcc_benchmark: { ...entry.evidenceProfiles.mcc_benchmark },
      },
    };

    for (const [domain, bucket] of byDomain) {
      const score = Math.round((bucket.passed / Math.max(1, bucket.total)) * 100);
      const avgLat = Math.round(bucket.latencies.reduce((s, n) => s + n, 0) / Math.max(1, bucket.latencies.length));
      const costPerSuccess = bucket.passed > 0 ? Number((bucket.cost / bucket.passed).toFixed(6)) : null;

      results.push({
        modelId: entry.id,
        domain,
        passed: bucket.passed,
        total: bucket.total,
        score,
        avgLatencyMs: avgLat,
        costUsd: Number(bucket.cost.toFixed(6)),
        costPerSuccessUsd: costPerSuccess,
        caseDetails: bucket.details,
      });

      if (input.mode === 'live' || !nextEntry.evidenceProfiles.mcc_benchmark[domain]) {
        nextEntry.evidenceProfiles.mcc_benchmark[domain] = {
          domain,
          score,
          evidenceClass: 'mcc_benchmark',
          samples: bucket.total,
          uncertainty: Number((22 / Math.sqrt(bucket.total)).toFixed(1)),
          lastEvaluatedAt: startedAt,
          source: input.mode === 'live' ? 'mcc-live-eval' : 'mcc-simulated-eval',
        };
      }
      if (!nextEntry.latencyMsP50) nextEntry.latencyMsP50 = avgLat;
    }

    updatedById.set(entry.id, nextEntry);
  }

  return {
    ok: true,
    run: {
      id: input.runId,
      startedAt,
      finishedAt: new Date().toISOString(),
      mode: input.mode,
      suiteTitle: input.suiteTitle ?? 'Standard MCC Model Evaluation',
      budgetUsd: input.budgetUsd,
      totalCostUsd: Number(totalCostUsd.toFixed(6)),
      results,
    },
    updatedEntries: [...updatedById.values()],
  };
}

export function mergeEvaluationEntries(store: ModelRegistryStore, updatedEntries: readonly ModelRegistryEntry[]): ModelRegistryStore {
  const byId = new Map(updatedEntries.map((e) => [e.id, e]));
  return {
    ...store,
    entries: store.entries.map((entry) => byId.get(entry.id) ?? entry),
  };
}
