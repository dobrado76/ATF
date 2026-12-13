import { useState } from 'react';
import type { WorkExecutionPolicy, WorkSpecification } from '@mmg/domain/workforce';
import { flashStatus } from '../../state/statusBar';

const POLICY_OPTIONS: Array<{ id: WorkExecutionPolicy; label: string; hint: string }> = [
  { id: 'plan_only', label: 'Plan only', hint: 'Research, design and propose a solution. No implementation.' },
  { id: 'supervised', label: 'Supervised execution', hint: 'Plan and perform authorised implementation work, including tests. Asks before consequential changes.' },
  { id: 'bounded_autonomous', label: 'Bounded autonomous', hint: 'Completes the work within permissions and budget, escalating only when necessary.' },
];

export function policyLabel(policy: string): string {
  return POLICY_OPTIONS.find((item) => item.id === policy)?.label ?? policy;
}

/** Natural-language intake. MCC writes the specification; the user only states the outcome. */
export function WorkRequestComposer({
  employees,
  onSubmitted,
  compact = false,
}: {
  employees?: Array<{ id: string; label: string }>;
  onSubmitted?: (spec: WorkSpecification, message: string) => void;
  compact?: boolean;
}) {
  const [request, setRequest] = useState('');
  const [policy, setPolicy] = useState<WorkExecutionPolicy>('supervised');
  const [coordinator, setCoordinator] = useState('');
  const [maxCost, setMaxCost] = useState('');
  const [external, setExternal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string>('');

  const payload = () => ({
    request,
    policy,
    ...(coordinator ? { coordinatorEmployeeId: coordinator } : {}),
    ...(maxCost.trim() && Number.isFinite(Number(maxCost)) ? { maxCostUsd: Number(maxCost) } : {}),
    allowExternalProviders: external,
  });

  const showPreview = async () => {
    const result = await window.mmg.workforce.workPreview(payload()) as { ok: boolean; message?: string; markdown?: string };
    if (!result.ok) {
      flashStatus(result.message ?? 'Could not preview.', 'warning');
      return;
    }
    setPreview(result.markdown ?? '');
  };

  const submit = async () => {
    setBusy(true);
    try {
      const result = await window.mmg.workforce.workSubmit(payload()) as { ok: boolean; message?: string; spec?: WorkSpecification };
      if (!result.ok || !result.spec) {
        flashStatus(result.message ?? 'The request was not accepted.', 'warning');
        return;
      }
      flashStatus(result.message ?? 'Work started.', 'success');
      setRequest('');
      setPreview('');
      onSubmitted?.(result.spec, result.message ?? '');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="work-composer" data-testid="work-request-composer">
      <textarea
        data-testid="work-request-input"
        rows={compact ? 2 : 3}
        placeholder="Describe the outcome you want, e.g. “Cosner, investigate how Context Seed dependencies work, design something better, implement and test it.”"
        value={request}
        onChange={(event) => setRequest(event.target.value)}
        style={{ width: '100%' }}
      />
      <div className="toolbar" style={{ flexWrap: 'wrap', marginBottom: 0 }}>
        <select data-testid="work-policy" value={policy} onChange={(event) => setPolicy(event.target.value as WorkExecutionPolicy)} title={POLICY_OPTIONS.find((item) => item.id === policy)?.hint}>
          {POLICY_OPTIONS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
        {employees?.length ? (
          <select data-testid="work-coordinator" value={coordinator} onChange={(event) => setCoordinator(event.target.value)} title="Who coordinates. Leave on automatic to let MCC pick from the request and the organisation.">
            <option value="">Coordinator: automatic</option>
            {employees.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        ) : null}
        {compact ? null : (
          <input
            data-testid="work-max-cost"
            style={{ width: 120 }}
            inputMode="decimal"
            placeholder="Max $ (optional)"
            value={maxCost}
            onChange={(event) => setMaxCost(event.target.value)}
            title="Cost ceiling for this request. MCC asks before exceeding it."
          />
        )}
        <label className="page-sub" title="Optional for this Work Engine request. OpenAI workforce calls already use standing consent when an API key is saved in Settings — Phone Chat does not need this tick.">
          <input type="checkbox" checked={external} onChange={(event) => setExternal(event.target.checked)} /> External providers
        </label>
        <button type="button" className="btn" data-testid="work-preview" disabled={busy || request.trim().length < 4} onClick={() => void showPreview()}>
          Preview specification
        </button>
        <button type="button" className="btn primary" data-testid="work-submit" disabled={busy || request.trim().length < 4} onClick={() => void submit()}>
          {busy ? 'Working…' : 'Start'}
        </button>
      </div>
      <p className="page-sub" style={{ margin: '4px 0 0' }}>{POLICY_OPTIONS.find((item) => item.id === policy)?.hint}</p>
      {preview ? (
        <details open data-testid="work-preview-markdown">
          <summary>Specification MCC would write (nothing saved yet)</summary>
          <pre className="work-spec-markdown">{preview}</pre>
        </details>
      ) : null}
    </div>
  );
}
