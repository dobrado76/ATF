import { useEffect, useRef, useState } from 'react';
import { Briefcase, Pause, Play, Settings2, X } from 'lucide-react';
import { employeeLabel } from '@mmg/domain/workforce/labels';
import { ModalBackdrop } from '../components/ModalBackdrop';
import { flashStatus } from '../state/statusBar';
import {
  COPILOT_MODEL_FALLBACK,
  buildModelPickerOptions,
  isCopilotProvider,
  preferPhoneModelListPicker,
  preferredModelFieldHint,
  preferredProviderEmptyOptionLabel,
  preferredProviderFieldHint,
  resolveEditorModels,
  shouldSyncEmployeeModelDraft,
  type CopilotModelOption,
} from '../modules/workforce/employeeModelCatalog';

export type PhoneEditableEmployee = {
  id: string;
  name?: string;
  title?: string;
  status?: string;
  actorKind?: string;
  preferredProviderId?: string;
  preferredModelId?: string;
  modelSelection?: 'fixed' | 'router';
  fallbackProviderId?: string;
};

type ProviderOption = { id: string; billing?: string };

function titleCaseLabel(value: string): string {
  return value.replace(/[A-Za-z0-9]+/g, (chunk) => chunk.charAt(0).toUpperCase() + chunk.slice(1).toLowerCase());
}

export function PhoneEmployeeSheet({
  employee,
  positionTitle,
  providers,
  open,
  onClose,
  onSaved,
}: {
  employee: PhoneEditableEmployee | null;
  positionTitle?: string;
  providers: ProviderOption[];
  open: boolean;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const [provider, setProvider] = useState('');
  const [model, setModel] = useState('');
  const [modelSelection, setModelSelection] = useState<'fixed' | 'router'>('fixed');
  const [modelFilter, setModelFilter] = useState('');
  const [status, setStatus] = useState('active');
  const [providerModels, setProviderModels] = useState<CopilotModelOption[]>(() => [...COPILOT_MODEL_FALLBACK]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsLoadError, setModelsLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [assignTitle, setAssignTitle] = useState('');
  const [assignCriteria, setAssignCriteria] = useState('');
  const [assigning, setAssigning] = useState(false);
  const lastSyncedEmployeeIdRef = useRef<string | undefined>(undefined);
  const modelsRequestIdRef = useRef(0);

  const dirty = Boolean(employee) && (
    (provider || '') !== (employee?.preferredProviderId ?? '')
    || (model.trim() || '') !== (employee?.preferredModelId ?? '')
    || modelSelection !== (employee?.modelSelection === 'router' ? 'router' : 'fixed')
    || status !== (employee?.status === 'paused' || employee?.status === 'disabled' ? employee.status : 'active')
  );

  useEffect(() => {
    if (!open) {
      lastSyncedEmployeeIdRef.current = undefined;
      return;
    }
    if (!employee) return;
    if (!shouldSyncEmployeeModelDraft({
      open,
      employeeId: employee.id,
      lastSyncedEmployeeId: lastSyncedEmployeeIdRef.current,
      dirty,
    })) {
      return;
    }
    lastSyncedEmployeeIdRef.current = employee.id;
    setProvider(employee.preferredProviderId ?? '');
    setModel(employee.preferredModelId ?? '');
    setModelSelection(employee.modelSelection === 'router' ? 'router' : 'fixed');
    setModelFilter('');
    setStatus(employee.status === 'paused' || employee.status === 'disabled' ? employee.status : 'active');
    setAssignTitle('');
    setAssignCriteria('');
  }, [employee, open, dirty]);

  useEffect(() => {
    if (!open) return;
    const requestId = ++modelsRequestIdRef.current;
    const effectiveProvider = provider || 'copilot';
    const cursor = isCopilotProvider(effectiveProvider);
    let seeded: CopilotModelOption[] = [];
    if (cursor) {
      seeded = [...COPILOT_MODEL_FALLBACK];
      setProviderModels((prev) => {
        seeded = prev.length > 0 ? prev : [...COPILOT_MODEL_FALLBACK];
        return seeded;
      });
    } else {
      setProviderModels([]);
    }
    setModelsLoading(true);
    setModelsLoadError(null);
    const request = cursor
      ? window.mmg.workforce.command({ action: 'listCopilotModels' })
      : window.mmg.workforce.command({ action: 'listProviderModels', providerId: effectiveProvider });
    void request
      .then((result) => {
        if (requestId !== modelsRequestIdRef.current) return;
        const resolved = resolveEditorModels({
          providerId: effectiveProvider,
          result,
          previous: cursor ? seeded : undefined,
        });
        setProviderModels(resolved.models);
        setModelsLoadError(resolved.loadError);
      })
      .catch((err) => {
        if (requestId !== modelsRequestIdRef.current) return;
        const message = err instanceof Error ? err.message : 'Could not load models.';
        const resolved = resolveEditorModels({
          providerId: effectiveProvider,
          errorMessage: message,
          previous: cursor ? seeded : undefined,
        });
        setProviderModels(resolved.models);
        setModelsLoadError(resolved.loadError);
      })
      .finally(() => {
        if (requestId === modelsRequestIdRef.current) setModelsLoading(false);
      });
  }, [open, provider]);

  if (!open || !employee) return null;

  const modelOptions = buildModelPickerOptions({
    providerModels,
    selectedModel: model,
    modelFilter,
  });
  const useListPicker = preferPhoneModelListPicker(modelOptions.length)
    && (isCopilotProvider(provider) || providerModels.length > 0);

  const saveSettings = async () => {
    setSaving(true);
    try {
      const result = await window.mmg.workforce.command({
        action: 'updateEmployee',
        employeeId: employee.id,
        preferredProviderId: provider || null,
        preferredModelId: model.trim() || null,
        modelSelection,
        status,
      }) as { ok?: boolean; message?: string };
      if (result?.ok) {
        flashStatus('Employee updated.', 'success');
        // Allow next open / post-save employee props to rehydrate the draft.
        lastSyncedEmployeeIdRef.current = undefined;
        await onSaved();
        onClose();
      } else {
        flashStatus(result?.message || 'Could not update employee.', 'warning');
      }
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : 'Could not update employee.', 'warning');
    } finally {
      setSaving(false);
    }
  };

  const createAssignment = async () => {
    const title = assignTitle.trim();
    if (!title) {
      flashStatus('Assignment needs a title.', 'warning');
      return;
    }
    setAssigning(true);
    try {
      const result = await window.mmg.workforce.command({
        action: 'createAssignment',
        employeeId: employee.id,
        title,
        acceptanceCriteria: assignCriteria.trim() || title,
      }) as { ok?: boolean; message?: string };
      if (result?.ok) {
        flashStatus(result.message || 'Assignment recorded.', 'success');
        setAssignTitle('');
        setAssignCriteria('');
        await onSaved();
      } else {
        flashStatus(result?.message || 'Could not create assignment.', 'warning');
      }
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : 'Could not create assignment.', 'warning');
    } finally {
      setAssigning(false);
    }
  };

  const togglePause = async () => {
    const next = status === 'paused' ? 'active' : 'paused';
    setSaving(true);
    try {
      const result = await window.mmg.workforce.command({
        action: 'updateEmployee',
        employeeId: employee.id,
        status: next,
      }) as { ok?: boolean; message?: string };
      if (result?.ok) {
        setStatus(next);
        flashStatus(next === 'paused' ? 'Employee paused.' : 'Employee resumed.', 'success');
        await onSaved();
      } else {
        flashStatus(result?.message || 'Could not change status.', 'warning');
      }
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : 'Could not change status.', 'warning');
    } finally {
      setSaving(false);
    }
  };

  const selectedLabel = modelOptions.find((item) => item.id === model)?.label
    || (model.trim() ? `${model.trim()} (saved)` : 'Account default (auto)');

  return (
    <ModalBackdrop onClose={onClose} allowBackdropDismiss={!dirty}>
      <div
        className="phone-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Employee settings"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="phone-sheet-head">
          <div>
            <h2 className="phone-sheet-title">
              <Settings2 size={15} aria-hidden="true" />
              <span>{employeeLabel(employee, positionTitle)}</span>
            </h2>
            <p className="phone-muted" style={{ margin: '4px 0 0' }}>
              Provider, GitHub Copilot model, status, and new assignments
            </p>
          </div>
          <button
            type="button"
            className="kf-icon-btn phone-sheet-close-btn"
            title="Close"
            aria-label="Close"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
          >
            <X size={16} />
          </button>
        </header>

        <div className="phone-sheet-body">
          <label className="phone-field">
            <span>Preferred provider</span>
            <select
              className="phone-input"
              value={provider}
              onChange={(e) => {
                const next = e.target.value;
                if (provider === 'copilot' && next !== 'copilot') setModel('');
                setProvider(next);
              }}
            >
              <option value="">{preferredProviderEmptyOptionLabel(modelSelection)}</option>
              {providers.map((item) => (
                <option key={item.id} value={item.id}>
                  {titleCaseLabel(item.id)}{item.billing ? ` · ${titleCaseLabel(item.billing)}` : ''}
                </option>
              ))}
            </select>
            {preferredProviderFieldHint(modelSelection) ? (
              <span className="phone-field-hint">
                {preferredProviderFieldHint(modelSelection)}
              </span>
            ) : null}
          </label>

          <label className="phone-field">
            <span>Model selection</span>
            <select
              className="phone-input"
              value={modelSelection}
              onChange={(e) => setModelSelection(e.target.value === 'router' ? 'router' : 'fixed')}
              aria-label="Model selection mode"
            >
              <option value="fixed">Fixed preferred model</option>
              <option value="router">Model Router</option>
            </select>
            <span className="phone-field-hint">
              Model Router matches task complexity to strength and token cost, and uses JEV when it is configured. Weak cheap models stay off routine work. Fixed pins one model (or GitHub Copilot auto).
            </span>
          </label>

          <div className="phone-field">
            <span>{modelSelection === 'router' ? 'Fallback / preferred model' : 'Preferred model'}</span>
            {providerModels.length > 10 ? (
              <input
                className="phone-input"
                type="search"
                value={modelFilter}
                onChange={(e) => setModelFilter(e.target.value)}
                placeholder={`Filter ${providerModels.length} models (e.g. gemini, opus, gpt)…`}
                aria-label="Filter models"
                style={{ marginBottom: 6 }}
              />
            ) : null}
            {useListPicker ? (
              <>
                <p className="phone-model-selected" aria-live="polite">
                  Selected: <strong>{selectedLabel}</strong>
                </p>
                <div
                  className="phone-model-picker"
                  role="listbox"
                  aria-label="Preferred model"
                >
                  {modelOptions.map((item) => {
                    const selected = item.id === model;
                    return (
                      <button
                        key={item.id || '__auto__'}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        className={`phone-model-picker-row kf-entry-row${selected ? ' is-selected' : ''}`}
                        onClick={() => setModel(item.id)}
                      >
                        <span className="phone-model-picker-label">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            ) : isCopilotProvider(provider) || providerModels.length > 0 ? (
              <select
                className="phone-input"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                aria-label="Preferred model"
              >
                {modelOptions.map((item) => (
                  <option key={item.id || '__auto__'} value={item.id}>{item.label}</option>
                ))}
              </select>
            ) : (
              <input
                className="phone-input"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="Optional model id"
              />
            )}
            <span className="phone-field-hint">
              {preferredModelFieldHint({
                providerId: provider,
                modelsLoading,
                modelCount: providerModels.filter((item) => item.id !== 'auto').length,
                loadError: modelsLoadError,
                modelSelection,
                titleCaseLabel,
              })}
            </span>
          </div>

          <label className="phone-field">
            <span>Status</span>
            <select className="phone-input" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="active">Active</option>
              <option value="paused">Paused</option>
              <option value="disabled">Deactivated</option>
            </select>
          </label>

          <div className="phone-sheet-actions">
            <button
              type="button"
              className="btn primary"
              disabled={saving || !dirty}
              onClick={() => void saveSettings()}
            >
              Save settings
            </button>
            <button
              type="button"
              className="kf-icon-btn"
              title={status === 'paused' ? 'Resume employee' : 'Pause employee'}
              aria-label={status === 'paused' ? 'Resume employee' : 'Pause employee'}
              disabled={saving}
              onClick={() => void togglePause()}
            >
              {status === 'paused' ? <Play size={15} /> : <Pause size={15} />}
            </button>
          </div>

          <section className="phone-sheet-section">
            <h3 className="phone-section-label">
              <Briefcase size={13} aria-hidden="true" />
              <span>New assignment</span>
            </h3>
            <label className="phone-field">
              <span>Title</span>
              <input
                className="phone-input"
                value={assignTitle}
                onChange={(e) => setAssignTitle(e.target.value)}
                placeholder="What should they do?"
              />
            </label>
            <label className="phone-field">
              <span>Acceptance criteria</span>
              <textarea
                className="phone-input"
                rows={3}
                value={assignCriteria}
                onChange={(e) => setAssignCriteria(e.target.value)}
                placeholder="Optional success criteria"
              />
            </label>
            <button
              type="button"
              className="btn"
              disabled={assigning || !assignTitle.trim()}
              onClick={() => void createAssignment()}
            >
              {assigning ? 'Recording…' : 'Record assignment'}
            </button>
          </section>
        </div>
      </div>
    </ModalBackdrop>
  );
}
