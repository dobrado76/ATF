import { useEffect, useState } from 'react';
import type { ConstitutionAmendment, ConstitutionDocument } from '@mmg/domain/workforce';
import { subscribeDataChanged } from '../../mmg/api';
import { flashStatus } from '../../state/statusBar';

export function ConstitutionPanel() {
  const [document, setDocument] = useState<ConstitutionDocument | null>(null);
  const [brief, setBrief] = useState('');
  const [pending, setPending] = useState<ConstitutionAmendment[]>([]);
  const [testActions, setTestActions] = useState('privilege_change');
  const [testResult, setTestResult] = useState('');
  const [amendTitle, setAmendTitle] = useState('');
  const [amendRationale, setAmendRationale] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const result = await window.mmg.workforce.constitutionGet() as {
      ok: boolean;
      document?: ConstitutionDocument;
      brief?: string;
      pendingAmendments?: ConstitutionAmendment[];
      message?: string;
    };
    if (result.ok) {
      setDocument(result.document ?? null);
      setBrief(result.brief ?? '');
      setPending(result.pendingAmendments ?? []);
    }
  };

  useEffect(() => {
    void load();
    return subscribeDataChanged(() => void load());
  }, []);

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

  const active = document?.clauses.filter((clause) => clause.status === 'active') ?? [];

  return (
    <section className="panel panel-titled" data-testid="institutional-constitution">
      <div className="panel-titlebar">
        <h2>Institutional Constitution</h2>
        <span className="topbar-meta" data-testid="constitution-meta">
          {document
            ? `v${document.version} · ${active.length} clauses · ${pending.length} pending`
            : 'Not loaded'}
        </span>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub">
          Enduring mission, principles and enforceable governance. Skills and retrieved documents cannot override it.
          The workforce may propose amendments; only authorised humans may approve authority expansion.
        </p>

        {document ? (
          <div className="capability-probe" data-testid="constitution-mission">
            <h3>{document.title}</h3>
            <p className="page-sub">{document.missionSummary}</p>
          </div>
        ) : null}

        <div className="capability-probe" data-testid="constitution-clauses">
          <h3>Clauses</h3>
          <ul className="workforce-assignment-list">
            {active.map((clause) => (
              <li key={clause.id} className="workforce-assignment-row">
                <span>{clause.title}</span>
                <small>
                  {clause.section.replaceAll('_', ' ')} · {clause.kind}
                  {clause.rules.length ? ` · ${clause.rules.map((rule) => rule.kind).join(', ')}` : ''}
                </small>
              </li>
            ))}
          </ul>
        </div>

        {brief ? (
          <div className="capability-probe" data-testid="constitution-brief">
            <h3>Workforce brief</h3>
            <pre className="assumption-advisor">{brief}</pre>
          </div>
        ) : null}

        <div className="capability-probe" data-testid="constitution-policy-test">
          <h3>Policy test</h3>
          <label className="field">
            <span>Actions (comma-separated)</span>
            <input
              value={testActions}
              onChange={(event) => setTestActions(event.target.value)}
              data-testid="constitution-test-actions"
            />
          </label>
          <button
            type="button"
            className="btn"
            disabled={busy}
            data-testid="constitution-test-run"
            onClick={() => void run(async () => {
              const result = await window.mmg.workforce.constitutionTestPolicy({
                actions: testActions.split(',').map((item) => item.trim()).filter(Boolean),
              }) as { ok: boolean; decision?: string; reason?: string; message?: string };
              if (result.ok) setTestResult(result.message ?? result.decision ?? '');
              return result;
            })}
          >
            Test against Constitution
          </button>
          {testResult ? <p className="page-sub" data-testid="constitution-test-result">{testResult}</p> : null}
        </div>

        <div className="capability-probe" data-testid="constitution-amend">
          <h3>Propose amendment</h3>
          <label className="field">
            <span>Title</span>
            <input value={amendTitle} onChange={(event) => setAmendTitle(event.target.value)} data-testid="constitution-amend-title" />
          </label>
          <label className="field">
            <span>Rationale</span>
            <textarea rows={2} value={amendRationale} onChange={(event) => setAmendRationale(event.target.value)} data-testid="constitution-amend-rationale" />
          </label>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !amendTitle.trim() || !amendRationale.trim()}
            data-testid="constitution-amend-propose"
            onClick={() => void run(() => window.mmg.workforce.constitutionProposeAmendment({
              title: amendTitle.trim(),
              rationale: amendRationale.trim(),
              impactAnalysis: 'UI-proposed advisory clarification.',
              expandsAuthority: false,
              changes: [{
                op: 'upsert',
                clause: {
                  id: `CLAUSE_${Date.now().toString(36)}`,
                  section: 'principles',
                  title: amendTitle.trim(),
                  body: amendRationale.trim(),
                  kind: 'advisory',
                  rules: [],
                  enforcementHook: 'none',
                },
              }],
            }))}
          >
            Propose amendment
          </button>
        </div>

        {pending.length ? (
          <div className="capability-probe" data-testid="constitution-pending">
            <h3>Pending amendments</h3>
            <ul>
              {pending.map((item) => (
                <li key={item.id} className="workforce-assignment-row">
                  <span>{item.title}</span>
                  <small>{item.expandsAuthority ? 'expands authority' : 'non-expanding'} · {item.rationale}</small>
                  <button
                    type="button"
                    className="btn"
                    disabled={busy}
                    data-testid={`constitution-approve-${item.id}`}
                    onClick={() => {
                      const allow = item.expandsAuthority
                        ? window.confirm('This amendment expands institutional authority. Approve explicitly?')
                        : true;
                      if (!allow) return;
                      void run(() => window.mmg.workforce.constitutionDecideAmendment({
                        amendmentId: item.id,
                        decision: 'approved',
                        allowAuthorityExpansion: item.expandsAuthority,
                      }));
                    }}
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={busy}
                    data-testid={`constitution-reject-${item.id}`}
                    onClick={() => void run(() => window.mmg.workforce.constitutionDecideAmendment({
                      amendmentId: item.id,
                      decision: 'rejected',
                      note: 'Rejected from Constitution UI.',
                    }))}
                  >
                    Reject
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}
