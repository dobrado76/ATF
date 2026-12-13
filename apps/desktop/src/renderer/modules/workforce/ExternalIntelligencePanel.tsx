import { useEffect, useState } from 'react';
import type { ExternalDevelopment, ExternalWorldStore, WatchInterest } from '@mmg/domain/workforce';
import { subscribeDataChanged } from '../../mmg/api';
import { flashStatus } from '../../state/statusBar';

export function ExternalIntelligencePanel() {
  const [store, setStore] = useState<ExternalWorldStore | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const result = await window.mmg.workforce.externalWorldOverview() as {
      ok: boolean;
      store?: ExternalWorldStore;
    };
    if (result.ok) {
      setStore(result.store ?? null);
      if (!selectedId && result.store?.developments[0]) setSelectedId(result.store.developments[0].id);
    }
  };

  useEffect(() => {
    void load();
    return subscribeDataChanged(() => void load());
  }, []);

  const run = async (task: () => Promise<Record<string, unknown>>) => {
    setBusy(true);
    try {
      const result = await task() as {
        ok: boolean;
        message?: string;
        development?: ExternalDevelopment;
        interest?: WatchInterest;
      };
      flashStatus(result.message ?? (result.ok ? 'Done.' : 'That did not work.'), result.ok ? 'success' : 'warning');
      if (result.development) setSelectedId(result.development.id);
      await load();
      return result;
    } finally {
      setBusy(false);
    }
  };

  const developments = store?.developments ?? [];
  const open = developments.filter((d) => !['dismissed', 'stale'].includes(d.status));
  const selected = developments.find((item) => item.id === selectedId) ?? open[0] ?? null;
  const interests = store?.interests ?? [];
  const sources = store?.sources ?? [];

  return (
    <section className="panel panel-titled" data-testid="external-intelligence">
      <div className="panel-titlebar">
        <h2>External intelligence</h2>
        <span className="topbar-meta" data-testid="external-world-meta">
          {interests.filter((i) => i.enabled).length} watch(es) · {open.length} open
          {store?.policy.scheduledMonitoringEnabled ? ' · scheduled' : ' · manual'}
        </span>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub">
          Selective monitoring of external developments that may affect MCC capabilities or objectives —
          not unrestricted news aggregation. No external change auto-authorises software or organisational modification.
          Expensive semantic monitoring defaults off.
        </p>

        <div className="attention-toolbar">
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            data-testid="external-world-fixture"
            onClick={() => void run(() => window.mmg.workforce.externalWorldRefreshFixtures())}
          >
            Run fixture refresh
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            data-testid="external-world-suggest"
            onClick={() => void run(async () => {
              const suggested = await window.mmg.workforce.externalWorldSuggestInterests() as {
                ok: boolean;
                suggestions?: WatchInterest[];
                message?: string;
              };
              if (!suggested.ok || !suggested.suggestions?.length) return suggested;
              const first = suggested.suggestions[0]!;
              return window.mmg.workforce.externalWorldAddInterest({
                title: first.title,
                kind: first.kind,
                keywords: first.keywords,
              });
            })}
          >
            Add suggested watch
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            data-testid="external-world-toggle-schedule"
            onClick={() => void run(() => window.mmg.workforce.externalWorldSetPolicy({
              scheduledMonitoringEnabled: !(store?.policy.scheduledMonitoringEnabled ?? false),
            }))}
          >
            {store?.policy.scheduledMonitoringEnabled ? 'Disable schedule' : 'Enable schedule'}
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy || !store?.policy.scheduledMonitoringEnabled}
            data-testid="external-world-cancel"
            onClick={() => void run(() => window.mmg.workforce.externalWorldCancelMonitoring())}
          >
            Cancel monitoring
          </button>
        </div>

        <div className="capability-probe" data-testid="external-world-interests">
          <h3>Active watch interests</h3>
          {interests.length === 0 ? (
            <p className="page-sub">None yet — add suggested watches or run fixture refresh.</p>
          ) : (
            <ul className="workforce-assignment-list">
              {interests.map((item) => (
                <li key={item.id} className="workforce-assignment-row">
                  <span>{item.title}</span>
                  <small>
                    {item.kind.replaceAll('_', ' ')} · {item.enabled ? 'on' : 'off'}
                    {item.semanticMonitoringEnabled ? ' · semantic' : ''}
                  </small>
                  <button
                    type="button"
                    className="btn"
                    disabled={busy}
                    data-testid={`external-world-toggle-${item.id}`}
                    onClick={() => void run(() => window.mmg.workforce.externalWorldToggleInterest({
                      interestId: item.id,
                      enabled: !item.enabled,
                    }))}
                  >
                    {item.enabled ? 'Disable' : 'Enable'}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="capability-probe" data-testid="external-world-sources">
          <h3>Sources</h3>
          {sources.length === 0 ? (
            <p className="page-sub">No sources configured.</p>
          ) : (
            <ul>
              {sources.map((src) => (
                <li key={src.id}>
                  {src.title} · {src.authority} · every {src.frequencyMinutes}m
                  {src.lastError ? ` · error: ${src.lastError}` : ''}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="capability-probe" data-testid="external-world-list">
          <h3>Relevant developments</h3>
          {open.length === 0 ? (
            <p className="page-sub">None open.</p>
          ) : (
            <ul className="workforce-assignment-list">
              {open.map((item) => (
                <li key={item.id} className="workforce-assignment-row">
                  <button
                    type="button"
                    className="btn"
                    data-testid={`external-world-select-${item.id}`}
                    onClick={() => setSelectedId(item.id)}
                  >
                    {item.title}
                  </button>
                  <small>
                    {item.changeKind.replaceAll('_', ' ')} · score {item.relevanceScore} · {item.recommendedAction.replaceAll('_', ' ')}
                  </small>
                </li>
              ))}
            </ul>
          )}
        </div>

        {selected ? (
          <div className="capability-probe" data-testid="external-world-detail">
            <h3>{selected.title}</h3>
            <p className="page-sub">{selected.summary}</p>
            <p className="page-sub">
              Status: {selected.status.replaceAll('_', ' ')} · first {selected.firstDetectedAt} · verified {selected.lastVerifiedAt}
            </p>
            <h4>Relevance</h4>
            <ul data-testid="external-world-reasons">
              {selected.relevanceReasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
            <h4>Affected</h4>
            <ul data-testid="external-world-affected">
              {selected.affectedEntities.length === 0 ? (
                <li>None mapped</li>
              ) : (
                selected.affectedEntities.map((entity) => (
                  <li key={`${entity.kind}:${entity.id}`}>{entity.kind}: {entity.title ?? entity.id}</li>
                ))
              )}
            </ul>
            <p className="page-sub">
              Sources: {selected.sourceUrls.join(', ') || selected.sourceIds.join(', ') || 'n/a'}
            </p>
            <p className="page-sub">Recommended: {selected.recommendedAction.replaceAll('_', ' ')}</p>
            <div className="attention-toolbar">
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || selected.recommendedAction === 'none' || selected.popularityOnly}
                data-testid="external-world-propose"
                onClick={() => void run(() => window.mmg.workforce.externalWorldPropose({ developmentId: selected.id }))}
              >
                Propose response
              </button>
              <button
                type="button"
                className="btn"
                disabled={busy}
                data-testid="external-world-dismiss"
                onClick={() => void run(() => window.mmg.workforce.externalWorldDismiss({
                  developmentId: selected.id,
                  reason: 'Not material for current objectives',
                }))}
              >
                Dismiss
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
