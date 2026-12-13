import { useEffect, useState } from 'react';
import type { MetricAnalyticsDto } from '../../../shared/contracts';
import { asArray, hasMmg, subscribeDataChanged } from '../../mmg/api';
import { EntityLifecycleActions } from '../../components/EntityLifecycleActions';
import { PageTitle } from '../../components/PageTitle';
import { useAppStore } from '../../state/appStore';
import { flashStatus } from '../../state/statusBar';

export function MetricsPage() {
  const refresh = useAppStore((s) => s.refresh);
  const [metrics, setMetrics] = useState<MetricAnalyticsDto[]>([]);

  const [defTitle, setDefTitle] = useState('');
  const [defKey, setDefKey] = useState('');
  const [defUnit, setDefUnit] = useState('');
  const [defDirection, setDefDirection] = useState<'higher_better' | 'lower_better' | 'neutral'>('higher_better');
  const [defTarget, setDefTarget] = useState('');

  const [obsValues, setObsValues] = useState<Record<string, string>>({});

  const reload = async () => {
    if (!hasMmg()) {
      setMetrics([]);
      return;
    }
    setMetrics(asArray<MetricAnalyticsDto>(await window.mmg.metrics.analytics()));
  };

  useEffect(() => {
    void reload();
    return subscribeDataChanged(() => void reload());
  }, []);

  const createDefinition = async () => {
    if (!defTitle || !defKey) {
      flashStatus('Title and key are required');
      return;
    }
    const res = await window.mmg.entities.create({
      entityType: 'metric_definition',
      record: {
        title: defTitle,
        key: defKey,
        status: 'active',
        direction: defDirection,
        ...(defUnit ? { unit: defUnit } : {}),
        ...(defTarget ? { target: Number(defTarget) } : {}),
      },
    });
    flashStatus(res.ok ? 'Metric defined' : res.message ?? 'Create failed');
    setDefTitle('');
    setDefKey('');
    setDefUnit('');
    setDefTarget('');
    await refresh();
    await reload();
  };

  const addObservation = async (metricId: string) => {
    const raw = obsValues[metricId];
    if (raw === undefined || raw === '') return;
    const res = await window.mmg.metrics.addObservation({ metricId, value: Number(raw) });
    flashStatus(res.ok ? 'Observation recorded' : res.message ?? 'Failed');
    setObsValues((v) => ({ ...v, [metricId]: '' }));
    await refresh();
    await reload();
  };

  return (
    <div>
      <PageTitle hint="Define metrics, record observations, and track them against objectives. Analytics are derived live from canonical observation records.">Metrics</PageTitle>

      <section className="panel" style={{ marginBottom: 16 }}>
        <h3>Define a metric</h3>
        <div className="toolbar" style={{ flexWrap: 'wrap' }}>
          <input placeholder="title" value={defTitle} onChange={(e) => setDefTitle(e.target.value)} />
          <input placeholder="key (e.g. downloads)" value={defKey} onChange={(e) => setDefKey(e.target.value)} />
          <input placeholder="unit" value={defUnit} onChange={(e) => setDefUnit(e.target.value)} />
          <select value={defDirection} onChange={(e) => setDefDirection(e.target.value as typeof defDirection)}>
            <option value="higher_better">higher is better</option>
            <option value="lower_better">lower is better</option>
            <option value="neutral">neutral</option>
          </select>
          <input placeholder="target" type="number" value={defTarget} onChange={(e) => setDefTarget(e.target.value)} />
          <button type="button" className="btn primary" onClick={() => void createDefinition()}>
            Define
          </button>
        </div>
      </section>

      <section className="panel">
        <h3>Tracked metrics ({metrics.length})</h3>
        {metrics.length === 0 ? <div className="empty">No metrics defined yet.</div> : null}
        <table className="table">
          <thead>
            <tr>
              <th>Metric</th>
              <th>Latest</th>
              <th>Δ%</th>
              <th>Avg</th>
              <th>Target</th>
              <th>Obs</th>
              <th>Record</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {metrics.map((m) => (
              <tr key={m.metricId}>
                <td>{m.title ?? m.key ?? m.metricId}</td>
                <td>
                  {m.latest ?? '—'}
                  {m.unit ? ` ${m.unit}` : ''}
                </td>
                <td>
                  {m.deltaPct == null ? (
                    '—'
                  ) : (
                    <span className={`badge ${m.deltaPct >= 0 ? 'success' : 'danger'}`}>{m.deltaPct}%</span>
                  )}
                </td>
                <td>{m.average ?? '—'}</td>
                <td>
                  {m.target == null ? (
                    '—'
                  ) : (
                    <span className={`badge ${m.meetsTarget ? 'success' : 'danger'}`}>{m.target}</span>
                  )}
                </td>
                <td>{m.count}</td>
                <td>
                  <div className="toolbar" style={{ marginBottom: 0 }}>
                    <input
                      type="number"
                      style={{ width: 90 }}
                      value={obsValues[m.metricId] ?? ''}
                      onChange={(e) => setObsValues((v) => ({ ...v, [m.metricId]: e.target.value }))}
                    />
                    <button type="button" className="btn" onClick={() => void addObservation(m.metricId)}>
                      Add
                    </button>
                  </div>
                </td>
                <td>
                  <EntityLifecycleActions
                    id={m.metricId}
                    onDone={() => {
                      void refresh();
                      void reload();
                    }}
                    compact
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
