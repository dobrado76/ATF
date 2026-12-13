import { useEffect, useState } from 'react';
import { Clapperboard, Plus, RefreshCw } from 'lucide-react';
import { CapabilityIllustration } from '../../components/CapabilityIllustration';
import { flashStatus } from '../../state/statusBar';

type MediaProjectRow = {
  id: string;
  title: string;
  stage: string;
  templateId?: string;
  brief: { objective: string; mediaType: string; audience: string };
  components: Array<{ slot: string; title: string; status: string }>;
  workSpecId?: string;
  updatedAt: string;
};

type TemplateRow = { id: string; title: string; description: string };
type ReadinessRow = { capabilityId: string; ready: boolean; reason: string; adapterId?: string };

export function CreativeStudioPage() {
  const [projects, setProjects] = useState<MediaProjectRow[]>([]);
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [readiness, setReadiness] = useState<ReadinessRow[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [objective, setObjective] = useState('');
  const [templateId, setTemplateId] = useState('promotional-video');
  const [imagePrompt, setImagePrompt] = useState('');
  const [meetingTitle, setMeetingTitle] = useState('');
  const [jobs, setJobs] = useState<Array<{ id: string; status: string; operation: string; prompt?: string; modelId?: string }>>([]);
  const [meetings, setMeetings] = useState<Array<{ id: string; title: string; status: string }>>([]);
  const [busy, setBusy] = useState(false);

  const selected = projects.find((item) => item.id === selectedId) ?? null;

  async function reload() {
    const [list, tmpl, caps, jobList, meetingList] = await Promise.all([
      window.mmg.workforce.creativeList(),
      window.mmg.workforce.creativeTemplates(),
      window.mmg.workforce.creativeCapabilities(),
      window.mmg.workforce.mediaListJobs({ limit: 20 }),
      window.mmg.workforce.mediaListMeetings({ limit: 20 }),
    ]);
    if (list.ok && Array.isArray(list.projects)) setProjects(list.projects as MediaProjectRow[]);
    if (tmpl.ok && Array.isArray(tmpl.templates)) setTemplates(tmpl.templates as TemplateRow[]);
    if (caps.ok && Array.isArray(caps.readiness)) setReadiness(caps.readiness as ReadinessRow[]);
    if (jobList.ok && Array.isArray(jobList.jobs)) setJobs(jobList.jobs as typeof jobs);
    if (meetingList.ok && Array.isArray(meetingList.meetings)) setMeetings(meetingList.meetings as typeof meetings);
  }

  useEffect(() => {
    void reload();
  }, []);

  async function createProject() {
    if (!title.trim() || !objective.trim()) {
      flashStatus('Title and objective are required.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const result = await window.mmg.workforce.creativeCreate({
        title: title.trim(),
        templateId,
        submitWork: true,
        brief: {
          objective: objective.trim(),
          audience: 'general',
          mediaType: templates.find((item) => item.id === templateId)?.title ?? 'media',
          deliverables: ['Primary deliverable'],
        },
      });
      if (!result.ok) {
        flashStatus(String(result.message ?? 'Could not create Media Project.'), 'error');
        return;
      }
      const project = result.project as MediaProjectRow;
      flashStatus(result.workSpecId ? `Media Project created; Work Spec ${String(result.workSpecId)}.` : 'Media Project created.', 'success');
      setTitle('');
      setObjective('');
      await reload();
      setSelectedId(project.id);
    } finally {
      setBusy(false);
    }
  }

  async function generateImage() {
    if (!imagePrompt.trim()) {
      flashStatus('Image prompt is required.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const result = await window.mmg.workforce.mediaSubmitImage({
        prompt: imagePrompt.trim(),
        size: '1024x1024',
        intendedUse: 'studio illustration',
      });
      if (!result.ok) {
        flashStatus(String(result.message ?? 'Image generation failed.'), 'error');
        return;
      }
      flashStatus(String(result.message ?? 'Image generated.'), 'success');
      setImagePrompt('');
      await reload();
    } finally {
      setBusy(false);
    }
  }

  async function prepareMeeting() {
    setBusy(true);
    try {
      const result = await window.mmg.workforce.mediaPrepareMeeting({
        title: meetingTitle.trim() || 'Meeting notes',
      });
      if (!result.ok) {
        flashStatus(String(result.message ?? 'Could not prepare meeting notes.'), 'error');
        return;
      }
      flashStatus(String(result.message ?? 'Meeting record ready.'), 'success');
      setMeetingTitle('');
      await reload();
    } finally {
      setBusy(false);
    }
  }

  async function advance(stage: string) {
    if (!selected) return;
    setBusy(true);
    try {
      const result = await window.mmg.workforce.creativeAdvance({ projectId: selected.id, stage });
      if (!result.ok) {
        flashStatus(String(result.message ?? 'Could not advance stage.'), 'error');
        return;
      }
      await reload();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page-stack" data-testid="creative-studio">
      <header className="page-header">
        <div>
          <p className="eyebrow">Design, Media &amp; Presentation</p>
          <h1><Clapperboard size={22} aria-hidden /> Creative Studio</h1>
          <p className="muted">
            Media Projects are revisable production records — brief, components, provenance and exports —
            not a pile of disconnected generation prompts. Public distribution still needs HITL approval.
          </p>
        </div>
        <button
          type="button"
          className="kf-icon-btn"
          title="Refresh Creative Studio"
          aria-label="Refresh Creative Studio"
          onClick={() => void reload()}
          disabled={busy}
        >
          <RefreshCw size={15} />
        </button>
      </header>

      {projects.length === 0 ? (
        <CapabilityIllustration surface="media_project" />
      ) : null}

      <section className="panel-card">
        <h2>New Media Project</h2>
        <div className="form-grid">
          <label>
            Title
            <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Functional Agency explainer" />
          </label>
          <label>
            Template
            <select value={templateId} onChange={(event) => setTemplateId(event.target.value)}>
              {templates.map((item) => (
                <option key={item.id} value={item.id}>{item.title}</option>
              ))}
            </select>
          </label>
          <label className="span-2">
            Objective
            <textarea value={objective} onChange={(event) => setObjective(event.target.value)} rows={3} placeholder="What should this deliverable achieve?" />
          </label>
        </div>
        <button type="button" className="btn primary" disabled={busy} onClick={() => void createProject()}>
          <Plus size={16} /> Create project
        </button>
      </section>

      <div className="split-pane">
        <section className="panel-card">
          <h2>Projects</h2>
          <ul className="plain-list">
            {projects.map((project) => (
              <li key={project.id}>
                <button
                  type="button"
                  className={project.id === selectedId ? 'list-row active' : 'list-row'}
                  onClick={() => setSelectedId(project.id)}
                >
                  <strong>{project.title}</strong>
                  <span className="muted">{project.stage} · {project.brief.mediaType}</span>
                </button>
              </li>
            ))}
            {projects.length === 0 ? <li className="muted">No Media Projects yet.</li> : null}
          </ul>
        </section>

        <section className="panel-card">
          <h2>Detail</h2>
          {!selected ? <p className="muted">Select a project.</p> : (
            <>
              <p><strong>{selected.title}</strong></p>
              <p className="muted">{selected.brief.objective}</p>
              <p>Stage: <code>{selected.stage}</code>{selected.workSpecId ? <> · Work Spec <code>{selected.workSpecId}</code></> : null}</p>
              <h3>Components</h3>
              <ul className="plain-list">
                {selected.components.map((component) => (
                  <li key={component.slot}>{component.title} — <code>{component.status}</code></li>
                ))}
              </ul>
              <div className="btn-row">
                <button type="button" className="btn ghost" disabled={busy} onClick={() => void advance('pre_production')}>Pre-production</button>
                <button type="button" className="btn ghost" disabled={busy} onClick={() => void advance('production')}>Production</button>
                <button type="button" className="btn ghost" disabled={busy} onClick={() => void advance('quality_review')}>Quality review</button>
                <button type="button" className="btn ghost" disabled={busy} onClick={() => void advance('human_approval')}>Human approval</button>
              </div>
            </>
          )}
        </section>
      </div>

      <section className="panel-card">
        <h2>Universal image generation</h2>
        <p className="muted">
          Any authorised employee can call <code>submitMediaImage</code>. Phase 1 uses the OpenAI Images API from Settings credentials.
          ComfyUI will plug into the same Media Job contract later. Assets are stored in the library — not published.
        </p>
        <label className="span-2">
          Prompt
          <textarea value={imagePrompt} onChange={(event) => setImagePrompt(event.target.value)} rows={3} placeholder="Landscape illustration for a philosophical blog article…" />
        </label>
        <button type="button" className="btn primary" disabled={busy} onClick={() => void generateImage()}>Generate image (OpenAI)</button>
        <h3>Recent media jobs</h3>
        <ul className="plain-list">
          {jobs.map((job) => (
            <li key={job.id}><code>{job.id}</code> — {job.status} · {job.operation}{job.modelId ? ` · ${job.modelId}` : ''}{job.prompt ? ` — ${job.prompt.slice(0, 80)}` : ''}</li>
          ))}
          {jobs.length === 0 ? <li className="muted">No media jobs yet.</li> : null}
        </ul>
      </section>

      <section className="panel-card">
        <h2>Meeting notes (Chief of Staff)</h2>
        <p className="muted">
          Creates a meeting record for Cosner-style note-taking. Recording never starts without an explicit user action.
          Import a library-relative file later; STT adapters plug into the same pipeline when ready.
        </p>
        <label>
          Title
          <input value={meetingTitle} onChange={(event) => setMeetingTitle(event.target.value)} placeholder="Weekly production review" />
        </label>
        <button type="button" className="btn ghost" disabled={busy} onClick={() => void prepareMeeting()}>Prepare meeting notes</button>
        <ul className="plain-list">
          {meetings.map((meeting) => (
            <li key={meeting.id}><code>{meeting.id}</code> — {meeting.title} · {meeting.status}</li>
          ))}
        </ul>
      </section>

      <section className="panel-card">
        <h2>Media tool readiness</h2>
        <p className="muted">Capabilities are reported only after a real probe. Missing tools stay unavailable.</p>
        <ul className="plain-list readiness-list">
          {readiness.map((item) => (
            <li key={item.capabilityId}>
              <code>{item.capabilityId}</code>
              {' — '}
              {item.ready ? <span className="ok">ready{item.adapterId ? ` (${item.adapterId})` : ''}</span> : <span className="warn">unavailable</span>}
              <span className="muted"> · {item.reason}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
