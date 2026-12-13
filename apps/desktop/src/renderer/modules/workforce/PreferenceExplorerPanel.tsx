import { useEffect, useState } from 'react';
import type { LatentNeed, PreferenceRecord } from '@mmg/domain/workforce';
import { subscribeDataChanged } from '../../mmg/api';
import { flashStatus } from '../../state/statusBar';

const words = (value: string) => value.replaceAll('_', ' ');

export function PreferenceExplorerPanel() {
  const [preferences, setPreferences] = useState<PreferenceRecord[]>([]);
  const [latentNeeds, setLatentNeeds] = useState<LatentNeed[]>([]);
  const [counts, setCounts] = useState({ confirmed: 0, inferred: 0, negatives: 0, latent: 0 });
  const [selected, setSelected] = useState('');
  const [filter, setFilter] = useState<'confirmed' | 'inferred' | 'negatives' | 'all'>('confirmed');
  const [draft, setDraft] = useState('');
  const [overrideText, setOverrideText] = useState('');
  const [brief, setBrief] = useState('');
  const [fitNote, setFitNote] = useState('');
  const [proposal, setProposal] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const result = await window.mmg.workforce.preferencesList({
      includeClosed: filter === 'all',
    }) as {
      ok: boolean;
      preferences?: PreferenceRecord[];
      latentNeeds?: LatentNeed[];
      counts?: typeof counts;
      message?: string;
    };
    if (result.ok) {
      setPreferences(result.preferences ?? []);
      setLatentNeeds(result.latentNeeds ?? []);
      if (result.counts) setCounts(result.counts);
    }
  };

  useEffect(() => {
    void load();
    return subscribeDataChanged(() => void load());
  }, [filter]);

  const visible = preferences.filter((item) => {
    if (filter === 'all') return true;
    if (filter === 'inferred') return item.classification === 'inferred';
    if (filter === 'negatives') return item.category === 'negative';
    return item.status === 'confirmed' || item.classification === 'explicit';
  });
  const current = visible.find((item) => item.id === selected) ?? visible[0];

  const run = async (task: () => Promise<Record<string, unknown>>) => {
    setBusy(true);
    try {
      const result = await task() as { ok: boolean; message?: string };
      flashStatus(result.message ?? (result.ok ? 'Done.' : 'That did not work.'), result.ok ? 'success' : 'warning');
      await load();
      return result;
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel panel-titled" data-testid="preference-explorer">
      <div className="panel-titlebar">
        <h2>Intent &amp; preferences</h2>
        <span className="topbar-meta" data-testid="preference-counts">
          {counts.confirmed} confirmed · {counts.inferred} inferred · {counts.negatives} negative · {counts.latent} latent needs
        </span>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub">
          Explicit instructions outrank inferences. Inferred items are hypotheses until you confirm them.
          Corrections are authoritative within scope; rejected preferences are not quietly reintroduced.
        </p>

        <div className="attention-toolbar">
          {(['confirmed', 'inferred', 'negatives', 'all'] as const).map((value) => (
            <button
              key={value}
              type="button"
              className={`btn${filter === value ? ' btn-primary' : ''}`}
              data-testid={`preference-filter-${value}`}
              onClick={() => setFilter(value)}
            >
              {words(value)}
            </button>
          ))}
          <button type="button" className="btn" disabled={busy} data-testid="preference-derive" onClick={() => void run(() => window.mmg.workforce.preferencesDerive())}>
            Derive from evidence
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            data-testid="preference-advisor-brief"
            onClick={() => void run(async () => {
              const result = await window.mmg.workforce.preferencesBrief({
                audience: 'advisor',
                ...(proposal.trim() ? { proposal: proposal.trim() } : {}),
              }) as { ok: boolean; message?: string; context?: string; fit?: { note?: string } };
              if (result.ok) {
                setBrief(result.context ?? result.message ?? '');
                setFitNote(result.fit?.note ?? '');
              }
              return result;
            })}
          >
            Advisor brief
          </button>
        </div>

        {brief ? <pre className="assumption-advisor" data-testid="preference-brief">{brief}</pre> : null}
        {fitNote ? <p className="page-sub" data-testid="preference-fit">{fitNote}</p> : null}

        <div className="capability-probe">
          <h3>Record explicit preference</h3>
          <div className="attention-actions">
            <input
              style={{ flex: 1 }}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="State a durable preference explicitly…"
              data-testid="preference-draft"
            />
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || draft.trim().length < 16}
              data-testid="preference-create"
              onClick={() => void run(() => window.mmg.workforce.preferencesUpsert({
                statement: draft.trim(),
                classification: 'explicit',
                sourceKind: 'explicit_instruction',
                category: 'other',
                strength: 'strong',
                shareWithEmployees: false,
              })).then((result) => {
                if ((result as { ok?: boolean }).ok) setDraft('');
                return result;
              })}
            >
              Record
            </button>
          </div>
          <input
            value={proposal}
            onChange={(event) => setProposal(event.target.value)}
            placeholder="Optional: paste a proposal to explain preference fit…"
            data-testid="preference-proposal"
          />
        </div>

        {visible.length === 0 ? (
          <p className="dash-empty" data-testid="preference-empty">No preferences in this filter. Silence is better than inventing taste.</p>
        ) : (
          <div className="attention-layout">
            <ul className="attention-list" data-testid="preference-list">
              {visible.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`attention-row${item.id === current?.id ? ' is-active' : ''}`}
                    data-testid="preference-item"
                    data-id={item.id}
                    data-classification={item.classification}
                    onClick={() => setSelected(item.id)}
                  >
                    <span className={`work-chip ${item.classification === 'explicit' ? 'is-good' : 'is-warn'}`}>{item.classification}</span>
                    <span className="attention-row-body">
                      <strong>{item.statement}</strong>
                      <span className="topbar-meta">{words(item.status)} · {words(item.category)} · {item.strength} · {item.scope.kind}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {current ? (
              <article className="attention-detail" data-testid="preference-detail" data-id={current.id}>
                <header>
                  <h3>{current.statement}</h3>
                  <p className="topbar-meta">
                    {current.classification} · {words(current.status)} · source {words(current.sourceKind)}
                    {current.confidence ? ` · confidence ${current.confidence.level} via ${current.confidence.provenance} (not a probability)` : ''}
                  </p>
                </header>
                <section>
                  <h4>Evidence</h4>
                  <ul data-testid="preference-evidence">
                    {current.evidence.length ? current.evidence.map((item) => (
                      <li key={`${item.kind}:${item.ref}`}>{item.kind} {item.ref}{item.note ? ` — ${item.note}` : ''}</li>
                    )) : <li>None yet</li>}
                  </ul>
                </section>
                <div className="attention-actions">
                  {current.classification === 'inferred' || current.status === 'proposed' ? (
                    <button type="button" className="btn primary" disabled={busy} data-testid="preference-confirm" onClick={() => void run(() => window.mmg.workforce.preferencesConfirm({ preferenceId: current.id }))}>
                      Confirm
                    </button>
                  ) : null}
                  <button type="button" className="btn" disabled={busy} data-testid="preference-disable" onClick={() => void run(() => window.mmg.workforce.preferencesSetStatus({ preferenceId: current.id, status: 'disabled', note: 'Disabled by owner.' }))}>
                    Disable
                  </button>
                  <button type="button" className="btn" disabled={busy} data-testid="preference-reject" onClick={() => void run(() => window.mmg.workforce.preferencesSetStatus({ preferenceId: current.id, status: 'rejected', note: 'Rejected by owner.' }))}>
                    Reject
                  </button>
                  <button type="button" className="btn" disabled={busy} data-testid="preference-share" onClick={() => void run(() => window.mmg.workforce.preferencesConfirm({ preferenceId: current.id, shareWithEmployees: !current.shareWithEmployees, note: current.shareWithEmployees ? 'Stop sharing with employees.' : 'Share with authorised employees.' }))}>
                    {current.shareWithEmployees ? 'Stop sharing' : 'Share with employees'}
                  </button>
                </div>
                <div className="attention-actions">
                  <input
                    style={{ flex: 1 }}
                    value={overrideText}
                    onChange={(event) => setOverrideText(event.target.value)}
                    placeholder="Correct / override statement…"
                    data-testid="preference-override-text"
                  />
                  <button
                    type="button"
                    className="btn"
                    disabled={busy || overrideText.trim().length < 16}
                    data-testid="preference-override"
                    onClick={() => void run(() => window.mmg.workforce.preferencesOverride({
                      preferenceId: current.id,
                      statement: overrideText.trim(),
                      note: 'Principal correction.',
                    })).then((result) => {
                      if ((result as { ok?: boolean }).ok) setOverrideText('');
                      return result;
                    })}
                  >
                    Override
                  </button>
                </div>
                <details className="attention-history">
                  <summary>History ({current.history.length})</summary>
                  <ol>
                    {current.history.map((entry, index) => (
                      <li key={`${entry.at}-${index}`}>{entry.at.slice(0, 16).replace('T', ' ')} · {entry.actor} · {words(entry.event)}{entry.note ? ` — ${entry.note}` : ''}</li>
                    ))}
                  </ol>
                </details>
              </article>
            ) : null}
          </div>
        )}

        <div className="capability-probe" data-testid="preference-latent-needs">
          <h3>Proposed latent needs</h3>
          <p className="page-sub">Hypotheses about unstated needs — not confirmed preferences. Require evidence; reject with a reason.</p>
          {latentNeeds.length === 0 ? (
            <p className="page-sub">None proposed.</p>
          ) : (
            <ul data-testid="preference-need-list">
              {latentNeeds.map((need) => (
                <li key={need.id} data-testid="preference-need" data-kind={need.kind} data-status={need.status}>
                  <strong>[{need.kind}]</strong> {need.statement}
                  <span className="topbar-meta"> · {need.status} · {need.evidence.length} evidence</span>
                  {need.status === 'proposed' ? (
                    <span className="button-row">
                      <button type="button" className="btn" disabled={busy} onClick={() => void run(() => window.mmg.workforce.preferencesResolveNeed({ needId: need.id, status: 'accepted' }))}>Accept</button>
                      <button type="button" className="btn" disabled={busy} onClick={() => void run(() => window.mmg.workforce.preferencesResolveNeed({ needId: need.id, status: 'rejected', rejectionReason: 'Not wanted.' }))}>Reject</button>
                      <button type="button" className="btn" disabled={busy} onClick={() => void run(() => window.mmg.workforce.preferencesResolveNeed({ needId: need.id, status: 'deferred' }))}>Defer</button>
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
