import { describe, expect, it } from 'vitest';
import { COPILOT_MODEL_FALLBACK } from '../../../shared/copilotModelFallback';
import { curatedProviderModels } from '../../../shared/providerModelCatalog';
import {
  buildModelPickerOptions,
  parseProviderModelsResult,
  preferPhoneModelListPicker,
  preferredModelFieldHint,
  preferredProviderEmptyOptionLabel,
  preferredProviderFieldHint,
  resolveEditorModels,
  shouldSyncEmployeeModelDraft,
} from './employeeModelCatalog';

describe('employeeModelCatalog', () => {
  it('keeps the Copilot CLI fallback non-empty and includes Gemini 4 Neon', () => {
    expect(COPILOT_MODEL_FALLBACK.length).toBeGreaterThan(1);
    expect(COPILOT_MODEL_FALLBACK.some((m) => m.id === 'gemini-4-neon')).toBe(true);
    expect(COPILOT_MODEL_FALLBACK.find((m) => m.id === 'gemini-4-neon')?.label).toMatch(/Neon/i);
  });

  it('parses listCopilotModels /v1/invoke shaped results', () => {
    const parsed = parseProviderModelsResult({
      ok: true,
      models: [
        { id: 'gpt-6.3-astra', label: 'GPT-6.3 Astra' },
        { id: 'gemini-4-neon', label: 'Gemini 4 Neon' },
      ],
    });
    expect(parsed.ok).toBe(true);
    expect(parsed.models.map((m) => m.id)).toEqual(['gpt-6.3-astra', 'gemini-4-neon']);
  });

  it('falls back when listCopilotModels fails or returns empty', () => {
    const failed = resolveEditorModels({
      providerId: 'copilot',
      result: { ok: false, message: 'agent missing' },
    });
    expect(failed.models).toEqual(COPILOT_MODEL_FALLBACK);
    expect(failed.loadError).toMatch(/installed CLI fallback model list/i);

    const errored = resolveEditorModels({
      providerId: 'copilot',
      errorMessage: 'timeout',
      previous: [{ id: 'gpt-6.3-astra', label: 'GPT-6.3 Astra' }],
    });
    expect(errored.models).toEqual([{ id: 'gpt-6.3-astra', label: 'GPT-6.3 Astra' }]);
    expect(errored.loadError).toMatch(/timeout/i);
  });

  it('does not clear a non-empty previous Copilot list when a failed result has no models', () => {
    const previous = [
      { id: 'gpt-6.3-astra', label: 'GPT-6.3 Astra' },
      { id: 'gemini-4-neon', label: 'Gemini 4 Neon' },
    ];
    const resolved = resolveEditorModels({
      providerId: 'copilot',
      result: { ok: false, message: 'spawn failed' },
      previous,
    });
    expect(resolved.models).toEqual(previous);
  });

  it('lists gemini-4-neon for provider gemini', () => {
    const models = curatedProviderModels('gemini');
    expect(models.some((m) => m.id === 'gemini-4-neon')).toBe(true);
  });

  it('retains dirty draft across employee prop churn for the same employee id', () => {
    expect(shouldSyncEmployeeModelDraft({
      open: true,
      employeeId: 'eng-1',
      lastSyncedEmployeeId: 'eng-1',
      dirty: true,
    })).toBe(false);
    expect(shouldSyncEmployeeModelDraft({
      open: true,
      employeeId: 'eng-1',
      lastSyncedEmployeeId: 'eng-1',
      dirty: false,
    })).toBe(true);
    expect(shouldSyncEmployeeModelDraft({
      open: true,
      employeeId: 'eng-2',
      lastSyncedEmployeeId: 'eng-1',
      dirty: true,
    })).toBe(true);
  });

  it('builds picker options with saved model and prefers list UI when count > 1', () => {
    const options = buildModelPickerOptions({
      providerModels: COPILOT_MODEL_FALLBACK,
      selectedModel: 'custom-saved',
    });
    expect(options[0]).toEqual({ id: '', label: 'Account default (auto)' });
    expect(options.some((o) => o.id === 'custom-saved' && o.label.includes('(saved)'))).toBe(true);
    expect(options.some((o) => o.id === 'gemini-4-neon')).toBe(true);
    expect(preferPhoneModelListPicker(options.length)).toBe(true);
  });

  it('hints that Copilot models run through the authenticated CLI', () => {
    const hint = preferredModelFieldHint({
      providerId: 'copilot',
      modelsLoading: false,
      modelCount: 7,
      modelSelection: 'fixed',
      titleCaseLabel: (v) => v,
    });
    expect(hint).toMatch(/GitHub Copilot CLI/);
    expect(hint).toMatch(/authenticated GitHub account/i);
  });

  it('labels empty Preferred provider as Auto and provides a multi-provider hint in Model Router mode', () => {
    expect(preferredProviderEmptyOptionLabel('router')).toMatch(/Auto.*Model Router/i);
    expect(preferredProviderEmptyOptionLabel('fixed')).toBe('None / account default');
    expect(preferredProviderFieldHint('router')).toMatch(/enabled connections/i);
    expect(preferredProviderFieldHint('router')).toMatch(/OpenAI, Gemini, Grok, LM Studio/i);
    expect(preferredProviderFieldHint('fixed')).toBeUndefined();
  });
});
