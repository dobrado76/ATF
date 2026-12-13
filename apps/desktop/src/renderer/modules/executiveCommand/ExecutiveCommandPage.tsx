import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Clock3, RefreshCw, Sunrise } from 'lucide-react';
import { PageTitle } from '../../components/PageTitle';
import { flashStatus } from '../../state/statusBar';

type Item = {
  id: string;
  kind: string;
  title: string;
  summary: string;
  recommendation?: string;
  fingerprint: string;
  changeKind?: string;
  sources: Array<{ kind: string; id: string; route?: string }>;
  actions: Array<{ id: string; label: string; route: string }>;
};

type Section = { id: string; title: string; items: Item[] };

type Briefing = {
  id: string;
  headline: string;
  narrative: string;
  emptyActivity: boolean;
  items: Item[];
  generatedAt: string;
  sourceSummary: string[];
};

export function ExecutiveCommandPage() {
  const [honesty, setHonesty] = useState('');
  const [sections, setSections] = useState<Section[]>([]);
  const [metrics, setMetrics] = useState<Record<string, number>>({});
  const [cosnerBrief, setCosnerBrief] = useState('');
  const [briefing, setBriefing] = useState<Briefing | null>(null);
  const [history, setHistory] = useState<Array<{ id: string; headline: string; generatedAt: string; itemCount: number }>>([]);
  const [focusQuery, setFocusQuery] = useState('What should I focus on today?');
  const [focusAnswer, setFocusAnswer] = useState('');
  const [busy, setBusy] = useState(false);

  async function reloadHome() {
    const got = await window.mmg.executiveCommand.home();
    if (!got.ok) return;
    const home = got.home as { sections?: Section[]; metrics?: Record<string, number>; cosnerBrief?: string };
    setSections(home.sections ?? []);
    setMetrics(home.metrics ?? {});
    setCosnerBrief(String(home.cosnerBrief ?? ''));
  }

  async function reloadHistory() {
    const listed = await window.mmg.executiveCommand.listBriefings();
    if (listed.ok) setHistory((listed.briefings as typeof history) ?? []);
  }

  useEffect(() => {
    void (async () => {
      const caps = await window.mmg.executiveCommand.capabilities().catch(() => ({ ok: false as const, honesty: '' }));
      if (caps.ok) setHonesty(String(caps.honesty ?? ''));
      await reloadHome();
      await reloadHistory().catch(() => undefined);
    })();
  }, []);

  async function prepareBriefing() {
    setBusy(true);
    try {
      const got = await window.mmg.executiveCommand.prepareBriefing({});
      if (!got.ok) {
        flashStatus(String(got.message ?? 'Briefing failed'), 'error');
        return;
      }
      setBriefing((got.briefing as Briefing) ?? null);
      flashStatus(got.briefing && (got.briefing as Briefing).emptyActivity ? 'No meaningful activity in window' : 'Briefing prepared', 'success');
      await reloadHistory();
      await reloadHome();
    } finally {
      setBusy(false);
    }
  }

  async function ack(fingerprint: string, state: 'acknowledged' | 'deferred' | 'resolved') {
    const got = await window.mmg.executiveCommand.ack({ fingerprint, state });
    if (!got.ok) {
      flashStatus(String(got.message ?? 'Could not update item'), 'error');
      return;
    }
    flashStatus(state === 'deferred' ? 'Deferred' : state === 'resolved' ? 'Marked resolved' : 'Acknowledged', 'success');
    await reloadHome();
  }

  async function runFocus() {
    const got = await window.mmg.executiveCommand.searchFocus(focusQuery);
    if (!got.ok) {
      flashStatus(String(got.message ?? 'Search failed'), 'error');
      return;
    }
    setFocusAnswer(String(got.answer ?? ''));
  }

  function formatBrief(raw: string): string {
    return raw
      .replace(/^Human attention optimisation\s*\([^)]*\):\s*/i, '')
      .replace(/\s*Policy:\s*digest=[^.]*\.\s*/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  return (
    <div className="page-stack" style={{ gap: 16 }}>
      <PageTitle hint="Prioritised decisions, approvals, deliverables, and executive briefings.">
        <Sunrise size={22} style={{ marginRight: 8, verticalAlign: 'middle' }} />
        Executive Command
      </PageTitle>

      <div className="panel" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
        <span className="muted">Approvals {metrics.pendingApprovals ?? 0}</span>
        <span className="muted">Deliverables {metrics.awaitingDeliverables ?? 0}</span>
        <span className="muted">Needs you {metrics.attentionOpen ?? 0}</span>
        <span className="muted">Critical {metrics.attentionCritical ?? 0}</span>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
          <button type="button" className="btn" disabled={busy} onClick={() => void prepareBriefing()}>Prepare briefing</button>
          <button
            type="button"
            className="kf-icon-btn"
            title="Refresh Executive Command"
            aria-label="Refresh Executive Command"
            onClick={() => void reloadHome()}
          >
            <RefreshCw size={15} />
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.2fr) minmax(280px, 0.8fr)', gap: 16 }}>
        <div style={{ display: 'grid', gap: 12 }}>
          {sections.map((section) => (
            <section key={section.id} className="panel" style={{ padding: 12 }}>
              <h3 style={{ marginTop: 0 }}>{section.title}</h3>
              {!section.items.length ? <p className="muted">Nothing in this section.</p> : null}
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
                {section.items.map((item) => (
                  <li key={item.id} style={{ borderTop: '1px solid rgba(148,163,184,0.2)', paddingTop: 8 }}>
                    <strong>{item.title}</strong>
                    <div className="muted">{item.kind}{item.changeKind ? ` · ${item.changeKind}` : ''}</div>
                    <p style={{ margin: '4px 0' }}>{item.summary}</p>
                    {item.recommendation ? <p className="muted" style={{ margin: 0 }}>{item.recommendation}</p> : null}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8, alignItems: 'center' }}>
                      {item.actions.map((action) => (
                        <Link key={action.id} to={action.route} className="btn btn-secondary">{action.label}</Link>
                      ))}
                      <button
                        type="button"
                        className="kf-icon-btn is-ok"
                        title="Acknowledge"
                        aria-label="Acknowledge"
                        onClick={() => void ack(item.fingerprint, 'acknowledged')}
                      >
                        <Check size={14} />
                      </button>
                      <button
                        type="button"
                        className="kf-icon-btn is-warn"
                        title="Defer"
                        aria-label="Defer"
                        onClick={() => void ack(item.fingerprint, 'deferred')}
                      >
                        <Clock3 size={14} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
          <section className="panel" style={{ padding: 12 }}>
            <h3 style={{ marginTop: 0 }}>Ask Cosner</h3>
            <input value={focusQuery} onChange={(e) => setFocusQuery(e.target.value)} style={{ width: '100%' }} />
            <button type="button" className="btn" style={{ marginTop: 8 }} onClick={() => void runFocus()}>Search focus</button>
            {focusAnswer ? <p className="muted" style={{ whiteSpace: 'pre-wrap', marginTop: 10 }}>{formatBrief(focusAnswer)}</p> : null}
            {cosnerBrief ? <p className="muted" style={{ whiteSpace: 'pre-wrap', marginTop: 10 }}>{formatBrief(cosnerBrief)}</p> : null}
          </section>

          <section className="panel" style={{ padding: 12 }}>
            <h3 style={{ marginTop: 0 }}>Latest briefing</h3>
            {briefing ? (
              <>
                <strong>{briefing.headline}</strong>
                <div className="muted">{briefing.generatedAt}</div>
                <pre style={{ whiteSpace: 'pre-wrap' }}>{briefing.narrative}</pre>
                <div className="muted">{(briefing.sourceSummary ?? []).join(' · ')}</div>
              </>
            ) : (
              <p className="muted">Prepare a briefing to capture this window.</p>
            )}
          </section>

          <section className="panel" style={{ padding: 12 }}>
            <h3 style={{ marginTop: 0 }}>History</h3>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
              {history.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    className="btn"
                    style={{ width: '100%', textAlign: 'left' }}
                    onClick={async () => {
                      const got = await window.mmg.executiveCommand.getBriefing(row.id);
                      if (got.ok) setBriefing((got.briefing as Briefing) ?? null);
                    }}
                  >
                    {row.headline || row.id}
                    <div className="muted">{row.generatedAt?.slice(0, 19)} · {row.itemCount} items</div>
                  </button>
                </li>
              ))}
              {!history.length ? <li className="muted">No briefings yet.</li> : null}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
