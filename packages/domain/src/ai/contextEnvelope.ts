import type { ContextPackage } from '../search/contextPackage.js';
import type { BoundedAiTask } from './types.js';

/**
 * The full context envelope sent to an AI role: task definition, policy constraints, expected
 * output contract, and a token budget. This is the auditable unit (spec 21) — everything the model
 * sees is bounded and disclosed.
 */
export interface ContextEnvelope {
  task: {
    name: BoundedAiTask;
    instruction: string;
    focusId?: string;
  };
  policy: {
    proposalOnly: true;
    mayCreateCanonical: false;
    allowExternal: boolean;
    disclosedPaths: string[];
    redactSecrets: true;
  };
  output: {
    format: 'json' | 'text';
    schemaName?: string;
  };
  budget: {
    maxContextChars: number;
    maxOutputTokens: number;
    estimatedContextChars: number;
    withinBudget: boolean;
  };
  context: ContextPackage;
}

const TASK_INSTRUCTIONS: Record<BoundedAiTask, string> = {
  summarise_asset:
    'Summarise the focused asset in 2-4 sentences using only the provided context. Return {"summary": string}.',
  suggest_tags:
    'Suggest 3-8 concise topical tags from the provided context. Return {"tags": string[]}.',
  propose_relationships:
    'Propose typed relationships between entities in the context. Return {"relationships": [{"toId": string, "type": string}]}.',
  explain_coverage_gaps:
    'Explain the most important coverage gaps and suggested next actions. Return {"gaps": [{"reason": string, "action": string}]}.',
  score_publication_appeal:
    'Score how compelling the publication listing/abstract is for attracting downloads and readers. Return {"overallScore": number, "abstractAppeal": number, "clarity": number, "discoverability": number, "summary": string, "suggestions": string[]}. Scores are 0-100.',
  add_new_asset:
    'Inspect provided source files/folders and propose fields for a new asset. Return {"asset":{"title":string,"slug":string,"assetType":string,"status":string,"ipId":string,"priority"?:string,"code"?:string,"tags"?:string[],"externalAssetFolder"?:string},"rationale":string,"evidence":string[],"summaryMarkdown"?:string}. Proposal only — never claim the asset was created.',
  generate_marketing_variants:
    'Draft a grounded Campaign strategy, marketing angles, and channel-specific variants using only the supplied context. Unsupported factual claims must be marked needs_human_verification. Proposal only; never approve, schedule, publish, or request an external side effect.',
  analyze_marketing_effectiveness:
    'Analyze the supplied deterministic marketing insight summary. Return evidence-linked recommendations and explicit limitations. Proposal only; never change Campaign, Promotion, review, schedule, or publishing state.',
  rewrite_journal_remix:
    'Reword the supplied journal article for one other channel. Keep the parent facts, change the wording and shape, and return {"title": string, "description": string, "markdown": string}. This is a local remix draft, not a website publish.',
};

const OUTPUT_FORMAT: Record<BoundedAiTask, { format: 'json' | 'text'; schemaName?: string }> = {
  summarise_asset: { format: 'json', schemaName: 'summary' },
  suggest_tags: { format: 'json', schemaName: 'tags' },
  propose_relationships: { format: 'json', schemaName: 'relationships' },
  explain_coverage_gaps: { format: 'json', schemaName: 'gaps' },
  score_publication_appeal: { format: 'json', schemaName: 'publication_appeal' },
  add_new_asset: { format: 'json', schemaName: 'new_asset' },
  generate_marketing_variants: { format: 'json', schemaName: 'marketing_variants' },
  analyze_marketing_effectiveness: {
    format: 'json',
    schemaName: 'marketing_effectiveness_analysis',
  },
  rewrite_journal_remix: { format: 'json', schemaName: 'journal_remix' },
};

export function buildContextEnvelope(input: {
  task: BoundedAiTask;
  context: ContextPackage;
  focusId?: string;
  allowExternal: boolean;
  disclosedPaths: string[];
  maxContextChars?: number;
  maxOutputTokens?: number;
}): ContextEnvelope {
  const maxContextChars = input.maxContextChars ?? 24_000;
  const estimatedContextChars = JSON.stringify(input.context).length;
  return {
    task: {
      name: input.task,
      instruction: TASK_INSTRUCTIONS[input.task],
      focusId: input.focusId,
    },
    policy: {
      proposalOnly: true,
      mayCreateCanonical: false,
      allowExternal: input.allowExternal,
      disclosedPaths: input.disclosedPaths,
      redactSecrets: true,
    },
    output: OUTPUT_FORMAT[input.task],
    budget: {
      maxContextChars,
      maxOutputTokens: input.maxOutputTokens ?? 1_024,
      estimatedContextChars,
      withinBudget: estimatedContextChars <= maxContextChars,
    },
    context: input.context,
  };
}
