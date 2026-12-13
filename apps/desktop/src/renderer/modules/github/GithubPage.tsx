import { useEffect, useState } from 'react';
import type { GithubBindingDto, IssuePreviewRowDto } from '../../../shared/contracts';
import { useAppStore } from '../../state/appStore';
import { asArray, hasMmg } from '../../mmg/api';
import { PageTitle } from '../../components/PageTitle';
import { flashStatus } from '../../state/statusBar';
import { notify } from '../../state/notifications';

type Action = 'import' | 'take-remote' | 'keep-local';

export function GithubPage({ embedded = false }: { embedded?: boolean }) {
  const refresh = useAppStore((s) => s.refresh);
  const [bindings, setBindings] = useState<GithubBindingDto[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [owner, setOwner] = useState('');
  const [repo, setRepo] = useState('');
  const [ipSlug, setIpSlug] = useState('');
  const [token, setToken] = useState('');
  const [activeBinding, setActiveBinding] = useState<string | null>(null);
  const [rows, setRows] = useState<IssuePreviewRowDto[]>([]);
  const [actions, setActions] = useState<Record<number, Action>>({});
  const [busy, setBusy] = useState(false);
  /** True after a successful preview for the current binding (including empty). */
  const [previewDone, setPreviewDone] = useState(false);

  const load = async () => {
    if (!hasMmg()) {
      setBindings([]);
      return;
    }
    setBindings(asArray(await window.mmg.github.listBindings()));
  };
  useEffect(() => {
    void load();
  }, []);

  const clearForm = () => {
    setEditingId(null);
    setOwner('');
    setRepo('');
    setIpSlug('');
    setToken('');
  };

  const startEdit = (b: GithubBindingDto) => {
    setEditingId(b.id);
    setOwner(b.owner);
    setRepo(b.repo);
    setIpSlug(b.ipSlug);
    setToken('');
    flashStatus(
      b.hasToken
        ? 'PAT is saved (field stays blank on purpose). Leave blank to keep it, or paste a new classic token to replace.'
        : 'No PAT saved yet — paste a classic personal access token with the repo scope.',
    );
  };

  const save = async () => {
    if (!owner.trim() || !repo.trim() || !ipSlug.trim()) {
      flashStatus('owner, repo and target IP slug are required (paste a github.com URL if you prefer)');
      return;
    }
    const wasEditing = Boolean(editingId);
    try {
      await window.mmg.github.saveBinding({
        id: editingId ?? undefined,
        owner: owner.trim(),
        repo: repo.trim(),
        ipSlug: ipSlug.trim(),
        token: token.trim() || undefined,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      flashStatus(message);
      notify('error', message);
      return;
    }
    clearForm();
    await load();
    flashStatus(wasEditing ? 'Binding updated.' : 'Binding saved.');
  };

  const preview = async (bindingId: string) => {
    setBusy(true);
    setPreviewDone(false);
    setRows([]);
    flashStatus('Fetching issues from GitHub…');
    setActiveBinding(bindingId);
    const result = await window.mmg.github.previewImport(bindingId);
    setBusy(false);
    if (!result.ok || !result.rows) {
      const message = result.message ?? 'Preview failed';
      flashStatus(message);
      notify('error', message);
      setRows([]);
      setPreviewDone(false);
      return;
    }
    setRows(result.rows);
    setPreviewDone(true);
    await load();
    const defaults: Record<number, Action> = {};
    for (const r of result.rows) {
      defaults[r.number] =
        r.disposition === 'new' ? 'import' : r.disposition === 'update' ? 'take-remote' : 'keep-local';
    }
    setActions(defaults);
    if (result.rows.length === 0) {
      const message = 'Nothing to Preview / Sync — this repository has no issues.';
      flashStatus(message);
      notify('info', message);
    } else {
      const message = `${result.rows.length} issue${result.rows.length === 1 ? '' : 's'} fetched`;
      flashStatus(message);
      notify('success', message);
    }
  };

  const testAccess = async (bindingId: string) => {
    setBusy(true);
    flashStatus('Testing GitHub access…');
    try {
      const result = await window.mmg.github.testAccess(bindingId);
      flashStatus(result.message);
      notify(result.ok ? 'success' : 'error', result.message);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      flashStatus(message);
      notify('error', message);
    } finally {
      setBusy(false);
    }
  };

  const apply = async () => {
    if (!activeBinding) return;
    setBusy(true);
    const selections = rows.map((r) => ({ number: r.number, action: actions[r.number] ?? 'keep-local' }));
    const result = await window.mmg.github.applyImport(activeBinding, selections);
    setBusy(false);
    flashStatus(result.message);
    notify(result.ok ? 'success' : 'warning', result.message);
    await refresh();
    await preview(activeBinding);
  };

  const badgeFor = (d: IssuePreviewRowDto['disposition']) =>
    d === 'new' ? 'success' : d === 'conflict' ? 'danger' : d === 'update' ? 'info' : 'muted';

  const activeLabel = bindings.find((b) => b.id === activeBinding);
  const editingBinding = editingId ? bindings.find((b) => b.id === editingId) : undefined;

  return (
    <div>
      {embedded ? null : (
        <PageTitle hint="Bind a repository, import issues as tasks, and re-sync. Public repos need no token. Private repos: use a classic personal access token with the repo scope (recommended). The PAT field stays blank when editing if a token is already saved — that is intentional.">
          GitHub
        </PageTitle>
      )}

      <section className="panel" style={{ marginBottom: 16 }}>
        <h3>{editingId ? 'Edit repository binding' : 'Add repository binding'}</h3>
        <p className="page-sub">
          Owner / repo (e.g. <code>octocat</code> / <code>Hello-World</code>), or paste a github.com URL.
        </p>
        <p className="page-sub">
          <strong>Private repos — use Tokens (classic):</strong> open{' '}
          <a href="https://github.com/settings/tokens" target="_blank" rel="noreferrer">
            GitHub → Settings → Developer settings → Personal access tokens → Tokens (classic)
          </a>
          → Generate new token (classic) → enable the <code>repo</code> scope → paste here. Fine-grained tokens often
          404 unless that exact private repo is selected under Repository access; classic is the reliable choice.
          Public repos can leave the token blank.
        </p>
        {editingBinding?.hasToken ? (
          <p className="page-sub">
            <span className="badge success">token saved</span> The PAT field is empty on purpose (secrets are never
            shown again). Leave it blank to keep the saved token, or paste a new classic token to replace it.
          </p>
        ) : null}
        <div className="settings-field-grid-3" style={{ marginBottom: 8 }}>
          <label className="settings-field">
            <span>Owner</span>
            <input placeholder="octocat" value={owner} onChange={(e) => setOwner(e.target.value)} />
          </label>
          <label className="settings-field">
            <span>Repository</span>
            <input placeholder="Hello-World" value={repo} onChange={(e) => setRepo(e.target.value)} />
          </label>
          <label className="settings-field">
            <span>Target IP slug</span>
            <input placeholder="target-ip-slug" value={ipSlug} onChange={(e) => setIpSlug(e.target.value)} />
          </label>
        </div>
        <div className="settings-inline-row">
          <label className="settings-field">
            <span>Personal Access Token (optional for public repos)</span>
            <input
              placeholder={
                editingBinding?.hasToken
                  ? 'Classic PAT (blank = keep saved token)'
                  : 'Classic PAT with repo scope (private repos)'
              }
              type="password"
              autoComplete="off"
              value={token}
              onChange={(e) => setToken(e.target.value)}
            />
          </label>
          <button type="button" className="btn primary" onClick={() => void save()}>
            {editingId ? 'Update binding' : 'Save binding'}
          </button>
          {editingId ? (
            <button type="button" className="btn" onClick={clearForm}>
              Cancel
            </button>
          ) : null}
        </div>
      </section>

      <section className="panel" style={{ marginBottom: 16 }}>
        <h3>Bindings ({bindings.length})</h3>
        {bindings.length === 0 ? <div className="empty">No repositories bound yet.</div> : null}
        {bindings.map((b) => (
          <div key={b.id} className="toolbar" style={{ marginBottom: 4, flexWrap: 'wrap' }}>
            <span style={{ minWidth: 260 }}>
              {b.owner}/{b.repo} → ip/{b.ipSlug}
            </span>
            <span className={`badge ${b.hasToken ? 'success' : 'warning'}`}>
              {b.hasToken ? 'token set' : 'no token'}
            </span>
            <span className="topbar-meta">{b.lastSyncedAt ? `synced ${b.lastSyncedAt.slice(0, 16)}` : 'never synced'}</span>
            <button type="button" className="btn" disabled={busy} onClick={() => startEdit(b)}>
              Edit
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => void testAccess(b.id)}>
              Test access
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => void preview(b.id)}>
              {busy && activeBinding === b.id ? 'Fetching…' : 'Preview / Sync'}
            </button>
            <button
              type="button"
              className="btn danger"
              onClick={() => void window.mmg.github.deleteBinding(b.id).then(load)}
            >
              Delete
            </button>
          </div>
        ))}
      </section>

      {previewDone && rows.length === 0 ? (
        <section className="panel">
          <h3 style={{ marginTop: 0 }}>Import preview</h3>
          <div className="empty">
            Nothing to Preview / Sync
            {activeLabel ? (
              <>
                {' '}
                for{' '}
                <code>
                  {activeLabel.owner}/{activeLabel.repo}
                </code>
              </>
            ) : null}
            . This repository has no issues (or none visible with the current credentials).
          </div>
        </section>
      ) : null}

      {rows.length > 0 ? (
        <section className="panel">
          <div className="toolbar">
            <h3 style={{ marginRight: 'auto' }}>Import preview</h3>
            <button type="button" className="btn primary" disabled={busy} onClick={() => void apply()}>
              Apply selected
            </button>
          </div>
          <table className="table">
            <thead>
              <tr>
                <th>#</th>
                <th>Title</th>
                <th>State</th>
                <th>Disposition</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.number}>
                  <td>
                    <a href={r.htmlUrl} target="_blank" rel="noreferrer">
                      {r.number}
                    </a>
                  </td>
                  <td>
                    {r.title}
                    {r.disposition === 'conflict' && r.localTitle ? (
                      <div className="topbar-meta">local: {r.localTitle}</div>
                    ) : null}
                  </td>
                  <td>{r.state}</td>
                  <td>
                    <span className={`badge ${badgeFor(r.disposition)}`}>{r.disposition}</span>
                  </td>
                  <td>
                    {r.disposition === 'linked-unchanged' ? (
                      <span className="topbar-meta">up to date</span>
                    ) : (
                      <select
                        value={actions[r.number] ?? 'keep-local'}
                        onChange={(e) =>
                          setActions((a) => ({ ...a, [r.number]: e.target.value as Action }))
                        }
                      >
                        {r.disposition === 'new' ? (
                          <>
                            <option value="import">Import as task</option>
                            <option value="keep-local">Skip</option>
                          </>
                        ) : (
                          <>
                            <option value="take-remote">Take GitHub version</option>
                            <option value="keep-local">Keep local</option>
                          </>
                        )}
                      </select>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
    </div>
  );
}
