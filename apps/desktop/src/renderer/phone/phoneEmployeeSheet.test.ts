import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { COPILOT_MODEL_FALLBACK } from '../../shared/copilotModelFallback';
import {
  resolveEditorModels,
  shouldSyncEmployeeModelDraft,
} from '../modules/workforce/employeeModelCatalog';

const dir = path.dirname(fileURLToPath(import.meta.url));

describe('PhoneEmployeeSheet model picker', () => {
  it('seeds GitHub Copilot fallback immediately and never clears to empty on list failure', () => {
    const emptyFail = resolveEditorModels({
      providerId: 'copilot',
      result: { ok: false, message: 'CLI timeout' },
    });
    expect(emptyFail.models.length).toBeGreaterThan(1);
    expect(emptyFail.models).toEqual(COPILOT_MODEL_FALLBACK);
    expect(emptyFail.models.some((m) => m.id === 'gemini-4-neon')).toBe(true);

    const thrown = resolveEditorModels({
      providerId: 'copilot',
      errorMessage: 'The home library could not complete that action.',
    });
    expect(thrown.models.length).toBeGreaterThan(1);
    expect(thrown.loadError).toMatch(/installed CLI fallback model list/i);
  });

  it('keeps dirty model selection when employee props churn', () => {
    expect(shouldSyncEmployeeModelDraft({
      open: true,
      employeeId: 'softeng',
      lastSyncedEmployeeId: 'softeng',
      dirty: true,
    })).toBe(false);
  });

  it('uses Phone-safe list picker and dirty draft guards in the sheet source', () => {
    const sheet = readFileSync(path.join(dir, 'PhoneEmployeeSheet.tsx'), 'utf8');
    expect(sheet).toMatch(/COPILOT_MODEL_FALLBACK/);
    expect(sheet).toMatch(/shouldSyncEmployeeModelDraft/);
    expect(sheet).toMatch(/phone-model-picker/);
    expect(sheet).toMatch(/preferPhoneModelListPicker/);
    expect(sheet).toMatch(/preferredProviderId/);
    expect(sheet).toMatch(/preferredModelId/);
    expect(sheet).toMatch(/modelSelection/);
    expect(sheet).toMatch(/preferredProviderEmptyOptionLabel/);
    expect(sheet).toMatch(/preferredProviderFieldHint/);
    expect(sheet).toMatch(/modelsRequestIdRef/);
    expect(sheet).not.toMatch(/if \(!cancelled\) setProviderModels\(\[\]\)/);
  });
});
