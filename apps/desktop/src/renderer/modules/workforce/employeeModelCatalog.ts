import { COPILOT_MODEL_FALLBACK, type CopilotModelOption } from '../../../shared/copilotModelFallback';

export type { CopilotModelOption };

export { COPILOT_MODEL_FALLBACK };

export type ParsedModelListResult = {
  models: CopilotModelOption[];
  ok: boolean;
  message?: string;
};

/** Parse listCopilotModels / listProviderModels IPC or /v1/invoke result. */
export function parseProviderModelsResult(result: unknown): ParsedModelListResult {
  if (!result || typeof result !== 'object') {
    return { models: [], ok: false, message: 'Could not load models.' };
  }
  const record = result as { ok?: unknown; models?: unknown; message?: unknown };
  const rawModels = record.models;
  const models = Array.isArray(rawModels)
    ? (rawModels as Array<{ id?: string; label?: string }>)
      .filter((item) => typeof item?.id === 'string' && String(item.id).trim())
      .map((item) => ({ id: String(item.id).trim(), label: String(item.label ?? item.id).trim() || String(item.id).trim() }))
    : [];
  const ok = record.ok !== false;
  const message = typeof record.message === 'string' && record.message.trim()
    ? record.message.trim()
    : undefined;
  if (!ok) {
    return { models, ok: false, message: message || 'Could not load models.' };
  }
  return { models, ok: true, message };
}

export function isCopilotProvider(providerId: string | undefined | null): boolean {
  const id = String(providerId ?? '').trim().toLowerCase();
  return !id || id === 'copilot';
}

/**
 * Resolve the model list for the editor after a list*Models round-trip.
 * Copilot keeps a versioned UI fallback when live CLI model discovery fails.
 * Superseded in-flight callers should skip applying — this helper only merges a applied result.
 */
export function resolveEditorModels(input: {
  providerId: string | undefined | null;
  result?: unknown;
  errorMessage?: string;
  previous?: CopilotModelOption[];
}): { models: CopilotModelOption[]; loadError: string | null; fromFallback: boolean } {
  const copilot = isCopilotProvider(input.providerId);
  if (input.errorMessage) {
    if (copilot) {
      const previous = input.previous?.length ? input.previous : COPILOT_MODEL_FALLBACK;
      return {
        models: previous,
        loadError: `${input.errorMessage} Showing the installed CLI fallback model list.`,
        fromFallback: true,
      };
    }
    return {
      models: input.previous ?? [],
      loadError: input.errorMessage,
      fromFallback: false,
    };
  }

  const parsed = parseProviderModelsResult(input.result);
  if (parsed.models.length > 0) {
    return {
      models: parsed.models,
      loadError: parsed.ok ? null : (parsed.message ? `${parsed.message} Showing returned models.` : null),
      fromFallback: false,
    };
  }

  if (copilot) {
    const previous = input.previous?.length ? input.previous : COPILOT_MODEL_FALLBACK;
    return {
      models: previous,
      loadError: parsed.message
        ? `${parsed.message} Showing the installed CLI fallback model list.`
        : 'Could not refresh GitHub Copilot CLI models. Showing the installed CLI fallback list.',
      fromFallback: true,
    };
  }

  return {
    models: [],
    loadError: parsed.message || (parsed.ok ? null : 'Could not load models.'),
    fromFallback: false,
  };
}

export function preferredProviderEmptyOptionLabel(modelSelection: 'fixed' | 'router'): string {
  return modelSelection === 'router'
    ? 'Auto (Model Router chooses provider per task)'
    : 'None / account default';
}

export function preferredProviderFieldHint(modelSelection: 'fixed' | 'router'): string | undefined {
  if (modelSelection !== 'router') return undefined;
  return 'Leave on Auto so Model Router picks models across all enabled connections (OpenAI, Gemini, Grok, LM Studio, etc.). Choosing a specific provider restricts or prefers that provider.';
}

export function preferredModelFieldHint(input: {
  providerId: string | undefined | null;
  modelsLoading: boolean;
  modelCount: number;
  loadError?: string | null;
  modelSelection: 'fixed' | 'router';
  titleCaseLabel: (value: string) => string;
}): string {
  if (input.modelsLoading) {
    return isCopilotProvider(input.providerId)
      ? 'Loading models from the GitHub Copilot CLI…'
      : 'Loading models…';
  }
  if (input.loadError) return input.loadError;
  if (input.modelSelection === 'router') {
    return 'Optional pin used as a routing hint / fallback. Router still chooses per task.';
  }
  if (isCopilotProvider(input.providerId)) {
    return input.modelCount > 0
      ? `GitHub Copilot CLI models (${input.modelCount}). Runs through the installed \`copilot\` CLI and its authenticated GitHub account.`
      : 'GitHub Copilot CLI models. Runs through the installed `copilot` CLI and its authenticated GitHub account.';
  }
  if (input.modelCount > 0) {
    return `${input.modelCount} model(s) available for ${input.titleCaseLabel(input.providerId || '')}.`;
  }
  return 'Enter a model id or leave blank for account default.';
}

/** Whether the Phone editor should use scrollable list buttons instead of a native <select>. */
export function preferPhoneModelListPicker(optionCount: number): boolean {
  return optionCount > 1;
}

export function buildModelPickerOptions(input: {
  providerModels: CopilotModelOption[];
  selectedModel: string;
  modelFilter?: string;
}): Array<{ id: string; label: string }> {
  const q = (input.modelFilter ?? '').trim().toLowerCase();
  const options: Array<{ id: string; label: string }> = [
    { id: '', label: 'Account default (auto)' },
  ];
  const selected = input.selectedModel.trim();
  if (
    selected
    && selected !== 'auto'
    && !input.providerModels.some((item) => item.id === selected)
  ) {
    options.push({ id: selected, label: `${selected} (saved)` });
  }
  for (const item of input.providerModels) {
    if (item.id === 'auto') continue;
    if (q && !item.id.toLowerCase().includes(q) && !item.label.toLowerCase().includes(q)) continue;
    options.push({ id: item.id, label: item.label });
  }
  return options;
}

/** Keep draft provider/model when employee props churn mid-edit. */
export function shouldSyncEmployeeModelDraft(input: {
  open: boolean;
  employeeId: string | undefined;
  lastSyncedEmployeeId: string | undefined;
  dirty: boolean;
}): boolean {
  if (!input.open || !input.employeeId) return false;
  if (input.lastSyncedEmployeeId !== input.employeeId) return true;
  return !input.dirty;
}
