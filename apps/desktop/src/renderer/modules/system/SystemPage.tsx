import { useCallback, useEffect, useState } from 'react';
import type {
  GitRepoStatusDto,
  SafeModeStateDto,
  SourceAvailabilityRowDto,
} from '../../../shared/contracts';
import { asArray, hasMmg } from '../../mmg/api';
import { PageTitle } from '../../components/PageTitle';
import { flashStatus } from '../../state/statusBar';

export function SystemPage({ embedded = false }: { embedded?: boolean }) {
  const [safe, setSafe] = useState<SafeModeStateDto | null>(null);
  const [repos, setRepos] = useState<GitRepoStatusDto[]>([]);
  const [sources, setSources] = useState<SourceAvailabilityRowDto[]>([]);
  const [conflicts, setConflicts] = useState<string[]>([]);
  const [backups, setBackups] = useState<Array<{ name: string; path: string; createdAt: string }>>([]);
  const [diff, setDiff] = useState<{ repo: string; file: string; text: string } | null>(null);
  const [diag, setDiag] = useState<{
    entityCount: number;
    byType: Array<{ entityType: string; count: number }>;
    relationshipCount: number;
    findingCount: number;
    rebuildMs: number;
  } | null>(null);

  const reload = useCallback(async () => {
    if (!hasMmg()) {
      setSafe(null);
      setRepos([]);
      setSources([]);
      setConflicts([]);
      setBackups([]);
      return;
    }
    const [s, r, src, c, b] = await Promise.all([
      window.mmg.system.safeMode(),
      window.mmg.git.status(),
      window.mmg.system.sourceAvailability(),
      window.mmg.system.conflictCopies(),
      window.mmg.system.listBackups(),
    ]);
    setSafe(s);
    setRepos(asArray(r));
    setSources(asArray(src));
    setConflicts(asArray(c));
    setBackups(asArray(b));
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const runBackup = async () => {
    const result = await window.mmg.system.backup();
    flashStatus(result.message);
    await reload();
  };

  const runRestore = async (backupRoot: string) => {
    if (!window.confirm(`Restore from ${backupRoot}? This overwrites the current library.`)) return;
    const result = await window.mmg.system.restore(backupRoot, true);
    flashStatus(result.message);
    await reload();
  };

  const runMigrate = async () => {
    const result = await window.mmg.system.migrate();
    flashStatus(result.message);
    await reload();
  };

  const toggleSafe = async () => {
    if (!safe) return;
    const next = await window.mmg.system.setSafeMode(!safe.reasons.includes('Safe mode enabled in settings'));
    setSafe(next);
  };

  const showDiff = async (repo: string, file: string) => {
    const result = await window.mmg.git.diff(repo, file);
    setDiff({ repo, file, text: result.ok ? (result.diff ?? '') : (result.message ?? 'diff failed') });
  };

  return (
    <div>
      {embedded ? null : (
        <PageTitle hint="Git status, sync health, source availability, and library backup/restore. All Git operations are strictly read-only.">System & Recovery</PageTitle>
      )}

      <div className="settings-grid-2">
      <section className="panel panel-titled">
        <div className="panel-titlebar"><h3>Safe mode</h3></div>
        <div className="panel-titled-body">
        {safe?.safeMode ? (
          <div className="fixture-banner" style={{ marginTop: 0 }}>
            Safe mode active:
            <ul style={{ margin: '4px 0 0 18px' }}>
              {safe.reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="page-sub">No blocking issues detected. Library is operating normally.</p>
        )}
        <div className="toolbar">
          <button type="button" className="btn" onClick={() => void toggleSafe()}>
            {safe?.reasons.includes('Safe mode enabled in settings') ? 'Disable manual safe mode' : 'Enable manual safe mode'}
          </button>
          <button type="button" className="btn" onClick={() => void reload()}>
            Re-check
          </button>
        </div>
        </div>
      </section>

      <section className="panel panel-titled">
        <div className="panel-titlebar">
          <h3>Performance diagnostics</h3>
        </div>
        <div className="panel-titled-body">
        {diag ? (
          <div>
            <p className="page-sub">
              {diag.entityCount} entities · {diag.relationshipCount} relationships · {diag.findingCount} findings ·
              index rebuild {diag.rebuildMs} ms
            </p>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Entity type</th>
                  <th>Count</th>
                </tr>
              </thead>
              <tbody>
                {diag.byType.map((t) => (
                  <tr key={t.entityType}>
                    <td>{t.entityType}</td>
                    <td>{t.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="page-sub">Run diagnostics to measure index size and rebuild time.</p>
        )}
        <div className="toolbar">
          <button type="button" className="btn" onClick={() => void window.mmg.system.diagnostics().then(setDiag)}>
            Run diagnostics
          </button>
        </div>
        </div>
      </section>

      <section className="panel panel-titled">
        <div className="panel-titlebar"><h3>Backup &amp; restore</h3></div>
        <div className="panel-titled-body">
        <div className="toolbar">
          <button type="button" className="btn primary" onClick={() => void runBackup()}>
            Back up now
          </button>
          <button type="button" className="btn" onClick={() => void runMigrate()}>
            Run schema migration
          </button>
        </div>
        {backups.length === 0 ? (
          <p className="page-sub">No backups yet.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Backup</th>
                <th>Created</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {backups.map((b) => (
                <tr key={b.path}>
                  <td>{b.name}</td>
                  <td>{b.createdAt ? new Date(b.createdAt).toLocaleString() : '—'}</td>
                  <td>
                    <button type="button" className="btn" onClick={() => void runRestore(b.path)}>
                      Restore
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        </div>
      </section>

      <section className="panel panel-titled">
        <div className="panel-titlebar"><h3>Git repositories ({repos.length})</h3></div>
        <div className="panel-titled-body">
        {repos.length === 0 ? (
          <p className="page-sub">No Git repositories found in the library root.</p>
        ) : (
          repos.map((repo) => (
            <div key={repo.repoPath} style={{ marginBottom: 12 }}>
              <strong>{repo.relativePath}</strong> · {repo.branch}
              {repo.ahead ? ` · ahead ${repo.ahead}` : ''}
              {repo.behind ? ` · behind ${repo.behind}` : ''}
              {repo.error ? <span className="tag warn"> {repo.error}</span> : null}
              {repo.clean ? (
                <span className="tag"> clean</span>
              ) : (
                <table className="data-table">
                  <tbody>
                    {repo.changes.map((ch) => (
                      <tr key={ch.file}>
                        <td style={{ width: 40 }}>
                          <code>{ch.status}</code>
                        </td>
                        <td>
                          {ch.file}
                          {ch.conflicted ? <span className="tag warn"> conflicted</span> : null}
                        </td>
                        <td style={{ width: 80 }}>
                          <button type="button" className="btn" onClick={() => void showDiff(repo.repoPath, ch.file)}>
                            Diff
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          ))
        )}
        {diff ? (
          <div style={{ marginTop: 8 }}>
            <strong>
              {diff.file} <button type="button" className="btn" onClick={() => setDiff(null)}>close</button>
            </strong>
            <pre style={{ whiteSpace: 'pre-wrap', maxHeight: 320, overflow: 'auto' }}>{diff.text}</pre>
          </div>
        ) : null}
        </div>
      </section>

      <section className="panel panel-titled">
        <div className="panel-titlebar"><h3>Sync conflict copies ({conflicts.length})</h3></div>
        <div className="panel-titled-body">
        {conflicts.length === 0 ? (
          <p className="page-sub">No Dropbox/Syncthing conflict copies detected.</p>
        ) : (
          <ul>
            {conflicts.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        )}
        </div>
      </section>

      <section className="panel panel-titled">
        <div className="panel-titlebar"><h3>Source availability ({sources.length})</h3></div>
        <div className="panel-titled-body">
        {sources.length === 0 ? (
          <p className="page-sub">No sources with local locations.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Source</th>
                <th>Location</th>
                <th>Availability</th>
              </tr>
            </thead>
            <tbody>
              {sources.map((s) => (
                <tr key={s.sourceId}>
                  <td>{s.title ?? s.sourceId}</td>
                  <td>
                    <code>{s.location}</code>
                  </td>
                  <td>
                    <span className={`tag${s.availability === 'available' ? '' : ' warn'}`}>{s.availability}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        </div>
      </section>
      </div>
    </div>
  );
}
