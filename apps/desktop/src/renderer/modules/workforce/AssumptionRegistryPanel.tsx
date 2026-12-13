import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { AssumptionRecord } from '@mmg/domain/workforce';
import { subscribeDataChanged } from '../../mmg/api';
import { flashStatus } from '../../state/statusBar';

const words = (value: string) => value.replaceAll('_', ' ');

function statusTone(status: string): string {
  if (status === 'supported' || status === 'resolved') return 'is-good';
  if (status === 'contradicted') return 'is-bad';
  if (status === 'under_investigation' || status === 'unverified' || status === 'plausible') return 'is-warn';
  return '';
}

export function AssumptionRegistryPanel({ focusWorkSpecId }: { focusWorkSpecId?: string }) {
  const [rows, setRows] = useState<AssumptionRecord[]>([]);
  const [counts, setCounts] = useState({ critical: 0, unverified: 0, contradicted: 0, open: 0 });
  const [selected, setSelected] = useState('');
  const [filter, setFilter] = useState<'critical' | 'unverified' | 'contradicted' | 'all'>('critical');
  const [draft, setDraft] = useState('');
  const [extractText, setExtractText] = useState('');
  const [impact, setImpact] = useState<string[]>([]);
  const [advisor, setAdvisor] = useState('');
  const [busy, setBusy] = useState(false);
  const [evidenceRef, setEvidenceRef] = useState('');
  const [evidencePolarity, setEvidencePolarity] = useState<'supporting' | 'contradicting'>('supporting');
  const [decisionId, setDecisionId] = useState('');

  const load = async () => {
    const result = await window.mmg.workforce.assumptionsList({
      includeClosed: filter === 'all',
      ...(focusWorkSpecId ? { subjectKind: 'work_spec', subjectId: focusWorkSpecId } : {}),
    }) as { ok: boolean; message?: string; assumptions?: AssumptionRecord[]; counts?: typeof counts };
    if (result.ok) {
      setRows(result.assumptions ?? []);
      if (result.counts) setCounts(result.counts);
    }
  };

  useEffect(() => {
    void load();
    return subscribeDataChanged(() => void load());
  }, [filter, focusWorkSpecId]);

  const visible = rows.filter((item) => {
    if (filter === 'all') return true;
    if (filter === 'contradicted') return item.status === 'contradicted';
    if (filter === 'unverified') return item.status === 'unverified' || item.status === 'plausible';
    return (item.impactIfIncorrect === 'high' || item.impactIfIncorrect === 'critical') && !['supported', 'resolved', 'superseded'].includes(item.status);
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

  useEffect(() => {
    if (!current) {
      setImpact([]);
      return;
    }
    void window.mmg.workforce.assumptionsImpact(current.id).then((result) => {
      const row = result as { ok: boolean; impact?: { explanation: string[]; recommendedActions: string[] } };
      if (row.ok && row.impact) setImpact([...row.impact.explanation, ...row.impact.recommendedActions]);
    });
  }, [current?.id]);

  return (
    <section className="panel panel-titled" data-testid="assumption-registry">
      <div className="panel-titlebar">
        <h2>Assumptions &amp; uncertainty</h2>
        <span className="topbar-meta" data-testid="assumption-counts">
          {counts.critical} critical · {counts.unverified} unverified · {counts.contradicted} contradicted
        </span>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub">
          Plausible claims are not established facts. Confidence here is qualitative with provenance — never a calibrated probability.
          Contradictions flag dependent work for review; they do not rewrite approved decisions.
        </p>

        <div className="attention-toolbar">
          {(['critical', 'unverified', 'contradicted', 'all'] as const).map((value) => (
            <button
              key={value}
              type="button"
              className={`btn${filter === value ? ' btn-primary' : ''}`}
              data-testid={`assumption-filter-${value}`}
              onClick={() => setFilter(value)}
            >
              {words(value)}
            </button>
          ))}
          <button
            type="button"
            className="btn"
            disabled={busy}
            data-testid="assumption-advisor-brief"
            onClick={() => void run(async () => {
              const result = await window.mmg.workforce.assumptionsAdvisorBrief({
                ...(focusWorkSpecId ? { subjectKind: 'work_spec', subjectId: focusWorkSpecId } : {}),
                decisionHasOptions: true,
              }) as { ok: boolean; message?: string; context?: string };
              if (result.ok) setAdvisor(result.context ?? result.message ?? '');
              return result;
            })}
          >
            Advisor brief
          </button>
        </div>

        {advisor ? <pre className="assumption-advisor" data-testid="assumption-advisor-context">{advisor}</pre> : null}

        <div className="capability-probe" data-testid="assumption-decision-journal">
          <h3>Decision Journal</h3>
          <p className="page-sub">
            Uncertainties on decision records are promoted into this registry. Contradictions flag dependent decisions for review — they never rewrite an approved decision.
          </p>
          <div className="attention-actions">
            <input
              style={{ flex: 1 }}
              value={decisionId}
              onChange={(event) => setDecisionId(event.target.value)}
              placeholder="Decision id (dec-…)"
              data-testid="assumption-decision-id"
            />
            <button
              type="button"
              className="btn"
              disabled={busy || !decisionId.trim()}
              data-testid="assumption-extract-decision"
              onClick={() => void run(() => window.mmg.workforce.assumptionsExtract({ decisionId: decisionId.trim(), persist: true }))}
            >
              Extract from decision
            </button>
          </div>
        </div>

        <div className="capability-probe">
          <h3>Record or extract</h3>
          <div className="attention-actions">
            <input
              style={{ flex: 1 }}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="State an assumption explicitly…"
              data-testid="assumption-draft"
            />
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || draft.trim().length < 16}
              data-testid="assumption-create"
              onClick={() => void run(() => window.mmg.workforce.assumptionsCreate({
                statement: draft.trim(),
                origin: 'manual',
                domain: 'other',
                impactIfIncorrect: 'high',
                ...(focusWorkSpecId ? { subjects: [{ kind: 'work_spec', id: focusWorkSpecId }], dependents: [{ kind: 'work_spec', id: focusWorkSpecId }] } : {}),
              })).then((result) => {
                if ((result as { ok?: boolean }).ok) setDraft('');
                return result;
              })}
            >
              Record
            </button>
          </div>
          <textarea
            rows={2}
            value={extractText}
            onChange={(event) => setExtractText(event.target.value)}
            placeholder="Or paste planning / research / decision text to extract material assumptions…"
            data-testid="assumption-extract-text"
          />
          <button
            type="button"
            className="btn"
            disabled={busy || extractText.trim().length < 24}
            data-testid="assumption-extract"
            onClick={() => void run(() => window.mmg.workforce.assumptionsExtract({ text: extractText, persist: true })).then((result) => {
              if ((result as { ok?: boolean }).ok) setExtractText('');
              return result;
            })}
          >
            Extract &amp; save material assumptions
          </button>
        </div>

        {visible.length === 0 ? (
          <p className="dash-empty" data-testid="assumption-empty">No assumptions in this filter. Uncertainty preserved by remaining silent rather than inventing claims.</p>
        ) : (
          <div className="attention-layout">
            <ul className="attention-list" data-testid="assumption-list">
              {visible.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`attention-row${item.id === current?.id ? ' is-active' : ''}`}
                    data-testid="assumption-item"
                    data-id={item.id}
                    data-status={item.status}
                    onClick={() => setSelected(item.id)}
                  >
                    <span className={`work-chip ${statusTone(item.status)}`}>{words(item.status)}</span>
                    <span className="attention-row-body">
                      <strong>{item.statement}</strong>
                      <span className="topbar-meta">{item.impactIfIncorrect} impact · {item.origin} · {item.confidence.level} via {item.confidence.provenance}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {current ? (
              <article className="attention-detail" data-testid="assumption-detail" data-id={current.id}>
                <header>
                  <h3>{current.statement}</h3>
                  <p className="topbar-meta">
                    {words(current.status)} · {current.domain} · validation: {current.validationMethod}
                  </p>
                  <p className="page-sub">
                    Confidence {current.confidence.level} ({current.confidence.provenance})
                    {current.confidence.note ? ` — ${current.confidence.note}` : ''} — not a probability.
                  </p>
                </header>
                <div className="attention-columns">
                  <section>
                    <h4>Dependents</h4>
                    <ul data-testid="assumption-dependents">
                      {(current.dependents.length ? current.dependents : current.subjects).map((ref) => (
                        <li key={`${ref.kind}:${ref.id}`}>
                          {ref.kind === 'work_spec' ? <Link to={`/workforce?work=${encodeURIComponent(ref.id)}`}>{ref.kind}:{ref.id}</Link> : `${ref.kind}:${ref.id}`}
                          {ref.title ? ` — ${ref.title}` : ''}
                        </li>
                      ))}
                    </ul>
                  </section>
                  <section>
                    <h4>Evidence</h4>
                    <ul data-testid="assumption-evidence">
                      {current.evidence.length ? current.evidence.map((item) => (
                        <li key={`${item.polarity}:${item.ref}`}><code>{item.polarity}</code> {item.kind} {item.ref}{item.note ? ` — ${item.note}` : ''}</li>
                      )) : <li>None yet</li>}
                    </ul>
                  </section>
                  <section>
                    <h4>Impact &amp; actions</h4>
                    <ul data-testid="assumption-impact">{impact.map((line) => <li key={line}>{line}</li>)}</ul>
                  </section>
                </div>
                <div className="attention-actions">
                  <input
                    value={evidenceRef}
                    onChange={(event) => setEvidenceRef(event.target.value)}
                    placeholder="Evidence ref (path, finding id, quote…)"
                    data-testid="assumption-evidence-ref"
                  />
                  <select value={evidencePolarity} onChange={(event) => setEvidencePolarity(event.target.value as 'supporting' | 'contradicting')} data-testid="assumption-evidence-polarity">
                    <option value="supporting">Supporting</option>
                    <option value="contradicting">Contradicting</option>
                  </select>
                  <button
                    type="button"
                    className="btn"
                    disabled={busy || !evidenceRef.trim()}
                    data-testid="assumption-attach-evidence"
                    onClick={() => void run(() => window.mmg.workforce.assumptionsEvidence({
                      assumptionId: current.id,
                      evidence: { kind: 'manual', ref: evidenceRef.trim(), polarity: evidencePolarity, at: new Date().toISOString() },
                    })).then((result) => {
                      if ((result as { ok?: boolean }).ok) setEvidenceRef('');
                      return result;
                    })}
                  >
                    Attach evidence
                  </button>
                  <button type="button" className="btn" disabled={busy} data-testid="assumption-investigate" onClick={() => void run(() => window.mmg.workforce.assumptionsSetStatus({ assumptionId: current.id, status: 'under_investigation' }))}>
                    Under investigation
                  </button>
                  <button type="button" className="btn" disabled={busy} data-testid="assumption-resolve" onClick={() => void run(() => window.mmg.workforce.assumptionsSetStatus({ assumptionId: current.id, status: 'resolved', note: 'Resolved after review.' }))}>
                    Resolve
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
      </div>
    </section>
  );
}
