import { useEffect, useState } from 'react';
import { BookOpen, ScrollText } from 'lucide-react';
import { PageTitle } from '../../components/PageTitle';
import { flashStatus } from '../../state/statusBar';

type Project = { id: string; title: string; universe?: string; soeRef?: string; canonDocumentRefs: string[] };
type Manuscript = { id: string; projectId: string; title: string; stage: string; kind: string; body: string };
type Finding = {
  id: string;
  manuscriptId: string;
  title: string;
  detail: string;
  passage: string;
  severity: string;
  status: string;
  evidence: string[];
};
type Scaffold = { id: string; domain: string; title: string; summary: string; phaseReady: false };
type Revision = { id: string; findingId: string; title: string; proposedChange: string; applied: false; status: string };

export function AdvancedOperationsPage() {
  const [honesty, setHonesty] = useState('');
  const [tab, setTab] = useState<'literary' | 'roadmap'>('literary');
  const [projects, setProjects] = useState<Project[]>([]);
  const [manuscripts, setManuscripts] = useState<Manuscript[]>([]);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [revisions, setRevisions] = useState<Revision[]>([]);
  const [scaffolds, setScaffolds] = useState<Scaffold[]>([]);
  const [selectedMs, setSelectedMs] = useState('');
  const [busy, setBusy] = useState(false);

  async function reload() {
    const listed = await window.mmg.advancedOperations.list();
    if (!listed.ok) return;
    setProjects((listed.projects as Project[]) ?? []);
    setManuscripts((listed.manuscripts as Manuscript[]) ?? []);
    setFindings((listed.findings as Finding[]) ?? []);
    setRevisions((listed.revisions as Revision[]) ?? []);
    setScaffolds((listed.scaffolds as Scaffold[]) ?? []);
    if (listed.honesty) setHonesty(String(listed.honesty));
  }

  useEffect(() => {
    void (async () => {
      const caps = await window.mmg.advancedOperations.capabilities();
      if (caps.ok) setHonesty(String(caps.honesty ?? ''));
      await reload();
    })();
  }, []);

  async function runScan(manuscriptId: string) {
    setBusy(true);
    setSelectedMs(manuscriptId);
    try {
      const got = await window.mmg.advancedOperations.prepareScan(manuscriptId);
      if (!got.ok) {
        flashStatus(String(got.message ?? 'Scan failed'), 'error');
        return;
      }
      flashStatus(String(got.honesty ?? `+${got.created ?? 0} findings`), 'warning');
      await reload();
    } finally {
      setBusy(false);
    }
  }

  async function proposeRevision(findingId: string) {
    setBusy(true);
    try {
      const got = await window.mmg.advancedOperations.prepareRevision({ findingId });
      if (!got.ok) {
        flashStatus(String(got.message ?? 'Revision failed'), 'error');
        return;
      }
      flashStatus('Revision proposed (not applied)', 'success');
      await reload();
    } finally {
      setBusy(false);
    }
  }

  const selected = manuscripts.find((m) => m.id === selectedMs);

  return (
    <div className="page-stack" style={{ gap: 16 }}>
      <PageTitle hint="Literary Production cites SOE/lore as canon. Other I42 domains are scaffolds — sequential phases, not twelve unfinished apps.">
        <BookOpen size={22} style={{ marginRight: 8, verticalAlign: 'middle' }} />
        Advanced Operations
      </PageTitle>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className={tab === 'literary' ? 'btn' : 'btn btn-secondary'} onClick={() => setTab('literary')}>
          <ScrollText size={14} /> Literary Production
        </button>
        <button type="button" className={tab === 'roadmap' ? 'btn' : 'btn btn-secondary'} onClick={() => setTab('roadmap')}>
          Later phases
        </button>
      </div>

      {tab === 'literary' ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(280px, 1fr)', gap: 12 }}>
          <section className="panel" style={{ padding: 12 }}>
            <h3 style={{ marginTop: 0 }}>Projects & manuscripts</h3>
            {projects.map((p) => (
              <div key={p.id} style={{ marginBottom: 12 }}>
                <strong>{p.title}</strong>
                <div className="muted">{p.universe ?? '—'} · {p.soeRef ?? 'no SOE ref'}</div>
                <div className="muted" style={{ fontSize: 12 }}>canon: {(p.canonDocumentRefs ?? []).join(', ') || '—'}</div>
                <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0, display: 'grid', gap: 6 }}>
                  {manuscripts.filter((m) => m.projectId === p.id).map((m) => (
                    <li key={m.id}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ width: '100%', textAlign: 'left' }}
                        onClick={() => setSelectedMs(m.id)}
                      >
                        {m.title}
                        <div className="muted">{m.kind} · {m.stage}</div>
                      </button>
                      <button type="button" className="btn" disabled={busy} style={{ marginTop: 4 }} onClick={() => void runScan(m.id)}>
                        Run continuity scan
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {selected ? (
              <div style={{ marginTop: 12 }}>
                <h4>Selected manuscript</h4>
                <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12, maxHeight: 200, overflow: 'auto' }}>{selected.body}</pre>
              </div>
            ) : null}
          </section>

          <section className="panel" style={{ padding: 12 }}>
            <h3 style={{ marginTop: 0 }}>Continuity findings</h3>
            {!findings.length ? <p className="muted">Run a scan to ground findings in manuscript passages.</p> : null}
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 }}>
              {findings.map((f) => (
                <li key={f.id}>
                  <strong>{f.title}</strong>
                  <div className="muted">{f.severity} · {f.status}</div>
                  <p style={{ margin: '4px 0' }}>{f.detail}</p>
                  <blockquote className="muted" style={{ margin: '4px 0', fontSize: 12 }}>{f.passage}</blockquote>
                  <div className="muted" style={{ fontSize: 12 }}>{(f.evidence ?? []).join(' · ')}</div>
                  <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void proposeRevision(f.id)}>
                    Prepare revision proposal
                  </button>
                </li>
              ))}
            </ul>
            {revisions.length ? (
              <>
                <h4>Revision proposals</h4>
                <ul style={{ paddingLeft: 18 }}>
                  {revisions.map((r) => (
                    <li key={r.id}>
                      <strong>{r.title}</strong>
                      <div className="muted">{r.status} · applied={String(r.applied)}</div>
                      <p style={{ margin: '4px 0' }}>{r.proposedChange}</p>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </section>
        </div>
      ) : null}

      {tab === 'roadmap' ? (
        <section className="panel" style={{ padding: 12 }}>
          <p className="muted">I42 phases 2–12 share this store. Implement sequentially after Literary verifies.</p>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {scaffolds.map((s) => (
              <li key={s.id}>
                <strong>{s.title}</strong>
                <div className="muted">{s.domain} · phaseReady=false</div>
                <p style={{ margin: '4px 0' }}>{s.summary}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
