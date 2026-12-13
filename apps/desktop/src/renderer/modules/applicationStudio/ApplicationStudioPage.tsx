import { useEffect, useState } from 'react';
import { AppWindow, Package, Play, Plus, Square } from 'lucide-react';
import { ModalBackdrop } from '../../components/ModalBackdrop';
import { PageTitle } from '../../components/PageTitle';
import { flashStatus } from '../../state/statusBar';

type Template = { id: string; title: string; description: string; applicationClass: string };

type Project = {
  id: string;
  title: string;
  objective: string;
  templateId: string;
  applicationClass: string;
  sourceRelativePath: string;
  deploymentState: string;
  requirementsText: string;
  version: number;
  deliverableIds: string[];
  versionHistory: Array<{ id: string; label: string; summary: string; createdAt: string }>;
  runtime: {
    previewState: string;
    previewUrl?: string;
    lastError?: string;
    logTail?: string[];
  };
};

export function ApplicationStudioPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [project, setProject] = useState<Project | null>(null);
  const [files, setFiles] = useState<string[]>([]);
  const [honesty, setHonesty] = useState('');
  const [templates, setTemplates] = useState<Template[]>([]);
  const [busy, setBusy] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createDirty, setCreateDirty] = useState(false);
  const [createTitle, setCreateTitle] = useState('');
  const [createObjective, setCreateObjective] = useState('');
  const [createTemplate, setCreateTemplate] = useState('interactive-dashboard');
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');

  async function reloadList() {
    const listed = await window.mmg.applicationStudio.list({ limit: 40 });
    if (listed.ok) setProjects((listed.projects as Project[]) ?? []);
  }

  async function openProject(id: string) {
    const got = await window.mmg.applicationStudio.get(id);
    if (!got.ok) {
      flashStatus(String(got.message ?? 'Could not load project'), 'error');
      return;
    }
    setProject(got.project as Project);
    setFiles((got.files as string[]) ?? []);
  }

  useEffect(() => {
    void (async () => {
      const caps = await window.mmg.applicationStudio.capabilities();
      if (caps.ok) {
        setHonesty(String(caps.honesty ?? ''));
        setTemplates((caps.templates as Template[]) ?? []);
        if ((caps.templates as Template[])?.[0]?.id) {
          setCreateTemplate((caps.templates as Template[])[0]!.id);
        }
      }
      await reloadList();
    })();
  }, []);

  async function createProject() {
    setBusy(true);
    try {
      const created = await window.mmg.applicationStudio.create({
        title: createTitle.trim() || undefined,
        objective: createObjective.trim() || undefined,
        templateId: createTemplate,
        requirementsText: createObjective.trim() || undefined,
      });
      if (!created.ok) {
        flashStatus(String(created.message ?? 'Could not create project'), 'error');
        return;
      }
      const next = created.project as Project;
      setProject(next);
      setCreateOpen(false);
      setCreateDirty(false);
      setCreateTitle('');
      setCreateObjective('');
      await reloadList();
      await openProject(next.id);
      flashStatus('Application project created with source on disk', 'success');
    } finally {
      setBusy(false);
    }
  }

  async function startPreview() {
    if (!project) return;
    setBusy(true);
    try {
      const started = await window.mmg.applicationStudio.startPreview(project.id);
      if (!started.ok) {
        flashStatus(String(started.message ?? 'Preview failed'), 'error');
        return;
      }
      flashStatus(`Preview running at ${String(started.previewUrl ?? '')}`, 'success');
      await openProject(project.id);
      await reloadList();
    } finally {
      setBusy(false);
    }
  }

  async function stopPreview() {
    if (!project) return;
    setBusy(true);
    try {
      const stopped = await window.mmg.applicationStudio.stopPreview(project.id);
      if (!stopped.ok) {
        flashStatus(String(stopped.message ?? 'Stop failed'), 'error');
        return;
      }
      flashStatus('Preview stopped', 'success');
      await openProject(project.id);
      await reloadList();
    } finally {
      setBusy(false);
    }
  }

  async function prepareDeliverable() {
    if (!project) return;
    setBusy(true);
    try {
      const prepared = await window.mmg.applicationStudio.prepareDeliverable(project.id);
      if (!prepared.ok) {
        flashStatus(String(prepared.message ?? 'Package failed'), 'error');
        return;
      }
      flashStatus(`Deliverable prepared: ${String(prepared.deliverableId ?? '')}`, 'success');
      await openProject(project.id);
    } finally {
      setBusy(false);
    }
  }

  const previewWidth = viewport === 'mobile' ? 390 : viewport === 'tablet' ? 768 : '100%';

  return (
    <div className="page-stack">
      <PageTitle hint="Scaffold interactive applications and inspect live local previews.">
        Application Studio
      </PageTitle>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 280px) 1fr', gap: '1rem', alignItems: 'start' }}>
        <section className="panel" style={{ padding: '0.75rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
            <strong>Projects</strong>
            <button
              type="button"
              className="kf-icon-btn is-accent"
              title="New application project"
              aria-label="New application project"
              onClick={() => { setCreateOpen(true); setCreateDirty(false); }}
              disabled={busy}
            >
              <Plus size={15} />
            </button>
          </div>
          {projects.length === 0 ? (
            <p className="muted">No application projects yet.</p>
          ) : (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '0.35rem' }}>
              {projects.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    className={project?.id === row.id ? 'btn-secondary' : 'btn-ghost'}
                    style={{ width: '100%', textAlign: 'left' }}
                    onClick={() => void openProject(row.id)}
                  >
                    <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                      <AppWindow size={14} />
                      <span>{row.title}</span>
                    </div>
                    <div className="muted" style={{ fontSize: '0.75rem' }}>
                      {row.runtime.previewState} · {row.deploymentState}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel" style={{ padding: '0.75rem', minHeight: 420 }}>
          {!project ? (
            <p className="muted">Select or create a project to open a live interactive preview.</p>
          ) : (
            <div style={{ display: 'grid', gap: '0.75rem' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                <h2 style={{ margin: 0, flex: 1 }}>{project.title}</h2>
                <button type="button" onClick={() => void startPreview()} disabled={busy}>
                  <Play size={14} /> Start preview
                </button>
                <button type="button" className="btn-secondary" onClick={() => void stopPreview()} disabled={busy}>
                  <Square size={14} /> Stop
                </button>
                <button type="button" className="btn-secondary" onClick={() => void prepareDeliverable()} disabled={busy}>
                  <Package size={14} /> Package Deliverable
                </button>
              </div>
              <p className="muted" style={{ margin: 0 }}>{project.objective}</p>
              <p className="muted" style={{ margin: 0, fontSize: '0.8rem' }}>
                Source: <code>{project.sourceRelativePath}</code> · template {project.templateId} · v{project.version}
                {project.runtime.previewUrl ? <> · <a href={project.runtime.previewUrl} target="_blank" rel="noreferrer">{project.runtime.previewUrl}</a></> : null}
              </p>
              {project.runtime.lastError ? <p style={{ color: 'var(--danger, #f87171)', margin: 0 }}>{project.runtime.lastError}</p> : null}

              <div style={{ display: 'flex', gap: '0.35rem' }}>
                {(['desktop', 'tablet', 'mobile'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    className={viewport === mode ? undefined : 'btn-secondary'}
                    onClick={() => setViewport(mode)}
                  >
                    {mode}
                  </button>
                ))}
              </div>

              <div style={{ border: '1px solid var(--border, #2a3441)', borderRadius: 8, overflow: 'hidden', background: '#0b0f14', minHeight: 360 }}>
                {project.runtime.previewState === 'running' && project.runtime.previewUrl ? (
                  <iframe
                    title={`Preview ${project.title}`}
                    src={project.runtime.previewUrl}
                    style={{
                      width: previewWidth,
                      maxWidth: '100%',
                      height: 480,
                      border: 0,
                      display: 'block',
                      margin: '0 auto',
                      background: '#fff',
                    }}
                  />
                ) : (
                  <div style={{ padding: '2rem', color: '#8b9bb0' }}>
                    Preview stopped. Start preview to interact with the real application.
                  </div>
                )}
              </div>

              <details>
                <summary>Source files ({files.length})</summary>
                <ul style={{ fontSize: '0.85rem' }}>
                  {files.map((f) => <li key={f}><code>{f}</code></li>)}
                </ul>
              </details>
              <details>
                <summary>Revisions</summary>
                <ul style={{ fontSize: '0.85rem' }}>
                  {project.versionHistory.map((rev) => (
                    <li key={rev.id}>{rev.label}: {rev.summary}</li>
                  ))}
                </ul>
              </details>
              {project.runtime.logTail?.length ? (
                <details>
                  <summary>Runtime logs</summary>
                  <pre style={{ fontSize: '0.75rem', overflow: 'auto', maxHeight: 160 }}>
                    {project.runtime.logTail.join('\n')}
                  </pre>
                </details>
              ) : null}
            </div>
          )}
        </section>
      </div>

      {createOpen ? (
        <ModalBackdrop
          onClose={() => setCreateOpen(false)}
          allowBackdropDismiss={!createDirty}
          onBlockedDismiss={() => flashStatus('Finish or cancel the new project form first.', 'warning')}
        >
          <div className="modal-dialog" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 520 }}>
            <h2 style={{ marginTop: 0 }}>New application project</h2>
            <label style={{ display: 'grid', gap: 4, marginBottom: 8 }}>
              Title
              <input
                value={createTitle}
                onChange={(e) => { setCreateTitle(e.target.value); setCreateDirty(true); }}
                placeholder="e.g. Sales KPI dashboard"
              />
            </label>
            <label style={{ display: 'grid', gap: 4, marginBottom: 8 }}>
              Objective / requirements
              <textarea
                rows={3}
                value={createObjective}
                onChange={(e) => { setCreateObjective(e.target.value); setCreateDirty(true); }}
                placeholder="Describe filters, visualisations, export…"
              />
            </label>
            <label style={{ display: 'grid', gap: 4, marginBottom: 12 }}>
              Template
              <select
                value={createTemplate}
                onChange={(e) => { setCreateTemplate(e.target.value); setCreateDirty(true); }}
              >
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>{t.title}</option>
                ))}
              </select>
            </label>
            <p className="muted" style={{ fontSize: '0.85rem' }}>
              Creates real source files under <code>applications/</code>. Preview is loopback-only and is not public deployment.
            </p>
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
