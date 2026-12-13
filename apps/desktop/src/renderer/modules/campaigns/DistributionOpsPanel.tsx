import { useEffect, useState } from 'react';

type Exception = { id: string; title: string; detail: string; kind: string };
type Measures = {
  publicationsPrepared: number;
  draftVariantsGenerated: number;
  postsScheduledAutomatically: number;
  postsPublishedAutomatically: number;
  manualInteractions: number;
  failuresRequiringIntervention: number;
  estimatedMinutesSaved?: number;
};
type Occupancy = { label: string; queued: number; capacity: number; available: number };

export function DistributionOpsPanel() {
  const [exceptions, setExceptions] = useState<Exception[]>([]);
  const [measures, setMeasures] = useState<Measures | null>(null);
  const [scheduler, setScheduler] = useState('');
  const [queue, setQueue] = useState<Occupancy[]>([]);
  const [baseline, setBaseline] = useState('15');

  const load = async () => {
    if (!window.mmg?.marketing?.listDistributionExceptions) return;
    const next = await window.mmg.marketing.listDistributionExceptions();
    setExceptions(Array.isArray(next) ? next as Exception[] : []);
    const status = await window.mmg.marketing.automationMeasures();
    setMeasures((status.measures ?? null) as Measures | null);
    setScheduler(String(status.scheduler ?? ''));
    if (window.mmg.marketing.publishingExecutorStatus) {
      const executor = await window.mmg.marketing.publishingExecutorStatus();
      if (executor?.message) setScheduler(executor.message);
    }
    const buffer = await window.mmg.marketing.bufferQueue();
    const occupancies = buffer && typeof buffer === 'object' && 'occupancies' in buffer
      ? (buffer as { occupancies: Occupancy[] }).occupancies
      : [];
    setQueue(Array.isArray(occupancies) ? occupancies : []);
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <section className="panel">
      <h3>Distribution exceptions</h3>
      <p className="page-sub">{scheduler || 'Successful routine posts stay in the campaign record. This list is only what needs a person.'}</p>
      {exceptions.length === 0 ? (
        <div className="empty">No distribution exceptions.</div>
      ) : (
        <ul className="marketing-attribution-list">
          {exceptions.map((item) => (
            <li key={item.id}>
              <strong>{item.title}</strong>
              <span className="muted"> {item.kind}</span>
              <p className="page-sub">{item.detail}</p>
            </li>
          ))}
        </ul>
      )}
      {queue.length > 0 ? (
        <p className="page-sub">
          Buffer occupancy:{' '}
          {queue.map((row) => `${row.label} ${row.queued}/${row.capacity}`).join(' · ')}
        </p>
      ) : null}
      {measures ? (
        <p className="page-sub">
          Prepared {measures.publicationsPrepared} · drafts {measures.draftVariantsGenerated} ·
          scheduled {measures.postsScheduledAutomatically} · published {measures.postsPublishedAutomatically} ·
          manual {measures.manualInteractions} · failures {measures.failuresRequiringIntervention}
          {typeof measures.estimatedMinutesSaved === 'number' ? ` · estimated minutes saved ${measures.estimatedMinutesSaved}` : ''}
        </p>
      ) : null}
      <div className="toolbar">
        <label className="form-field">
          <span>Minutes a manual promotion used to take</span>
          <input value={baseline} onChange={(event) => setBaseline(event.target.value)} />
        </label>
        <button
          type="button"
          className="btn"
          onClick={() => {
            void window.mmg.marketing.setAutomationBaseline(Number(baseline)).then(() => void load());
          }}
        >
          Save baseline
        </button>
      </div>
    </section>
  );
}
