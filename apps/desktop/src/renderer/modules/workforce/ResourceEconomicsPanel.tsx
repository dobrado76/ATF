import { useEffect, useState } from 'react';
import type { AllocationPlan, AllocationStrategy, ResourceDemand, ResourceEconomicsStore } from '@mmg/domain/workforce';
import { subscribeDataChanged } from '../../mmg/api';
import { flashStatus } from '../../state/statusBar';

const STRATEGIES: AllocationStrategy[] = [
  'balanced',
  'minimise_cost',
  'minimise_time',
  'maximise_quality',
  'deadline_first',
  'local_first',
];

export function ResourceEconomicsPanel() {
  const [store, setStore] = useState<ResourceEconomicsStore | null>(null);
  const [availability, setAvailability] = useState<Array<{ poolId: string; title: string; available?: number; unit: string }>>([]);
  const [summary, setSummary] = useState('');
  const [strategy, setStrategy] = useState<AllocationStrategy>('balanced');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const result = await window.mmg.workforce.resourceOverview() as {
      ok: boolean;
      store?: ResourceEconomicsStore;
      availability?: Array<{ poolId: string; title: string; available?: number; unit: string }>;
      brief?: string;
    };
    if (result.ok) {
      setStore(result.store ?? null);
      setAvailability(result.availability ?? []);
      if (result.store?.policy.strategy) setStrategy(result.store.policy.strategy);
      if (result.brief) setSummary(result.brief);
    }
  };

  useEffect(() => {
    void load();
    return subscribeDataChanged(() => void load());
  }, []);

  const run = async (task: () => Promise<Record<string, unknown>>) => {
    setBusy(true);
    try {
      const result = await task() as { ok: boolean; message?: string; summary?: string; plan?: AllocationPlan };
      flashStatus(result.message ?? (result.ok ? 'Done.' : 'That did not work.'), result.ok ? 'success' : 'warning');
      if (result.summary) setSummary(result.summary);
      await load();
      return result;
    } finally {
      setBusy(false);
    }
  };

  const latestPlan = store?.plans[0];
  const demands: ResourceDemand[] = store?.demands ?? [];

  return (
    <section className="panel panel-titled" data-testid="resource-economics">
      <div className="panel-titlebar">
        <h2>Resource economics</h2>
        <span className="topbar-meta" data-testid="resource-meta">
          {store ? `${demands.length} demand(s) · ${store.reservations.filter((r) => r.state === 'reserved').length} reserved` : 'No store yet'}
        </span>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub">
          Lightweight allocation of inference budgets, sessions, approvals, local GPU and related capacity.
          Not an ERP. Unknown estimates stay unknown. Priority cannot bypass security or approval gates.
          Plans reserve capacity; Work Engine still executes.
        </p>

        <div className="attention-toolbar">
          <label>
            Strategy
            <select
              value={strategy}
              data-testid="resource-strategy"
              onChange={(event) => setStrategy(event.target.value as AllocationStrategy)}
            >
              {STRATEGIES.map((item) => <option key={item} value={item}>{item.replaceAll('_', ' ')}</option>)}
            </select>
          </label>
          <button
            type="button"
            className="btn"
            disabled={busy}
            data-testid="resource-set-strategy"
            onClick={() => void run(() => window.mmg.workforce.resourceSetStrategy({ strategy }))}
          >
            Save strategy
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            data-testid="resource-sync"
            onClick={() => void run(() => window.mmg.workforce.resourceSyncDemands())}
          >
            Sync Work Spec demand
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            data-testid="resource-plan"
            onClick={() => void run(() => window.mmg.workforce.resourcePlan({ strategy }))}
          >
            Plan allocation
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            data-testid="resource-apply"
            onClick={() => void run(() => window.mmg.workforce.resourceApplyPlan())}
          >
            Apply reservations
          </button>
        </div>

        <div className="capability-probe" data-testid="resource-availability">
          <h3>Resource availability</h3>
          <ul>
            {availability.map((item) => (
              <li key={item.poolId} className="workforce-assignment-row">
                <span>{item.title}</span>
                <small>
                  available {item.available ?? 'unknown'} {item.unit}
                </small>
              </li>
            ))}
          </ul>
        </div>

        <div className="capability-probe" data-testid="resource-demands">
          <h3>Upcoming demand</h3>
          {demands.length === 0 ? (
            <p className="page-sub">No demands. Sync open Work Specs or wait for work.</p>
          ) : (
            <ul>
              {demands.map((item) => (
                <li key={item.id} className="workforce-assignment-row">
                  <span>{item.title}</span>
                  <small>
                    {item.priority} · {item.requirements.map((r) => r.kind).join(', ')}
                    {item.requiresApproval ? ' · approval required' : ''}
                  </small>
                  <button
                    type="button"
                    className="btn"
                    disabled={busy}
                    data-testid={`resource-release-${item.id}`}
                    onClick={() => void run(() => window.mmg.workforce.resourceRelease({
                      demandId: item.id,
                      reason: 'cancelled',
                    }))}
                  >
                    Release
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="capability-probe" data-testid="resource-plan-view">
          <h3>Latest plan &amp; trade-offs</h3>
          {latestPlan ? (
            <>
              <p className="page-sub">
                {latestPlan.strategy} · {latestPlan.decisions.filter((d) => d.status === 'scheduled').length} scheduled
              </p>
              <ul data-testid="resource-decisions">
                {latestPlan.decisions.map((d) => (
                  <li key={d.demandId} className="workforce-assignment-row">
                    <span>{d.demandId}: {d.status}</span>
                    <small>{d.reason}</small>
                    {d.opportunityCost ? <p className="page-sub">{d.opportunityCost}</p> : null}
                  </li>
                ))}
              </ul>
              <h4>Bottlenecks</h4>
              <ul data-testid="resource-bottlenecks">
                {(latestPlan.bottlenecks.length ? latestPlan.bottlenecks : ['None']).map((line) => <li key={line}>{line}</li>)}
              </ul>
            </>
          ) : (
            <p className="page-sub">No plan yet.</p>
          )}
        </div>

        <div className="capability-probe" data-testid="resource-diagnostics">
          <h3>Diagnostics &amp; utilisation</h3>
          <ul>
            {(store?.diagnostics ?? []).slice(0, 8).map((item) => (
              <li key={item.id} className="workforce-assignment-row">
                <span>{item.title}</span>
                <small>{item.severity} · {item.actionable}</small>
              </li>
            ))}
          </ul>
          {summary ? <pre className="assumption-advisor" data-testid="resource-brief">{summary}</pre> : null}
        </div>
      </div>
    </section>
  );
}
