import { useEffect, useState } from 'react';
import type { ImportProposalDto, ImportSessionDto } from '../../../shared/contracts';
import { asArray, hasMmg, subscribeDataChanged } from '../../mmg/api';
import { PageTitle } from '../../components/PageTitle';
import { useAppStore } from '../../state/appStore';
import { flashStatus } from '../../state/statusBar';
export function ImportPage() {
  const ips = useAppStore((s) => s.ips);
  const assets = useAppStore((s) => s.assets);
  const refresh = useAppStore((s) => s.refresh);
  const [session, setSession] = useState<ImportSessionDto | null>(null);
  const [sessions, setSessions] = useState<ImportSessionDto[]>([]);
  const [busy, setBusy] = useState(false);
  const [gitIpId, setGitIpId] = useState('');
  const [gitAssetId, setGitAssetId] = useState('');

  const reloadList = async () => {
    if (!hasMmg()) {
      setSessions([]);
      return;
    }
    setSessions(asArray<ImportSessionDto>(await window.mmg.import.listSessions()));
  };

  useEffect(() => {
    void reloadList();
    return subscribeDataChanged(() => void reloadList());
  }, []);
  const scanFolder = async (folderPath?: string) => {
    if (!hasMmg()) {
      flashStatus('Backend unavailable — restart the desktop app.');
      return;
    }
    setBusy(true);
    try {
      const next = await window.mmg.import.scanFolder(folderPath);
      setSession(next);
      await reloadList();
      flashStatus(`Scan complete — ${next.proposals.length} proposals awaiting review.`);
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const scanGit = async () => {
    setBusy(true);
    try {
      const ip = ips.find((i) => i.id === gitIpId) ?? ips[0];
      if (!ip && !gitAssetId) {
        flashStatus('Select an IP (or asset) before git reference import.');
        setBusy(false);
        return;
      }
      const next = await window.mmg.import.scanGit(undefined, {
        assetId: gitAssetId || undefined,
        ipId: gitAssetId ? undefined : ip?.id,
        ipSlug: ip ? ip.path.split('/')[1] : undefined,
      });
      setSession(next);
      await reloadList();
      flashStatus(`Git reference scan complete — ${next.proposals.length} proposals.`);
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const setState = async (proposalId: string, reviewState: string) => {
    if (!session) return;
    try {
      const next = await window.mmg.import.setProposalState(session.id, proposalId, reviewState);
      setSession(next);
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    }
  };

  const commit = async (partial?: boolean) => {
    if (!session) return;
    setBusy(true);
    try {
      const ids = partial
        ? session.proposals.filter((p) => p.reviewState === 'approved').map((p) => p.id)
        : undefined;
      if (!partial) {
        for (const p of session.proposals) {
          if (p.reviewState === 'pending') {
            await window.mmg.import.setProposalState(session.id, p.id, 'approved');
          }
        }
      }
      const next = await window.mmg.import.commit(session.id, ids);
      setSession(next);
      await reloadList();
      await refresh();
      const report = next.report;
      flashStatus(
        report
          ? `Import ${next.status}: created ${report.created}, duplicates skipped ${report.skippedDuplicate}, failed ${report.failed}.`
          : `Import ${next.status}`,
      );
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (!session) return;
    const next = await window.mmg.import.cancel(session.id);
    setSession(next);
    await reloadList();
    flashStatus('Import session cancelled — no further commits.');
  };

  return (
    <div>
      <PageTitle hint="Discover local folders or git remotes, review proposals and duplicates, then commit explicitly. Sources are never copied unless you approve a managed action.">Import & Onboarding</PageTitle>

      <section className="panel" style={{ marginBottom: 16 }}>
        <h3>Start scan</h3>
        <div className="toolbar">
          <button type="button" className="btn primary" disabled={busy} onClick={() => void scanFolder()}>
            Scan local folder…
          </button>
        </div>

        <div className="form-grid" style={{ marginTop: 12 }}>
          <label className="form-field">
            <span>Target IP (git import)</span>
            <select value={gitIpId} onChange={(e) => setGitIpId(e.target.value)}>
              <option value="">First IP</option>
              {ips.map((ip) => (
                <option key={ip.id} value={ip.id}>
                  {ip.title}
                </option>
              ))}
            </select>
          </label>
          <label className="form-field">
            <span>Existing asset (optional)</span>
            <select value={gitAssetId} onChange={(e) => setGitAssetId(e.target.value)}>
              <option value="">Create new asset</option>
              {assets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="toolbar" style={{ marginTop: 12, marginBottom: 0 }}>
          <button type="button" className="btn" disabled={busy} onClick={() => void scanGit()}>
            Scan git repo by reference…
          </button>
        </div>
      </section>

      {session ? (
        <section className="panel" style={{ marginBottom: 16 }}>
          <h3>
            Session {session.id} · {session.status} · {session.importerType}
          </h3>
          <p className="page-sub">Sources: {session.sourceLocations.join(', ')}</p>
          {session.findings.length > 0 ? (
            <ul>
              {session.findings.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          ) : null}

          <table className="table">
            <thead>
              <tr>
                <th>Action</th>
                <th>Title</th>
                <th>Confidence</th>
                <th>State</th>
                <th>Duplicates</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {session.proposals.map((p) => (
                <ProposalRow key={p.id} proposal={p} onState={(s) => void setState(p.id, s)} />
              ))}
            </tbody>
          </table>

          <div className="toolbar" style={{ marginTop: 12, marginBottom: 0 }}>
            <button
              type="button"
              className="btn primary"
              disabled={busy || session.status === 'cancelled'}
              onClick={() => void commit(false)}
            >
              Approve pending & commit
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy || session.status === 'cancelled'}
              onClick={() => void commit(true)}
            >
              Partial commit (approved only)
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy || session.status === 'cancelled'}
              onClick={() => void cancel()}
            >
              Cancel session
            </button>
          </div>

          {session.report ? (
            <div style={{ marginTop: 16 }}>
              <h3>Import report</h3>
              <ul>
                <li>Created: {session.report.created}</li>
                <li>Duplicates skipped: {session.report.skippedDuplicate}</li>
                <li>Rejected: {session.report.rejected}</li>
                <li>Deferred: {session.report.deferred}</li>
                <li>Failed: {session.report.failed}</li>
              </ul>
              <ul>
                {session.report.messages.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="panel">
        <h3>Resumable sessions ({sessions.length})</h3>
        {sessions.length === 0 ? (
          <div className="empty">No prior import sessions in userData.</div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Started</th>
                <th>Type</th>
                <th>Status</th>
                <th>Proposals</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {sessions.map((s) => (
                <tr key={s.id}>
                  <td>{s.startedAt.slice(0, 19)}</td>
                  <td>{s.importerType}</td>
                  <td>{s.status}</td>
                  <td>{s.proposals.length}</td>
                  <td>
                    <button type="button" className="btn" onClick={() => setSession(s)}>
                      Resume
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

function ProposalRow({
  proposal,
  onState,
}: {
  proposal: ImportProposalDto;
  onState: (state: string) => void;
}) {
  return (
    <tr>
      <td>{proposal.action}</td>
      <td>
        <div>{proposal.title}</div>
        <div className="topbar-meta">{proposal.evidence.slice(0, 2).join(' · ')}</div>
      </td>
      <td>{proposal.confidence}</td>
      <td>
        <span
          className={`badge ${
            proposal.reviewState === 'duplicate_blocked'
              ? 'danger'
              : proposal.reviewState === 'approved'
                ? 'success'
                : 'warning'
          }`}
        >
          {proposal.reviewState}
        </span>
      </td>
      <td className="topbar-meta">
        {proposal.duplicates.length === 0
          ? '—'
          : proposal.duplicates.map((d) => `${d.signal}:${d.entityId}`).join('; ')}
      </td>
      <td>
        <div className="toolbar" style={{ marginBottom: 0 }}>
          <button
            type="button"
            className="btn"
            disabled={proposal.reviewState === 'duplicate_blocked'}
            onClick={() => onState('approved')}
          >
            Approve
          </button>
          <button type="button" className="btn" onClick={() => onState('rejected')}>
            Reject
          </button>
          <button type="button" className="btn" onClick={() => onState('deferred')}>
            Defer
          </button>
        </div>
      </td>
    </tr>
  );
}
