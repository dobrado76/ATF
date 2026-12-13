import { useEffect, useState } from 'react';

type Readiness = {
  providerId: string;
  label: string;
  state: string;
  nextStep: string;
  guide?: { portal: string; accountType: string; permissions: string; billing: string };
  validation?: { ok: boolean; message: string; identity?: string; destinations: string[] };
};

export function ProviderReadinessPanel() {
  const [rows, setRows] = useState<Readiness[]>([]);

  useEffect(() => {
    if (!window.mmg?.marketing?.listProviderReadiness) return;
    void window.mmg.marketing.listProviderReadiness().then((next) => {
      setRows(Array.isArray(next) ? next as Readiness[] : []);
    });
  }, []);

  if (rows.length === 0) return null;
  return (
    <section className="panel panel-titled" style={{ marginBottom: 16 }}>
      <div className="panel-titlebar">
        <h3>Provider readiness</h3>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub" style={{ marginTop: 0 }}>
          Fixture tests are not live verification. X stays disabled until a paid API plan is authorized.
        </p>
        <ul className="marketing-attribution-list">
          {rows.map((row) => (
            <li key={row.providerId}>
              <strong>{row.label}</strong>
              <span className="muted"> · {row.state.replaceAll('_', ' ')}</span>
              <p className="page-sub">{row.nextStep}</p>
              {row.validation ? (
                <p className="page-sub">
                  Last check: {row.validation.ok ? 'identity confirmed' : 'failed'}
                  {row.validation.identity ? ` · ${row.validation.identity}` : ''}.
                  {' '}{row.validation.message} A disposable public test post still needs explicit permission.
                </p>
              ) : null}
              {row.guide ? (
                <p className="page-sub">
                  {row.guide.accountType} {row.guide.permissions} {row.guide.billing}{' '}
                  <a href={row.guide.portal} target="_blank" rel="noreferrer">{row.guide.portal}</a>
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
