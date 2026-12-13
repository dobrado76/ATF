import { buildGuidanceInstructionAppendix, resolveGuidanceFromAnswer } from './guidance.js';
import { hintEpistemicFromAnswer, PASD_SUPPORT_INSTRUCTIONS } from './instructions.js';
import { extractCitations, extractResponseText, type OpenAiFsClient } from './openaiFileSearch.js';
import { readPasdSyncRecord } from './records.js';
import type { PasdAskContext, PasdAskResult } from './types.js';

function buildUserInput(question: string, context: PasdAskContext | undefined, documentVersionHint?: string): string {
  const contextLines = [
    context?.appVersion ? `Installed MCC version: ${context.appVersion}` : null,
    context?.route ? `Active route: ${context.route}` : null,
    context?.moduleId ? `Active module: ${context.moduleId}` : null,
    context?.tab ? `Selected tab: ${context.tab}` : null,
    context?.clientServerMode ? `Mode: ${context.clientServerMode}` : null,
    context?.helpMode ? `Help mode: ${context.helpMode}` : null,
    context?.controlIds?.length ? `Known UI control ids: ${context.controlIds.join(', ')}` : null,
    context?.visibleErrorText ? `Visible error text: ${context.visibleErrorText.slice(0, 500)}` : null,
    context?.screenDescription ? `Screen description (observational, not authoritative): ${context.screenDescription.slice(0, 800)}` : null,
    documentVersionHint ? `PASD document version hint: ${documentVersionHint}` : null,
  ].filter(Boolean);

  return [
    contextLines.length ? `Application context (minimal):\n${contextLines.join('\n')}` : null,
    `User question:\n${question}`,
    'Prefer PASD File Search evidence over visual guessing. Distinguish what is visible from what documentation establishes.',
  ].filter(Boolean).join('\n\n');
}

export async function askPasdSupport(input: {
  statePath: string;
  client: OpenAiFsClient;
  question: string;
  model: string;
  context?: PasdAskContext;
  includeSearchResults?: boolean;
  maxNumResults?: number;
  imageUrl?: string;
}): Promise<PasdAskResult | { ok: false; message: string }> {
  const record = readPasdSyncRecord(input.statePath);
  if (record.lastSyncStatus !== 'ready' || !record.vectorStoreId) {
    return {
      ok: false,
      message: 'PASD documentation is not indexed yet. Run documentation sync (BYOK OpenAI) or use offline document search.',
    };
  }
  const question = input.question.trim();
  if (!question) return { ok: false, message: 'Question is required.' };

  const userInput = buildUserInput(question, input.context, record.documentVersionHint);
  const instructions = `${PASD_SUPPORT_INSTRUCTIONS}\n\n${buildGuidanceInstructionAppendix()}`;

  const response = await input.client.createResponse({
    model: input.model,
    instructions,
    userInput,
    vectorStoreId: record.vectorStoreId,
    maxNumResults: input.maxNumResults ?? 8,
    includeSearchResults: input.includeSearchResults === true,
    imageUrl: input.imageUrl,
  });

  const answer = extractResponseText(response);
  if (!answer) {
    return { ok: false, message: 'Provider returned an empty support answer.' };
  }

  const guidance = resolveGuidanceFromAnswer(answer);

  return {
    ok: true,
    answer,
    epistemicHint: hintEpistemicFromAnswer(answer),
    citations: extractCitations(response),
    model: input.model,
    documentHash: record.documentHash,
    vectorStoreId: record.vectorStoreId,
    usage: {
      inputTokens: response.usage?.input_tokens,
      outputTokens: response.usage?.output_tokens,
      totalTokens: response.usage?.total_tokens,
    },
    retrievalIncluded: input.includeSearchResults === true,
    guidanceTargetIds: guidance.targetIds,
    imageAttached: Boolean(input.imageUrl?.trim()),
    honesty:
      'Answer used OpenAI hosted File Search over the indexed PASD document. Visual input (if any) is observational only. Absence of retrieval is not proof of unsupported functionality. No local GPU model was used.',
  };
}

/** Explicit consult bridge for live/visual adapters — same File Search authority as text ask. */
export async function consultPasdSupport(input: {
  statePath: string;
  client: OpenAiFsClient;
  question: string;
  model: string;
  context?: PasdAskContext;
  includeSearchResults?: boolean;
}): Promise<PasdAskResult | { ok: false; message: string }> {
  return askPasdSupport({
    ...input,
    context: { ...input.context, helpMode: input.context?.helpMode ?? 'live' },
  });
}
