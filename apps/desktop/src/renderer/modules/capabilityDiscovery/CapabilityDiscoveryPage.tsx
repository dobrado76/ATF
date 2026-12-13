import { useEffect, useState } from 'react';
import { Compass, Search } from 'lucide-react';
import { PageTitle } from '../../components/PageTitle';
import { flashStatus } from '../../state/statusBar';

type CapRow = {
  id: string;
  name: string;
  domain: string;
  implementationStatus: string;
  configurationStatus: string;
  executableOperations: number;
};
type Discovery = {
  id: string;
  name: string;
  score: number;
  attention: string;
  executableNow: boolean;
  why: string[];
  nextStep: string;
  blockers: string[];
};
type Coverage = CapRow & { readiness: Record<string, boolean>; blockers: string[] };

export function CapabilityDiscoveryPage() {
  const [honesty, setHonesty] = useState('');
  const [tab, setTab] = useState<'discover' | 'catalogue' | 'coverage'>('discover');
  const [objective, setObjective] = useState('We have just completed a new research paper. What should we do with it?');
  const [answer, setAnswer] = useState('');
  const [discoveries, setDiscoveries] = useState<Discovery[]>([]);
  const [catalogue, setCatalogue] = useState<CapRow[]>([]);
  const [coverage, setCoverage] = useState<Coverage[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void (async () => {
      const caps = await window.mmg.capabilityDiscovery.capabilities();
      if (caps.ok) setHonesty(String(caps.honesty ?? ''));
      const listed = await window.mmg.capabilityDiscovery.list();
      if (listed.ok) {
        setCatalogue((listed.capabilities as CapRow[]) ?? []);
        setCoverage((listed.coverage as Coverage[]) ?? []);
      }
    })();
  }, []);

  async function runDiscover() {
    setBusy(true);
    try {
      const got = await window.mmg.capabilityDiscovery.search(objective);
      if (!got.ok) {
        flashStatus(String(got.message ?? 'Discovery failed'), 'error');
        return;
      }
      setAnswer(String(got.answer ?? ''));
      setDiscoveries((got.discoveries as Discovery[]) ?? []);
      flashStatus('Discovery complete — check attention tiers', 'success');
    } finally {
      setBusy(false);
    }
  }

  async function compose() {
    setBusy(true);
    try {
      const got = await window.mmg.capabilityDiscovery.prepareComposition(objective);
      if (!got.ok) {
        flashStatus(String(got.message ?? 'Compose failed'), 'error');
        return;
      }
      flashStatus(String(got.honesty ?? 'Composition prepared'), 'warning');
      setAnswer([
        String(got.title ?? ''),
        ...(Array.isArray(got.steps) ? (got.steps as Array<{ role: string }>).map((s) => `• ${s.role}`) : []),
        String(got.honesty ?? ''),
      ].join('\n'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page-stack" style={{ gap: 16 }}>
      <PageTitle hint="Match any business objective to the right tools, employees, and workflow.">
        <Compass size={22} style={{ marginRight: 8, verticalAlign: 'middle' }} />
        Capability Discovery
      </PageTitle>

      <nav className="kf-subnav" aria-label="Capability Discovery sections" style={{ width: 'fit-content' }}>
        <button type="button" className={`folio-mode-tab${tab === 'discover' ? ' is-active' : ''}`} onClick={() => setTab('discover')}>Discover</button>
        <button type="button" className={`folio-mode-tab${tab === 'catalogue' ? ' is-active' : ''}`} onClick={() => setTab('catalogue')}>Catalogue</button>
        <button type="button" className={`folio-mode-tab${tab === 'coverage' ? ' is-active' : ''}`} onClick={() => setTab('coverage')}>Coverage map</button>
      </nav>

      {tab === 'discover' ? (
        <section className="panel" style={{ padding: 12, display: 'grid', gap: 12 }}>
          <label className="muted">
            Objective or event (do not name modules — discovery should find them)
            <textarea
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              rows={3}
              style={{ width: '100%', marginTop: 6, display: 'block' }}
            />
          </label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn" disabled={busy} onClick={() => void runDiscover()}>
              <Search size={14} /> Discover capabilities
            </button>
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void compose()}>
              Prepare composition
            </button>
          </div>
          {answer ? <pre style={{ whiteSpace: 'pre-wrap', fontSize: 13, margin: 0 }}>{answer}</pre> : null}
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {discoveries.map((d) => (
              <li key={d.id} style={{ borderBottom: '1px solid rgba(148,163,184,0.15)', paddingBottom: 8 }}>
                <strong>{d.name}</strong>
                <div className="muted">
                  {d.attention} · score {d.score} · {d.executableNow ? 'executable now' : 'not executable'}
                </div>
                <div className="muted" style={{ fontSize: 12 }}>{(d.why ?? []).join(' · ')}</div>
                <p style={{ margin: '4px 0' }}>{d.nextStep}</p>
                {(d.blockers ?? []).length ? <div className="muted">Blockers: {d.blockers.join('; ')}</div> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {tab === 'catalogue' ? (
        <section className="panel" style={{ padding: 12 }}>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {catalogue.map((c) => (
              <li key={c.id}>
                <strong>{c.name}</strong>
                <div className="muted">{c.id} · {c.domain} · {c.implementationStatus} · {c.configurationStatus} · ops {c.executableOperations}</div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {tab === 'coverage' ? (
        <section className="panel" style={{ padding: 12 }}>
          <p className="muted">Specification count ≠ functionality. Planned rows stay non-executable.</p>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {coverage.map((c) => (
              <li key={c.id}>
                <strong>{c.name}</strong>
                <div className="muted">
                  {c.implementationStatus}
                  {c.readiness?.accessible ? ' · accessible' : ' · not accessible'}
                  {c.readiness?.tested ? ' · tested' : ''}
                </div>
                {(c.blockers ?? []).length ? <div className="muted" style={{ fontSize: 12 }}>{c.blockers.join('; ')}</div> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
