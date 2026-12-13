import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type {
  AcquisitionProposal,
  CapabilityGraph,
  CapabilityResolution,
  CapResolutionStatus,
  PlanningQueryResult,
} from '@mmg/domain/workforce';
import { subscribeDataChanged } from '../../mmg/api';
import { flashStatus } from '../../state/statusBar';

const words = (value: string) => value.replaceAll('_', ' ');

function statusTone(status: CapResolutionStatus | string): string {
  if (status === 'available_verified') return 'is-good';
  if (status === 'available_unverified' || status === 'partially_compatible') return 'is-warn';
  if (status === 'missing' || status === 'permission_denied' || status === 'unsupported' || status === 'temporarily_unavailable') return 'is-bad';
  return '';
}

function providerLink(kind: string, id: string): string | null {
  if (kind === 'employee' || kind === 'position') return '/workforce';
  if (kind === 'skill') return '/skills';
  if (kind === 'seed') return '/wiki';
  if (kind === 'work_spec') return `/workforce?work=${encodeURIComponent(id)}`;
  if (kind === 'check') return '/workforce';
  return null;
}

export function CapabilityExplorerPanel({ focusWorkSpecId }: { focusWorkSpecId?: string }) {
  const [graph, setGraph] = useState<CapabilityGraph | null>(null);
  const [selected, setSelected] = useState('');
  const [acquisition, setAcquisition] = useState<AcquisitionProposal[]>([]);
  const [plan, setPlan] = useState<PlanningQueryResult | null>(null);
  const [probe, setProbe] = useState(focusWorkSpecId ? '' : 'Implement and test a small UI fix in an isolated worktree');
  const [workSpecId, setWorkSpecId] = useState(focusWorkSpecId ?? '');
  const [showGraph, setShowGraph] = useState(false);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('');

  const loadInventory = async () => {
    const result = await window.mmg.workforce.capabilityGraphInventory() as { ok: boolean; message?: string; graph?: CapabilityGraph };
    if (result.ok && result.graph) setGraph(result.graph);
    else flashStatus(result.message ?? 'Could not load the capability inventory.', 'warning');
  };

  useEffect(() => {
    void loadInventory();
    return subscribeDataChanged(() => void loadInventory());
  }, []);

  useEffect(() => {
    if (focusWorkSpecId) setWorkSpecId(focusWorkSpecId);
  }, [focusWorkSpecId]);

  const items = (graph?.inventory ?? []).filter((item) => {
    const q = filter.trim().toLowerCase();
    if (!q) return true;
    return item.title.toLowerCase().includes(q) || item.capabilityId.toLowerCase().includes(q) || item.status.includes(q);
  });
  const current = items.find((item) => item.capabilityId === selected) ?? items[0];

  const run = async (task: () => Promise<Record<string, unknown>>) => {
    setBusy(true);
    try {
      const result = await task() as { ok: boolean; message?: string };
      flashStatus(result.message ?? (result.ok ? 'Done.' : 'That did not work.'), result.ok ? 'success' : 'warning');
      return result;
    } finally {
      setBusy(false);
    }
  };

  const openCapability = async (capabilityId: string) => {
    setSelected(capabilityId);
    const result = await window.mmg.workforce.capabilityGraphResolve(capabilityId) as {
      ok: boolean; message?: string; resolution?: CapabilityResolution; acquisition?: AcquisitionProposal[];
    };
    if (result.ok) {
      setAcquisition(result.acquisition ?? []);
      if (result.resolution && graph) {
        setGraph({
          ...graph,
          inventory: graph.inventory.map((item) => (item.capabilityId === capabilityId ? result.resolution! : item)),
        });
      }
    }
  };

  const assess = async () => {
    const result = await run(() => window.mmg.workforce.capabilityGraphReadiness({
      ...(workSpecId.trim() ? { workSpecId: workSpecId.trim() } : {}),
      ...(probe.trim() ? { request: probe.trim(), workKind: /code|test|git|implement/i.test(probe) ? 'software' : 'general' } : {}),
    })) as { ok: boolean; graph?: CapabilityGraph; plan?: PlanningQueryResult; message?: string };
    if (result.ok) {
      if (result.graph) setGraph(result.graph);
      setPlan(result.plan ?? null);
    }
  };

  return (
    <section className="panel panel-titled" data-testid="capability-explorer">
      <div className="panel-titlebar">
        <h2>Capability Explorer</h2>
        <span className="topbar-meta">What the organisation can do — chips and titles are not proof</span>
      </div>
      <div className="panel-titled-body">
        <div className="attention-toolbar">
          <button type="button" className="btn" disabled={busy} data-testid="capability-refresh" onClick={() => void run(async () => {
            await loadInventory();
            return { ok: true, message: 'Capability inventory rebuilt from the live workforce.' };
          })}>
            Rebuild inventory
          </button>
          <label className="attention-toggle">
            <input type="checkbox" checked={showGraph} onChange={(event) => setShowGraph(event.target.checked)} data-testid="capability-show-graph" />
            Show dependency edges
          </label>
          <input
            className="attention-pref"
            style={{ minWidth: 180 }}
            placeholder="Filter capabilities"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            data-testid="capability-filter"
          />
        </div>

        <div className="capability-probe" data-testid="capability-probe">
          <h3>Task readiness</h3>
          <p className="page-sub">Assess a Work Specification or a plain request. MCC lists required capabilities, who can cover them, and concrete remediations — without downloading or installing anything.</p>
          <div className="attention-actions">
            <input
              style={{ flex: 1, minWidth: 220 }}
              value={workSpecId}
              onChange={(event) => setWorkSpecId(event.target.value)}
              placeholder="Work specification id (optional)"
              data-testid="capability-work-spec"
            />
            <button type="button" className="btn btn-primary" disabled={busy} data-testid="capability-assess" onClick={() => void assess()}>
              Assess readiness
            </button>
          </div>
          <textarea
            rows={2}
            value={probe}
            onChange={(event) => setProbe(event.target.value)}
            placeholder="Or describe the work…"
            data-testid="capability-probe-request"
          />
        </div>

        {plan ? (
          <div className="capability-plan" data-testid="capability-plan">
            <p>
              <span className={`work-chip ${plan.ready ? 'is-good' : 'is-bad'}`}>{plan.ready ? 'ready' : 'not ready'}</span>
              {' '}
              {plan.cheapestPath ? `Cheapest path: ${plan.cheapestPath.employeeTitle} (${plan.cheapestPath.openAssignments} open).` : null}
            </p>
            <ul>{plan.explanation.slice(0, 6).map((line) => <li key={line}>{line}</li>)}</ul>
            {plan.whoCan.length ? (
              <p className="page-sub">Who can: {plan.whoCan.map((item) => `${item.title} [${words(item.status)}]`).join(' · ')}</p>
            ) : null}
            {plan.singlePointsOfFailure.length ? (
              <p className="page-sub" data-testid="capability-spof">Single points of failure: {plan.singlePointsOfFailure.map((item) => `${item.title} → ${item.onlyProvider.title ?? item.onlyProvider.id}`).join('; ')}</p>
            ) : null}
            {plan.unusedSkills.length ? (
              <p className="page-sub">Unused skills: {plan.unusedSkills.map((skill) => skill.title).join(', ')}</p>
            ) : null}
            {plan.acquisition.length ? (
              <div data-testid="capability-plan-acquisition">
                <h4>Suggested remediation</h4>
                <ul>
                  {plan.acquisition.slice(0, 6).map((item) => (
                    <li key={item.id}>
                      <strong>{item.title}</strong> — {item.summary}
                      {item.skillQuery ? <> · <Link to={`/skills`}>Skills Marketplace</Link></> : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}

        {!graph ? <p className="dash-empty">Open a library with a workforce to build the capability graph.</p> : (
          <div className="attention-layout">
            <ul className="attention-list" aria-label="Capability inventory" data-testid="capability-inventory">
              {items.map((item) => (
                <li key={item.capabilityId}>
                  <button
                    type="button"
                    className={`attention-row${item.capabilityId === current?.capabilityId ? ' is-active' : ''}`}
                    data-testid="capability-item"
                    data-id={item.capabilityId}
                    data-status={item.status}
                    onClick={() => void openCapability(item.capabilityId)}
                  >
                    <span className={`work-chip ${statusTone(item.status)}`}>{words(item.status)}</span>
                    <span className="attention-row-body">
                      <strong>{item.title}</strong>
                      <span className="topbar-meta">{item.providers.filter((provider) => provider.kind === 'employee').length} employee provider(s)</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {current ? (
              <article className="attention-detail" data-testid="capability-detail" data-id={current.capabilityId}>
                <header>
                  <h3>{current.title}</h3>
                  <p className="topbar-meta">{current.capabilityId} · {words(current.status)}</p>
                </header>
                <div className="attention-columns">
                  <section>
                    <h4>Why this status</h4>
                    <ul data-testid="capability-reasons">{current.reasons.map((line) => <li key={line}>{line}</li>)}</ul>
                    {current.blockers.length ? (
                      <>
                        <h4>Blockers</h4>
                        <ul data-testid="capability-blockers">{current.blockers.map((line) => <li key={line}>{line}</li>)}</ul>
                      </>
                    ) : null}
                  </section>
                  <section>
                    <h4>Evidence</h4>
                    <ul data-testid="capability-evidence">
                      {current.evidence.length ? current.evidence.map((item) => (
                        <li key={`${item.kind}:${item.ref}`}>
                          <code>{item.kind}</code> {item.ref}{item.verified ? ' · verified' : ''}{item.note ? ` — ${item.note}` : ''}
                        </li>
                      )) : <li>No operational evidence yet.</li>}
                    </ul>
                  </section>
                  <section>
                    <h4>Supporting providers</h4>
                    <ul data-testid="capability-providers">
                      {current.providers.length ? current.providers.map((provider) => {
                        const href = providerLink(provider.kind, provider.id);
                        return (
                          <li key={`${provider.kind}:${provider.id}`}>
                            {href ? <Link to={href}>{provider.kind}: {provider.title ?? provider.id}</Link> : `${provider.kind}: ${provider.title ?? provider.id}`}
                          </li>
                        );
                      }) : <li>None</li>}
                    </ul>
                  </section>
                </div>
                <div data-testid="capability-acquisition">
                  <h4>Suggested remediation</h4>
                  {acquisition.length ? (
                    <ul>
                      {acquisition.map((item) => (
                        <li key={item.id}>
                          <strong>{item.title}</strong> — {item.summary}
                          {item.kind === 'install_skill' ? <> · <Link to="/skills">Open Skills</Link></> : null}
                          {item.kind === 'develop_feature' ? <> · Workforce → Test &amp; Autonomy → Product Evolution</> : null}
                          {item.kind === 'reassign_employee' && item.employeeId ? <> · <Link to="/workforce">Open Workforce</Link></> : null}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="page-sub">No remediation needed, or open this capability to refresh suggestions.</p>
                  )}
                </div>
                {showGraph && graph ? (
                  <details open data-testid="capability-edges">
                    <summary>Dependency edges ({graph.edges.filter((edge) => edge.from.includes(current.capabilityId) || edge.to.includes(current.capabilityId)).length})</summary>
                    <ul>
                      {graph.edges
                        .filter((edge) => edge.from.includes(current.capabilityId) || edge.to.includes(current.capabilityId))
                        .slice(0, 40)
                        .map((edge) => (
                          <li key={edge.id}><code>{edge.relation}</code> {edge.from} → {edge.to}{edge.note ? ` (${edge.note})` : ''}</li>
                        ))}
                    </ul>
                  </details>
                ) : null}
              </article>
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
}
