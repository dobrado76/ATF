import { useEffect, useMemo, useState } from 'react';
import { FlaskConical, Plus, Play, GitCompare, LineChart, FileText } from 'lucide-react';
import { ModalBackdrop } from '../../components/ModalBackdrop';
import { PageTitle } from '../../components/PageTitle';
import { flashStatus } from '../../state/statusBar';

type ModelInfo = { id: string; version: string; title: string; category: string; description: string };
type ParamDef = { id: string; label: string; unit: string; type: string; defaultValue: number | boolean; minimum?: number; maximum?: number };
type ParameterValue = {
  parameterId: string;
  value: number | boolean;
  provenance: string;
  unit: string;
  distribution?: { kind: string; min?: number; max?: number; mean?: number; stdev?: number; mode?: number; value?: number };
};
type Variant = { id: string; label: string; kind: string; differsFromBaseline: string[]; parameters: ParameterValue[] };
type Metric = { id: string; label: string; unit: string; value: number; origin: string };
type Run = {
  id: string;
  kind: string;
  variantId: string;
  metrics: Metric[];
  series?: Array<{ label: string; value: number }>;
  sensitivity?: Array<{ parameterId: string; label: string; swing: number; lowMetric: number; highMetric: number }>;
  monteCarlo?: Array<{ metricId: string; mean: number; p05: number; p95: number; samples: number }>;
  diagnostics: string[];
  ranAt: string;
};
type Project = {
  id: string;
  title: string;
  objective: string;
  modelId: string;
  modelVersion: string;
  baselineVariantId: string;
  variants: Variant[];
  runs: Run[];
  conclusions: Array<{ text: string; kind: string }>;
};
type ModelDetail = { id: string; parameters: ParamDef[]; outputs: Array<{ id: string; label: string; unit: string }> };

export function ScenarioLabPage() {
  const [honesty, setHonesty] = useState('');
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [project, setProject] = useState<Project | null>(null);
  const [model, setModel] = useState<ModelDetail | null>(null);
  const [variantId, setVariantId] = useState('');
  const [busy, setBusy] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createDirty, setCreateDirty] = useState(false);
  const [createTitle, setCreateTitle] = useState('');
  const [createObjective, setCreateObjective] = useState('');
  const [createModel, setCreateModel] = useState('financial-projection');
  const [draftParams, setDraftParams] = useState<ParameterValue[]>([]);
  const [comparison, setComparison] = useState<Record<string, unknown> | null>(null);
  const [report, setReport] = useState<Record<string, unknown> | null>(null);

  const activeVariant = useMemo(
    () => project?.variants.find((v) => v.id === variantId) ?? project?.variants[0],
    [project, variantId],
  );
  const latestRun = useMemo(() => {
    if (!project || !activeVariant) return null;
    return project.runs.find((r) => r.variantId === activeVariant.id) ?? project.runs[0] ?? null;
  }, [project, activeVariant]);

  async function reloadList() {
    const listed = await window.mmg.scenarioLab.list({ limit: 40 });
    if (listed.ok) setProjects((listed.projects as Project[]) ?? []);
  }

  async function openProject(id: string) {
    const got = await window.mmg.scenarioLab.get(id);
    if (!got.ok) {
      flashStatus(String(got.message ?? 'Could not load project'), 'error');
      return;
    }
    const next = got.project as Project;
    setProject(next);
    setModel((got.model as ModelDetail) ?? null);
    setVariantId(next.baselineVariantId || next.variants[0]?.id || '');
    setDraftParams(next.variants.find((v) => v.id === (next.baselineVariantId || next.variants[0]?.id))?.parameters ?? []);
    setComparison(null);
    setReport(null);
  }

  useEffect(() => {
    void (async () => {
      const caps = await window.mmg.scenarioLab.capabilities();
      if (caps.ok) {
        setHonesty(String(caps.honesty ?? ''));
        setModels((caps.models as ModelInfo[]) ?? []);
        if ((caps.models as ModelInfo[])?.[0]?.id) setCreateModel((caps.models as ModelInfo[])[0]!.id);
      }
      await reloadList();
    })();
  }, []);

  useEffect(() => {
    if (activeVariant) setDraftParams(activeVariant.parameters);
  }, [activeVariant?.id]);

  async function createProject() {
    setBusy(true);
    try {
      const created = await window.mmg.scenarioLab.create({
        title: createTitle.trim() || undefined,
        objective: createObjective.trim() || undefined,
        modelId: createModel,
      });
      if (!created.ok) {
        flashStatus(String(created.message ?? 'Create failed'), 'error');
        return;
      }
      setCreateOpen(false);
      setCreateDirty(false);
      await reloadList();
      await openProject((created.project as Project).id);
      flashStatus('Scenario project created', 'success');
    } finally {
      setBusy(false);
    }
  }

  async function saveParams() {
    if (!project || !activeVariant) return;
    setBusy(true);
    try {
      const updated = await window.mmg.scenarioLab.updateAssumptions({
        projectId: project.id,
        variantId: activeVariant.id,
        parameters: draftParams,
      });
      if (!updated.ok) {
        flashStatus(String(updated.message ?? 'Update failed'), 'error');
        return;
      }
      setProject(updated.project as Project);
      flashStatus('Parameters saved (not auto-run)', 'success');
    } finally {
      setBusy(false);
    }
  }

  async function run(kind: 'run' | 'sensitivity' | 'monteCarlo') {
    if (!project || !activeVariant) return;
    setBusy(true);
    try {
      await saveParamsQuiet();
      const result = kind === 'run'
        ? await window.mmg.scenarioLab.run({ projectId: project.id, variantId: activeVariant.id })
        : kind === 'sensitivity'
          ? await window.mmg.scenarioLab.sensitivity({ projectId: project.id, variantId: activeVariant.id })
          : await window.mmg.scenarioLab.monteCarlo({ projectId: project.id, variantId: activeVariant.id });
      if (!result.ok) {
        flashStatus(String(result.message ?? 'Run failed'), 'error');
        return;
      }
      setProject(result.project as Project);
      flashStatus(`${kind} complete`, 'success');
      await reloadList();
    } finally {
      setBusy(false);
    }
  }

  async function saveParamsQuiet() {
    if (!project || !activeVariant) return;
    const updated = await window.mmg.scenarioLab.updateAssumptions({
      projectId: project.id,
      variantId: activeVariant.id,
      parameters: draftParams,
    });
    if (updated.ok) setProject(updated.project as Project);
  }

  async function addVariant(kind: 'optimistic' | 'conservative' | 'worst_case') {
    if (!project) return;
    setBusy(true);
    try {
      const label = kind === 'optimistic' ? 'Optimistic' : kind === 'conservative' ? 'Conservative' : 'Worst case';
      const baseline = project.variants.find((v) => v.id === project.baselineVariantId) ?? project.variants[0];
      const factor = kind === 'optimistic' ? 1.15 : kind === 'conservative' ? 0.9 : 0.75;
      const parameterOverrides = (baseline?.parameters ?? [])
        .filter((p) => typeof p.value === 'number' && /revenue|demand|growth|margin|impact|burn|budget|capacity|equity|nest/.test(p.parameterId))
        .slice(0, 3)
        .map((p) => ({
          parameterId: p.parameterId,
          value: Math.round(Number(p.value) * factor * 1000) / 1000,
        }));
      const added = await window.mmg.scenarioLab.addVariant({
        projectId: project.id,
        label,
        kind,
        parameterOverrides,
      });
      if (!added.ok) {
        flashStatus(String(added.message ?? 'Could not add variant'), 'error');
        return;
      }
      const next = added.project as Project;
      setProject(next);
      setVariantId(next.variants[next.variants.length - 1]?.id ?? '');
      await reloadList();
    } finally {
      setBusy(false);
    }
  }

  async function compare() {
    if (!project) return;
    setBusy(true);
    try {
      const got = await window.mmg.scenarioLab.compare(project.id);
      if (!got.ok) {
        flashStatus(String(got.message ?? 'Compare failed'), 'error');
        return;
      }
      setComparison(got.comparison as Record<string, unknown>);
      setProject(got.project as Project);
    } finally {
      setBusy(false);
    }
  }

  async function decisionReport() {
    if (!project) return;
    setBusy(true);
    try {
      const got = await window.mmg.scenarioLab.decisionReport(project.id);
      if (!got.ok) {
        flashStatus(String(got.message ?? 'Report failed'), 'error');
        return;
      }
      setReport(got.report as Record<string, unknown>);
      setProject(got.project as Project);
      flashStatus('Decision report prepared (not approved)', 'success');
    } finally {
      setBusy(false);
    }
  }

  function setParam(id: string, value: number) {
    setDraftParams((prev) => prev.map((p) => (p.parameterId === id ? { ...p, value } : p)));
  }

  function exportJson() {
    if (!project) return;
    const blob = new Blob([JSON.stringify({ project, comparison, report }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${project.id}-export.json`;
    a.click();
  }

  return (
    <div className="page-stack">
      <PageTitle hint="Executable parametric models. Edit parameters, then Run — not on every keystroke. Twin scheduling stays under Workforce Strategic Scenarios.">
        Scenario Lab
      </PageTitle>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.75rem', alignItems: 'start' }}>
        <section className="panel" style={{ padding: '0.75rem', minWidth: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
            <strong>Projects</strong>
            <button
              type="button"
              className="kf-icon-btn is-accent"
              title="New scenario project"
              aria-label="New scenario project"
              onClick={() => { setCreateOpen(true); setCreateDirty(false); }}
            >
              <Plus size={14} />
            </button>
          </div>
          {projects.length === 0 ? <p className="muted">No scenario projects.</p> : (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 4 }}>
              {projects.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    className={project?.id === row.id ? 'btn primary' : 'btn'}
                    style={{ width: '100%', textAlign: 'left' }}
                    onClick={() => void openProject(row.id)}
                  >
                    <FlaskConical size={14} /> {row.title}
                    <div className="muted" style={{ fontSize: '0.75rem' }}>{row.modelId} · {row.runs.length} runs</div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel" style={{ padding: '0.75rem' }}>
          {!project || !activeVariant ? (
            <p className="muted">Select or create a project.</p>
          ) : (
            <div style={{ display: 'grid', gap: '0.75rem' }}>
              <div>
                <h2 style={{ margin: 0 }}>{project.title}</h2>
                <p className="muted" style={{ margin: '0.25rem 0 0' }}>{project.objective}</p>
                <p className="muted" style={{ fontSize: '0.8rem' }}>
                  Model <code>{project.modelId}@{project.modelVersion}</code>
                </p>
              </div>

              <label style={{ display: 'grid', gap: 4 }}>
                Variant
                <select value={activeVariant.id} onChange={(e) => setVariantId(e.target.value)}>
                  {project.variants.map((v) => (
                    <option key={v.id} value={v.id}>{v.label} ({v.kind})</option>
                  ))}
                </select>
              </label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                <button type="button" className="btn-secondary" onClick={() => void addVariant('optimistic')} disabled={busy}>+ Optimistic</button>
                <button type="button" className="btn-secondary" onClick={() => void addVariant('conservative')} disabled={busy}>+ Conservative</button>
                <button type="button" className="btn-secondary" onClick={() => void addVariant('worst_case')} disabled={busy}>+ Worst case</button>
              </div>

              <div>
                <strong>Parameters</strong>
                <p className="muted" style={{ fontSize: '0.8rem', margin: '0.25rem 0 0.5rem' }}>
                  Changes are saved on Run / Save — not simulated on every keystroke.
                </p>
                <div style={{ display: 'grid', gap: 8 }}>
                  {draftParams.map((p) => {
                    const def = model?.parameters.find((d) => d.id === p.parameterId);
                    return (
                      <label key={p.parameterId} style={{ display: 'grid', gap: 2, fontSize: '0.85rem' }}>
                        {def?.label ?? p.parameterId} ({p.unit})
                        <input
                          type="number"
                          value={typeof p.value === 'number' ? p.value : Number(p.value)}
                          min={def?.minimum}
                          max={def?.maximum}
                          onChange={(e) => setParam(p.parameterId, Number(e.target.value))}
                        />
                      </label>
                    );
                  })}
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                <button type="button" className="btn-secondary" onClick={() => void saveParams()} disabled={busy}>Save</button>
                <button type="button" onClick={() => void run('run')} disabled={busy}><Play size={14} /> Run</button>
                <button type="button" className="btn-secondary" onClick={() => void run('sensitivity')} disabled={busy}><LineChart size={14} /> Sensitivity</button>
                <button type="button" className="btn-secondary" onClick={() => void run('monteCarlo')} disabled={busy}>Monte Carlo</button>
                <button type="button" className="btn-secondary" onClick={() => void compare()} disabled={busy}><GitCompare size={14} /> Compare</button>
                <button type="button" className="btn-secondary" onClick={() => void decisionReport()} disabled={busy}><FileText size={14} /> Decision report</button>
                <button type="button" className="btn-secondary" onClick={exportJson} disabled={busy}>Export JSON</button>
              </div>
              {activeVariant.differsFromBaseline.length > 0 ? (
                <p className="muted" style={{ fontSize: '0.8rem' }}>
                  Differs from baseline: {activeVariant.differsFromBaseline.join(', ')}
                </p>
              ) : null}
            </div>
          )}
        </section>

        <section className="panel" style={{ padding: '0.75rem' }}>
          <strong>Results</strong>
          {!latestRun ? (
            <p className="muted">No runs yet. Save parameters and click Run.</p>
          ) : (
            <div style={{ display: 'grid', gap: '0.75rem', marginTop: '0.5rem' }}>
              <p className="muted" style={{ margin: 0, fontSize: '0.8rem' }}>
                {latestRun.kind} · {new Date(latestRun.ranAt).toLocaleString()} · origin computational
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8 }}>
                {latestRun.metrics.map((m) => (
                  <div key={m.id} style={{ border: '1px solid var(--border, #2a3441)', borderRadius: 8, padding: 8 }}>
                    <div style={{ fontSize: '1.1rem', fontWeight: 600 }}>{m.value.toLocaleString()}</div>
                    <div className="muted" style={{ fontSize: '0.75rem' }}>{m.label} ({m.unit})</div>
                  </div>
                ))}
              </div>
              {latestRun.series?.length ? (
                <div>
                  <div className="muted" style={{ fontSize: '0.8rem', marginBottom: 4 }}>Series</div>
                  <table style={{ width: '100%', fontSize: '0.8rem', borderCollapse: 'collapse' }}>
                    <tbody>
                      {latestRun.series.slice(0, 24).map((row) => (
                        <tr key={row.label}>
                          <td style={{ padding: '2px 4px' }}>{row.label}</td>
                          <td style={{ padding: '2px 4px', textAlign: 'right' }}>{row.value.toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
              {latestRun.sensitivity?.length ? (
                <div>
                  <div className="muted" style={{ fontSize: '0.8rem' }}>Tornado (swing)</div>
                  <table style={{ width: '100%', fontSize: '0.8rem', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr><th align="left">Parameter</th><th align="right">Swing</th></tr>
                    </thead>
                    <tbody>
                      {latestRun.sensitivity.map((s) => (
                        <tr key={s.parameterId}>
                          <td>{s.label}</td>
                          <td align="right">{s.swing}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
              {latestRun.monteCarlo?.length ? (
                <div>
                  <div className="muted" style={{ fontSize: '0.8rem' }}>Monte Carlo</div>
                  <table style={{ width: '100%', fontSize: '0.8rem', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr><th align="left">Metric</th><th align="right">Mean</th><th align="right">p05</th><th align="right">p95</th></tr>
                    </thead>
                    <tbody>
                      {latestRun.monteCarlo.map((m) => (
                        <tr key={m.metricId}>
                          <td>{m.metricId}</td>
                          <td align="right">{m.mean}</td>
                          <td align="right">{m.p05}</td>
                          <td align="right">{m.p95}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
              {latestRun.diagnostics?.length ? (
                <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.8rem' }}>
                  {latestRun.diagnostics.map((d) => <li key={d}>{d}</li>)}
                </ul>
              ) : null}
            </div>
          )}

          {comparison ? (
            <div style={{ marginTop: '1rem' }}>
              <strong>Comparison</strong>
              <p className="muted" style={{ fontSize: '0.8rem' }}>
                Primary: {String(comparison.primaryMetricId)} · compositeScore: null
              </p>
              <pre style={{ fontSize: '0.75rem', overflow: 'auto', maxHeight: 200 }}>
                {JSON.stringify(comparison.rows, null, 2)}
              </pre>
            </div>
          ) : null}

          {report ? (
            <div style={{ marginTop: '1rem' }}>
              <strong>Decision report</strong>
              <pre style={{ fontSize: '0.75rem', overflow: 'auto', maxHeight: 220 }}>
                {JSON.stringify(report, null, 2)}
              </pre>
            </div>
          ) : null}
        </section>
      </div>

      {createOpen ? (
        <ModalBackdrop
          onClose={() => setCreateOpen(false)}
          allowBackdropDismiss={!createDirty}
          onBlockedDismiss={() => flashStatus('Finish or cancel the new project form first.', 'warning')}
        >
          <div className="modal-dialog" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 520 }}>
            <h2 style={{ marginTop: 0 }}>New scenario project</h2>
            <label style={{ display: 'grid', gap: 4, marginBottom: 8 }}>
              Title
              <input value={createTitle} onChange={(e) => { setCreateTitle(e.target.value); setCreateDirty(true); }} />
            </label>
            <label style={{ display: 'grid', gap: 4, marginBottom: 8 }}>
              Objective
              <textarea rows={3} value={createObjective} onChange={(e) => { setCreateObjective(e.target.value); setCreateDirty(true); }} />
            </label>
            <label style={{ display: 'grid', gap: 4, marginBottom: 12 }}>
              Model
              <select value={createModel} onChange={(e) => { setCreateModel(e.target.value); setCreateDirty(true); }}>
                {models.map((m) => (
                  <option key={m.id} value={m.id}>{m.title}</option>
                ))}
              </select>
            </label>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="btn-secondary" onClick={() => setCreateOpen(false)} disabled={busy}>Cancel</button>
              <button type="button" onClick={() => void createProject()} disabled={busy}>Create</button>
            </div>
          </div>
        </ModalBackdrop>
      ) : null}
    </div>
  );
}
