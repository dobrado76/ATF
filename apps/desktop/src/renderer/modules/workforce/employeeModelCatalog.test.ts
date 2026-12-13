import { describe, expect, it } from 'vitest';
import { CURSOR_MODEL_FALLBACK } from '../../../shared/cursorModelFallback';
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
  it('keeps Cursor fallback non-empty and includes Gemini 4 Neon', () => {
    expect(CURSOR_MODEL_FALLBACK.length).toBeGreaterThan(1);
    expect(CURSOR_MODEL_FALLBACK.some((m) => m.id === 'gemini-4-neon')).toBe(true);
    expect(CURSOR_MODEL_FALLBACK.find((m) => m.id === 'gemini-4-neon')?.label).toMatch(/Neon/i);
  });

  it('parses listCursorModels /v1/invoke shaped results', () => {
    const parsed = parseProviderModelsResult({
      ok: true,
      models: [
        { id: 'composer-2.5', label: 'Composer 2.5' },
        { id: 'gemini-4-neon', label: 'Gemini 4 Neon' },
      ],
    });
    expect(parsed.ok).toBe(true);
    expect(parsed.models.map((m) => m.id)).toEqual(['composer-2.5', 'gemini-4-neon']);
  });

  it('falls back when listCursorModels fails or returns empty', () => {
    const failed = resolveEditorModels({
      providerId: 'cursor',
      result: { ok: false, message: 'agent missing' },
    });
    expect(failed.models).toEqual(CURSOR_MODEL_FALLBACK);
    expect(failed.loadError).toMatch(/offline Cursor model list/i);

    const errored = resolveEditorModels({
      providerId: 'cursor',
      errorMessage: 'timeout',
      previous: [{ id: 'composer-2.5', label: 'Composer 2.5' }],
    });
    expect(errored.models).toEqual([{ id: 'composer-2.5', label: 'Composer 2.5' }]);
    expect(errored.loadError).toMatch(/timeout/i);
  });

  it('does not clear a non-empty previous Cursor list when a failed result has no models', () => {
    const previous = [
      { id: 'composer-2.5', label: 'Composer 2.5' },
      { id: 'gemini-4-neon', label: 'Gemini 4 Neon' },
    ];
    const resolved = resolveEditorModels({
      providerId: 'cursor',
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
      providerModels: CURSOR_MODEL_FALLBACK,
      selectedModel: 'custom-saved',
    });
    expect(options[0]).toEqual({ id: '', label: 'Account default (auto)' });
    expect(options.some((o) => o.id === 'custom-saved' && o.label.includes('(saved)'))).toBe(true);
    expect(options.some((o) => o.id === 'gemini-4-neon')).toBe(true);
    expect(preferPhoneModelListPicker(options.length)).toBe(true);
  });

  it('hints that Cursor models run on the Cursor subscription via CLI and do not call metered APIs', () => {
    const hint = preferredModelFieldHint({
      providerId: 'cursor',
      modelsLoading: false,
      modelCount: 7,
      modelSelection: 'fixed',
      titleCaseLabel: (v) => v,
    });
    expect(hint).toMatch(/Cursor CLI/);
    expect(hint).toMatch(/Cursor subscription/);
    expect(hint).toMatch(/does not call the Gemini/i);
  });

  it('labels empty Preferred provider as Auto and provides a multi-provider hint in Model Router mode', () => {
    expect(preferredProviderEmptyOptionLabel('router')).toMatch(/Auto.*Model Router/i);
    expect(preferredProviderEmptyOptionLabel('fixed')).toBe('None / account default');
    expect(preferredProviderFieldHint('router')).toMatch(/enabled connections/i);
    expect(preferredProviderFieldHint('router')).toMatch(/OpenAI, Gemini, Grok, LM Studio/i);
    expect(preferredProviderFieldHint('fixed')).toBeUndefined();
  });
});
