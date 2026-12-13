import { useEffect, useState } from 'react';
import type {
  AuditEventDto,
  IntegrationDto,
  IntegrationProposalDto,
} from '../../../shared/contracts';
import { useAppStore } from '../../state/appStore';
import { asArray, hasMmg } from '../../mmg/api';
import { PageTitle, SectionTitle } from '../../components/PageTitle';
import { flashStatus } from '../../state/statusBar';

export function IntegrationsPage({ embedded = false }: { embedded?: boolean }) {
  const assets = useAppStore((s) => s.assets);
  const refresh = useAppStore((s) => s.refresh);
  const [rows, setRows] = useState<IntegrationDto[]>([]);
  const [audit, setAudit] = useState<AuditEventDto[]>([]);
  const [proposals, setProposals] = useState<IntegrationProposalDto[]>([]);
  const [name, setName] = useState('Flowise local');
  const [kind, setKind] = useState('flowise');
  const [endpointUrl, setEndpointUrl] = useState('http://127.0.0.1:3000/api/v1/prediction/demo');
  const [selectedId, setSelectedId] = useState('');
  const [assetId, setAssetId] = useState('');
  const [importJson, setImportJson] = useState(
    '{\n  "title": "Campaign draft from workflow",\n  "kind": "campaign",\n  "payload": { "channels": ["x", "linkedin"] }\n}',
  );
  const [hermesReview, setHermesReview] = useState(false);
  const [busy, setBusy] = useState(false);

  const reload = async () => {
    if (!hasMmg()) {
      setRows([]);
      setAudit([]);
      setProposals([]);
      return;
    }
    setRows(asArray(await window.mmg.integrations.list()));
    setAudit(asArray(await window.mmg.integrations.audit()));
    setProposals(asArray(await window.mmg.integrations.listProposals()));
  };

  const applyProposal = async (id: string) => {
    const result = await window.mmg.integrations.applyProposal(id);
    flashStatus(result.message);
    await reload();
    await refresh();
  };

  useEffect(() => {
    void reload();
  }, []);

  const save = async () => {
    setBusy(true);
    try {
      const saved = await window.mmg.integrations.save({
        name,
        kind,
        endpointUrl,
        enabled: kind === 'hermes' ? hermesReview : true,
        securityReviewAccepted: kind === 'hermes' ? hermesReview : undefined,
        permissions: ['read_context', 'return_proposal', 'export_package', 'import_result'],
      });
      setSelectedId(saved.id);
      flashStatus(`Registered ${saved.name}`);
      await reload();
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const exportCtx = async () => {
    if (!selectedId) return;
    setBusy(true);
    const result = await window.mmg.integrations.exportContext({
      integrationId: selectedId,
      scope: assetId ? 'asset' : 'global',
      focusId: assetId || undefined,
    });
    setBusy(false);
    flashStatus(result.ok ? `Exported ${result.package.summary.entityCount} entities` : result.message);
    await reload();
  };

  const importResult = async () => {
    if (!selectedId) return;
    setBusy(true);
    try {
      const raw = JSON.parse(importJson) as unknown;
      const result = await window.mmg.integrations.importResult({
        integrationId: selectedId,
        raw,
      });
      flashStatus(result.ok ? `Stored proposal ${result.proposalId}` : result.message);
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      await reload();
    }
  };

  const invoke = async () => {
    if (!selectedId) return;
    setBusy(true);
    const result = await window.mmg.integrations.invoke({
      integrationId: selectedId,
      payload: { note: 'MCC test invoke' },
    });
    setBusy(false);
    flashStatus(result.ok ? 'Invoke succeeded (proposal stored if body matched schema)' : result.message);
    await reload();
  };

  const probeForbidden = async () => {
    if (!selectedId) return;
    const result = await window.mmg.integrations.authorizeTool({
      integrationId: selectedId,
      tool: 'undeclared_shell',
    });
    flashStatus(
      result.ok
        ? 'Unexpected: undeclared tool allowed'
        : `Rejected undeclared tool: ${result.code} — ${result.message}`,
    );
    await reload();
  };

  return (
    <div>
      {embedded ? (
        <h3 title="Registered workflows only. External memory stays non-canonical. Failures stay on this page.">Workflow registrations</h3>
      ) : (
        <PageTitle hint="Registered workflows only. External memory stays non-canonical. Failures stay on this page — core catalogue keeps working.">Integrations</PageTitle>
      )}
      <p className="page-sub">
        These registrations export context and return proposals. They do not publish.
      </p>

      <section className="panel" style={{ marginBottom: 16 }}>
        <h3>Register integration</h3>
        <div className="form-grid">
          <label className="form-field">
            <span>Name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="form-field">
            <span>Kind</span>
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="manual">Manual export/import</option>
              <option value="flowise">Flowise</option>
              <option value="anythingllm">AnythingLLM</option>
              <option value="hermes">Hermes (needs security review)</option>
              <option value="custom_http">Custom HTTP</option>
            </select>
          </label>
          <label className="form-field">
            <span>Endpoint URL</span>
            <input value={endpointUrl} onChange={(e) => setEndpointUrl(e.target.value)} />
          </label>
        </div>
        {kind === 'hermes' ? (
          <label className="form-field" style={{ flexDirection: 'row', alignItems: 'center' }}>
            <input
              type="checkbox"
              checked={hermesReview}
              onChange={(e) => setHermesReview(e.target.checked)}
            />
            <span>Security review accepted for bounded Hermes delegation</span>
          </label>
        ) : null}
        <div className="toolbar" style={{ marginTop: 12, marginBottom: 0 }}>
          <button type="button" className="btn primary" disabled={busy} onClick={() => void save()}>
            Save registration
          </button>
        </div>
      </section>

      <section className="panel" style={{ marginBottom: 16 }}>
        <h3>Registered ({rows.length})</h3>
        <table className="table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Kind</th>
              <th>Enabled</th>
              <th>Endpoint</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{r.name}</td>
                <td>{r.kind}</td>
                <td>{r.enabled ? 'yes' : 'no'}</td>
                <td className="topbar-meta">{r.endpointUrl ?? '—'}</td>
                <td>
                  <div className="toolbar" style={{ marginBottom: 0 }}>
                    <button type="button" className="btn" onClick={() => setSelectedId(r.id)}>
                      Select
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => void window.mmg.integrations.delete(r.id).then(reload)}
                    >
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="panel" style={{ marginBottom: 16 }}>
        <h3>Manual context export / result import</h3>
        <p className="page-sub">Selected: {selectedId || 'none'}</p>
        <div className="form-grid">
          <label className="form-field">
            <span>Asset focus (optional)</span>
            <select value={assetId} onChange={(e) => setAssetId(e.target.value)}>
              <option value="">Global bounded package</option>
              {assets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="toolbar">
          <button type="button" className="btn" disabled={!selectedId || busy} onClick={() => void exportCtx()}>
            Export context package
          </button>
          <button type="button" className="btn" disabled={!selectedId || busy} onClick={() => void invoke()}>
            Invoke registered workflow
          </button>
          <button
            type="button"
            className="btn"
            disabled={!selectedId || busy}
            onClick={() => void probeForbidden()}
          >
            Probe undeclared tool
          </button>
        </div>
        <label className="form-field">
          <span>Import workflow JSON result</span>
          <textarea rows={8} value={importJson} onChange={(e) => setImportJson(e.target.value)} />
        </label>
        <button
          type="button"
          className="btn primary"
          disabled={!selectedId || busy}
          onClick={() => void importResult()}
        >
          Import as proposal
        </button>
      </section>

      <section className="panel" style={{ marginBottom: 16 }}>
        <SectionTitle hint="Workflow results are non-canonical until you apply them here. Summaries write to summary.md; relationships create validated relationship records.">Returned proposals ({proposals.length})</SectionTitle>
        {proposals.length === 0 ? (
          <div className="empty">No integration proposals yet.</div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Title</th>
                <th>Kind</th>
                <th>Status</th>
                <th>Payload</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {proposals.map((p) => (
                <tr key={p.id}>
                  <td>{p.title}</td>
                  <td>{p.kind}</td>
                  <td>
                    <span
                      className={`badge ${
                        p.status === 'applied'
                          ? 'success'
                          : p.status === 'rejected'
                            ? 'danger'
                            : 'warning'
                      }`}
                    >
                      {p.status}
                    </span>
                  </td>
                  <td>
                    <pre className="search-pre">{JSON.stringify(p.payload, null, 2)}</pre>
                  </td>
                  <td>
                    {p.status !== 'applied' ? (
                      <div className="toolbar" style={{ marginBottom: 0 }}>
                        <button type="button" className="btn primary" onClick={() => void applyProposal(p.id)}>
                          Apply
                        </button>
                        <button
                          type="button"
                          className="btn"
                          onClick={() =>
                            void window.mmg.integrations.setProposalStatus(p.id, 'rejected').then(reload)
                          }
                        >
                          Reject
                        </button>
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="panel">
        <h3>Audit log</h3>
        <table className="table">
          <thead>
            <tr>
              <th>When</th>
              <th>Action</th>
              <th>Ok</th>
              <th>Detail</th>
            </tr>
          </thead>
          <tbody>
            {audit.slice(0, 30).map((e) => (
              <tr key={e.id}>
                <td>{e.at.slice(0, 19)}</td>
                <td>{e.action}</td>
                <td>
                  <span className={`badge ${e.ok ? 'success' : 'danger'}`}>{e.ok ? 'ok' : 'fail'}</span>
                </td>
                <td className="topbar-meta">{e.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
