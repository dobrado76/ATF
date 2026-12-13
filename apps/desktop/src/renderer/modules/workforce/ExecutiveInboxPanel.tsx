import { useEffect, useState } from 'react';
import type { ExecutiveCard, HumanAttentionStore, InterruptionPolicy } from '@mmg/domain/workforce';
import { subscribeDataChanged } from '../../mmg/api';
import { flashStatus } from '../../state/statusBar';

type Sections = Record<ExecutiveCard['section'], ExecutiveCard[]>;

const EMPTY: Sections = {
  requires_decision: [],
  needs_attention: [],
  recommended_opportunities: [],
  completed_work: [],
  deferred_items: [],
  digest_history: [],
};

function CardList({
  title,
  testId,
  cards,
  selectedId,
  onSelect,
}: {
  title: string;
  testId: string;
  cards: ExecutiveCard[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="capability-probe" data-testid={testId}>
      <h3>{title}</h3>
      {cards.length === 0 ? (
        <p className="page-sub">None</p>
      ) : (
        <ul className="workforce-assignment-list">
          {cards.map((card) => (
            <li key={card.id} className="workforce-assignment-row">
              <button
                type="button"
                className="btn"
                data-testid={`exec-card-${card.id}`}
                onClick={() => onSelect(card.id)}
              >
                {card.title}
              </button>
              <small>
                {card.category.replaceAll('_', ' ')} · {card.delivery}
                {selectedId === card.id ? ' · selected' : ''}
              </small>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ExecutiveInboxPanel() {
  const [store, setStore] = useState<HumanAttentionStore | null>(null);
  const [sections, setSections] = useState<Sections>(EMPTY);
  const [selectedId, setSelectedId] = useState('');
  const [busy, setBusy] = useState(false);
  const [budget, setBudget] = useState(12);

  const load = async () => {
    const result = await window.mmg.workforce.humanAttentionOverview() as {
      ok: boolean;
      store?: HumanAttentionStore;
      sections?: Sections;
    };
    if (result.ok) {
      setStore(result.store ?? null);
      setSections(result.sections ?? EMPTY);
      if (result.store?.policy.attentionBudgetPerSession) {
        setBudget(result.store.policy.attentionBudgetPerSession);
      }
      const first = result.sections?.requires_decision[0]
        ?? result.sections?.needs_attention[0]
        ?? result.store?.cards[0];
      if (!selectedId && first) setSelectedId(first.id);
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

  const selected = store?.cards.find((card) => card.id === selectedId)
    ?? sections.requires_decision[0]
    ?? sections.needs_attention[0]
    ?? null;

  return (
    <section className="panel panel-titled" data-testid="executive-inbox">
      <div className="panel-titlebar">
        <h2>Executive inbox</h2>
        <span className="topbar-meta" data-testid="executive-inbox-meta">
          {sections.requires_decision.length} decision(s) · budget {store?.policy.attentionBudgetPerSession ?? 'off'}
        </span>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub">
          Prioritised consequential decisions — wraps the Attention Engine.
          Silence is never approval. Mandatory approvals cannot be demoted.
          Critical events break quiet periods and budgets.
        </p>

        <div className="attention-toolbar">
          <button type="button" className="btn btn-primary" disabled={busy} data-testid="executive-rebuild" onClick={() => void run(() => window.mmg.workforce.humanAttentionRebuild())}>
            Refresh inbox
          </button>
          <button type="button" className="btn" disabled={busy} data-testid="executive-group" onClick={() => void run(() => window.mmg.workforce.humanAttentionGroup({}))}>
            Group low-risk approvals
          </button>
          <label>
            Session budget
            <input
              type="number"
              min={1}
              max={50}
              value={budget}
              data-testid="executive-budget"
              onChange={(event) => setBudget(Number(event.target.value) || 12)}
            />
          </label>
          <button
            type="button"
            className="btn"
            disabled={busy}
            data-testid="executive-save-policy"
            onClick={() => void run(() => window.mmg.workforce.humanAttentionSetPolicy({
              attentionBudgetPerSession: budget,
              digestMode: 'session',
              groupLowRiskApprovals: true,
              suppressDuplicateAlerts: true,
            } satisfies Partial<InterruptionPolicy>))}
          >
            Save policy
          </button>
        </div>

        <div className="workforce-org-stack">
          <CardList title="Requires Decision" testId="exec-requires-decision" cards={sections.requires_decision} selectedId={selectedId} onSelect={setSelectedId} />
          <CardList title="Needs Attention" testId="exec-needs-attention" cards={sections.needs_attention} selectedId={selectedId} onSelect={setSelectedId} />
          <CardList title="Recommended Opportunities" testId="exec-opportunities" cards={sections.recommended_opportunities} selectedId={selectedId} onSelect={setSelectedId} />
          <CardList title="Completed Work" testId="exec-completed" cards={sections.completed_work} selectedId={selectedId} onSelect={setSelectedId} />
          <CardList title="Deferred Items" testId="exec-deferred" cards={sections.deferred_items} selectedId={selectedId} onSelect={setSelectedId} />
          <CardList title="Digest / history" testId="exec-digest" cards={sections.digest_history} selectedId={selectedId} onSelect={setSelectedId} />
        </div>

        {selected ? (
          <div className="capability-probe" data-testid="exec-detail">
            <h3>{selected.title}</h3>
            <p className="page-sub">{selected.compactSummary}</p>
            <details open>
              <summary>Executive summary</summary>
              <ul>
                <li>What changed: {selected.summary.whatChanged}</li>
                <li>What matters: {selected.summary.whatMatters}</li>
                <li>Recommend: {selected.summary.recommendation}</li>
                <li>Why: {selected.summary.whyItMatters}</li>
                {selected.summary.decisionRequired ? <li>Decision: {selected.summary.decisionRequired}</li> : null}
                <li>If deferred: {selected.summary.ifDeferred}</li>
              </ul>
            </details>
            <details data-testid="exec-evidence">
              <summary>Evidence ({selected.summary.evidenceRefs.length})</summary>
              <ul>
                {selected.summary.evidenceRefs.map((ref) => (
                  <li key={`${ref.kind}-${ref.ref}`}>[{ref.kind}] {ref.ref}{ref.note ? ` — ${ref.note}` : ''}</li>
                ))}
              </ul>
            </details>
            <div className="attention-toolbar">
              <button type="button" className="btn" disabled={busy} data-testid="exec-feedback-useful" onClick={() => void run(() => window.mmg.workforce.humanAttentionFeedback({ kind: 'useful', cardId: selected.id, sourceId: selected.sourceId }))}>
                Useful
              </button>
              <button type="button" className="btn" disabled={busy} data-testid="exec-feedback-dismiss" onClick={() => void run(() => window.mmg.workforce.humanAttentionFeedback({ kind: 'dismissed', cardId: selected.id, sourceId: selected.sourceId }))}>
                Dismissed
              </button>
              <button type="button" className="btn" disabled={busy} onClick={() => void run(() => window.mmg.workforce.humanAttentionFeedback({ kind: 'too_detailed', cardId: selected.id }))}>
                Too detailed
              </button>
            </div>
          </div>
        ) : null}

        {(store?.bundles.length ?? 0) > 0 ? (
          <div className="capability-probe" data-testid="exec-bundles">
            <h3>Approval bundles</h3>
            <ul>
              {store!.bundles.map((bundle) => (
                <li key={bundle.id}>
                  {bundle.title} · {bundle.status} · {bundle.memberIds.length} scopes
                  {bundle.status === 'open' ? (
                    <button
                      type="button"
                      className="btn"
                      disabled={busy}
                      onClick={() => void run(() => window.mmg.workforce.humanAttentionDecideBundle({
                        bundleId: bundle.id,
                        decidedScopeIds: bundle.memberIds,
                      }))}
                    >
                      Decide all explicitly
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}
