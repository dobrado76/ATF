import { Link } from 'react-router-dom';
import { PageTitle } from '../../components/PageTitle';
import { useAppStore } from '../../state/appStore';

export function ValidationPage({ embedded = false }: { embedded?: boolean }) {
  const findings = useAppStore((s) => s.findings);
  const validate = useAppStore((s) => s.validate);

  return (
    <div>
      {embedded ? null : (
        <PageTitle hint="Schema and domain findings for the open library.">Validation Centre</PageTitle>
      )}
      <section className="panel panel-titled">
        <div className="panel-titlebar">
          <h3>Library validation ({findings.length} finding{findings.length === 1 ? '' : 's'})</h3>
          <button type="button" className="btn primary" onClick={() => void validate()}>
            Revalidate library
          </button>
        </div>
        <div className="panel-titled-body">
          {findings.length === 0 ? (
            <p className="page-sub">No schema or domain findings detected.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Severity</th>
                  <th>Code</th>
                  <th>Message</th>
                  <th>Entity</th>
                </tr>
              </thead>
              <tbody>
                {findings.map((f, i) => (
                  <tr key={`${f.code}-${i}`}>
                    <td>
                      <span className={`badge ${severityClass(f.severity)}`}>{f.severity}</span>
                    </td>
                    <td>{f.code}</td>
                    <td>{f.message}</td>
                    <td>
                      {f.entityId ? (
                        <Link to={`/assets/${f.entityId}`}>{f.entityId}</Link>
                      ) : (
                        f.path ?? '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}

function severityClass(severity: string): string {
  if (severity === 'critical' || severity === 'error') return 'danger';
  if (severity === 'warning') return 'warning';
  return 'info';
}
