import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Pencil, Plus, Trash2 } from 'lucide-react';
import type { AiConnection, AiConnectionProvider, AppSettings } from '../../../shared/contracts';
import {
  AI_CONNECTION_PROVIDERS,
  connectionLabel,
  createDefaultConnection,
  normalizeAiConnectionsSettings,
  providerMeta,
} from '../../../shared/aiConnections';
import { hasMmg } from '../../mmg/api';
import { ModalBackdrop, blockedDismissMessage } from '../../components/ModalBackdrop';
import { SectionTitle } from '../../components/PageTitle';
import { flashStatus } from '../../state/statusBar';

type ConnStatus = 'online' | 'offline' | 'unknown';

type Props = {
  settings: AppSettings;
  backendMissing: boolean;
  patch: (next: Partial<AppSettings>) => Promise<void>;
};

type DialogMode = { kind: 'create' } | { kind: 'edit'; id: string };

function connectionSnapshot(c: AiConnection): string {
  return JSON.stringify({
    name: c.name,
    provider: c.provider,
    baseUrl: c.baseUrl,
    model: c.model,
    apiKey: c.apiKey,
  });
}

export function AiConnectionManager({ settings, backendMissing, patch }: Props) {
  const normalized = normalizeAiConnectionsSettings(settings);
  const connections = normalized.aiConnections;
  const activeId = normalized.aiActiveConnectionId;

  const [dialog, setDialog] = useState<DialogMode | null>(null);
  const [draft, setDraft] = useState<AiConnection | null>(null);
  const [baseline, setBaseline] = useState<AiConnection | null>(null);
  const [activeStatus, setActiveStatus] = useState<ConnStatus>('unknown');
  const [draftStatus, setDraftStatus] = useState<ConnStatus>('unknown');
  const [testing, setTesting] = useState(false);
  const [discoveredModels, setDiscoveredModels] = useState<string[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const modelsRequestId = useRef(0);

  const activeConnection = connections.find((c) => c.id === activeId) ?? connections[0] ?? null;

  const persistConnections = useCallback(
    async (nextConnections: AiConnection[], nextActiveId?: string | null) => {
      const active =
        nextActiveId !== undefined
          ? nextActiveId
          : nextConnections.some((c) => c.id === activeId)
            ? activeId
            : (nextConnections[0]?.id ?? null);
      await patch({ aiConnections: nextConnections, aiActiveConnectionId: active });
    },
    [patch, activeId],
  );

  const openCreate = () => {
    const created = createDefaultConnection({ provider: 'lm_studio' });
    setDialog({ kind: 'create' });
    setDraft(created);
    setBaseline(created);
    setDiscoveredModels([]);
    setModelsError(null);
    setDraftStatus('unknown');
  };

  const openEdit = (id: string) => {
    const existing = connections.find((c) => c.id === id);
    if (!existing) return;
    setDialog({ kind: 'edit', id });
    setDraft({ ...existing });
    setBaseline({ ...existing });
    setDiscoveredModels(existing.model ? [existing.model] : []);
    setModelsError(null);
    setDraftStatus('unknown');
  };

  const closeDialog = () => {
    setDialog(null);
    setDraft(null);
    setBaseline(null);
    setDiscoveredModels([]);
    setModelsError(null);
    setTesting(false);
    setModelsLoading(false);
    setDraftStatus('unknown');
  };

  const dialogDirty =
    Boolean(draft && baseline) && connectionSnapshot(draft!) !== connectionSnapshot(baseline!);

  const refreshModels = useCallback(
    async (
      conn: AiConnection,
      opts?: { autoPickModel?: boolean },
    ): Promise<'online' | 'offline'> => {
      if (!hasMmg()) {
        setDraftStatus('offline');
        return 'offline';
      }
      const requestId = ++modelsRequestId.current;
      setModelsLoading(true);
      setModelsError(null);
      try {
        const result = await window.mmg.ai.listModels({
          baseUrl: conn.baseUrl,
          apiKey: conn.apiKey,
        });
        if (requestId !== modelsRequestId.current) return 'offline';
        if (!result.ok) {
          setDiscoveredModels([]);
          setModelsError(result.message);
          setDraftStatus('offline');
          return 'offline';
        }
        setDiscoveredModels(result.models);
        setModelsError(null);
        setDraftStatus('online');
        if (opts?.autoPickModel && !conn.model.trim() && result.models.length > 0) {
          setDraft((prev) => (prev && prev.id === conn.id ? { ...prev, model: result.models[0]! } : prev));
        }
        return 'online';
      } catch (e) {
        if (requestId !== modelsRequestId.current) return 'offline';
        setDiscoveredModels([]);
        setModelsError(e instanceof Error ? e.message : String(e));
        setDraftStatus('offline');
        return 'offline';
      } finally {
        if (requestId === modelsRequestId.current) setModelsLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!draft || !dialog) return;
    void refreshModels(draft, { autoPickModel: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- probe when dialog endpoint identity changes
  }, [dialog?.kind, draft?.id, draft?.baseUrl, draft?.apiKey]);

  /** Header Online/Offline reflects the active connection (not the dialog draft). */
  useEffect(() => {
    if (!activeConnection || backendMissing || !settings.aiEnabled) {
      setActiveStatus('offline');
      return;
    }
    void (async () => {
      if (!hasMmg()) {
        setActiveStatus('offline');
        return;
      }
      try {
        const result = await window.mmg.ai.listModels({
          baseUrl: activeConnection.baseUrl,
          apiKey: activeConnection.apiKey,
        });
        setActiveStatus(result.ok ? 'online' : 'offline');
      } catch {
        setActiveStatus('offline');
      }
    })();
  }, [
    activeConnection?.id,
    activeConnection?.baseUrl,
    activeConnection?.apiKey,
    settings.aiEnabled,
    backendMissing,
  ]);

  const testDraft = async () => {
    if (!draft || backendMissing) return;
    setTesting(true);
    try {
      const status = await refreshModels(draft);
      flashStatus(
        status === 'online' ? 'Connection online.' : 'Connection offline.',
        status === 'online' ? 'success' : 'error',
      );
    } finally {
      setTesting(false);
    }
  };

  const saveDialog = async () => {
    if (!draft || !dialog) return;
    const name = draft.name.trim() || providerMeta(draft.provider).label;
    const cleaned: AiConnection = { ...draft, name };
    if (dialog.kind === 'create') {
      const next = [...connections, cleaned];
      await persistConnections(next, activeId ?? cleaned.id);
      flashStatus(`Added ${cleaned.name}.`);
    } else {
      const next = connections.map((c) => (c.id === cleaned.id ? cleaned : c));
      await persistConnections(next);
      flashStatus('Connection saved.');
    }
    closeDialog();
  };

  const removeConnection = async (id: string) => {
    if (connections.length <= 1) {
      flashStatus('Keep at least one connection, or disable AI assistance.', 'warning');
      return;
    }
    const target = connections.find((c) => c.id === id);
    const next = connections.filter((c) => c.id !== id);
    const nextActive = activeId === id ? (next[0]?.id ?? null) : activeId;
    await persistConnections(next, nextActive);
    flashStatus(`Removed ${target ? connectionLabel(target) : 'connection'}.`);
  };

  const setActive = async (id: string) => {
    if (id === activeId) return;
    await patch({ aiActiveConnectionId: id });
    flashStatus('Active connection updated.');
  };

  const modelOptions = useMemo(() => {
    if (!draft) return [];
    if (draft.model && !discoveredModels.includes(draft.model)) {
      return [draft.model, ...discoveredModels];
    }
    return discoveredModels;
  }, [draft, discoveredModels]);

  const headerStatus =
    !settings.aiEnabled || activeStatus !== 'online' ? 'Offline' : 'Online';
  const headerStatusClass =
    !settings.aiEnabled || activeStatus !== 'online' ? 'is-offline' : 'is-online';

  return (
    <section className="panel panel-titled" style={{ marginBottom: 16 }}>
      <div className="panel-titlebar">
        <SectionTitle
          hint="Save multiple OpenAI-compatible endpoints (OpenAI, Gemini, OpenRouter, LM Studio, custom). Switch the active one without losing the others. Keys stay in app userData only."
          style={{ marginBottom: 0 }}
        >
          AI Connection Manager
        </SectionTitle>
        <span
          className={`ai-conn-status ${headerStatusClass}`}
          title={
            !settings.aiEnabled
              ? 'AI assistance is disabled'
              : activeStatus === 'online'
                ? 'Active endpoint responded'
                : 'Cannot reach the active endpoint'
          }
        >
          <span className="ai-conn-dot" aria-hidden />
          {headerStatus}
        </span>
      </div>

      <div className="panel-titled-body" data-pasd-target="settings.ai.providers">
        <div className="toolbar" style={{ marginBottom: 12, alignItems: 'center' }}>
          <label className="form-field" style={{ flexDirection: 'row', alignItems: 'center', margin: 0 }}>
            <input
              type="checkbox"
              checked={settings.aiEnabled}
              disabled={backendMissing}
              onChange={(e) => void patch({ aiEnabled: e.target.checked })}
            />
            <span>Enable AI assistance</span>
          </label>
          <label className="form-field" style={{ margin: 0, minWidth: 160 }} title="Optional model override for Jarvis owner dialog">
            <span className="muted">Jarvis model</span>
            <input
              type="text"
              value={settings.jarvisModel ?? ''}
              disabled={backendMissing}
              placeholder="(active connection)"
              aria-label="Jarvis model override"
              onChange={(e) => void patch({ jarvisModel: e.target.value })}
            />
          </label>
          <label className="form-field" style={{ margin: 0, minWidth: 180 }} title="Optional connection for Jarvis; empty uses the active connection">
            <span className="muted">Jarvis connection</span>
            <select
              value={settings.jarvisConnectionId ?? ''}
              disabled={backendMissing || connections.length === 0}
              aria-label="Jarvis connection override"
              onChange={(e) =>
                void patch({ jarvisConnectionId: e.target.value.trim() ? e.target.value : null })
              }
            >
              <option value="">Active connection</option>
              {connections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name || c.id}
                </option>
              ))}
            </select>
          </label>
          <div className="toolbar icon-action-group" style={{ marginBottom: 0, marginLeft: 'auto' }}>
            <button
              type="button"
              className="btn icon success"
              title="Add connection"
              aria-label="Add connection"
              disabled={backendMissing}
              onClick={openCreate}
            >
              <Plus size={16} strokeWidth={2.25} aria-hidden />
            </button>
          </div>
        </div>

        {connections.length === 0 ? (
          <div className="empty" style={{ margin: 0 }}>
            No connections yet. Use + to add one.
          </div>
        ) : (
          <table className="table" style={{ marginTop: 0 }}>
            <thead>
              <tr>
                <th>Name</th>
                <th>Provider</th>
                <th>Base URL</th>
                <th>Model</th>
                <th>Status</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {connections.map((c) => {
                const isActive = c.id === activeId;
                return (
                  <tr key={c.id} className={isActive ? 'ai-conn-row-active' : undefined}>
                    <td>{connectionLabel(c)}</td>
                    <td>{providerMeta(c.provider).label}</td>
                    <td>
                      <code className="ai-conn-url" title={c.baseUrl}>
                        {c.baseUrl || '—'}
                      </code>
                    </td>
                    <td>{c.model || '—'}</td>
                    <td>{isActive ? <span className="badge success">Active</span> : '—'}</td>
                    <td>
                      <div className="toolbar icon-action-group" style={{ marginBottom: 0 }}>
                        <button
                          type="button"
                          className="btn icon"
                          title="Edit"
                          aria-label="Edit"
                          disabled={backendMissing}
                          onClick={() => openEdit(c.id)}
                        >
                          <Pencil size={15} strokeWidth={1.75} aria-hidden />
                        </button>
                        <button
                          type="button"
                          className="btn icon"
                          title={isActive ? 'Already active' : 'Set Active'}
                          aria-label={isActive ? 'Already active' : 'Set Active'}
                          disabled={backendMissing || isActive}
                          onClick={() => void setActive(c.id)}
                        >
                          <CheckCircle2 size={15} strokeWidth={1.75} aria-hidden />
                        </button>
                        <button
                          type="button"
                          className="btn icon danger"
                          title="Remove"
                          aria-label="Remove"
                          disabled={backendMissing || connections.length <= 1}
                          onClick={() => void removeConnection(c.id)}
                        >
                          <Trash2 size={15} strokeWidth={1.75} aria-hidden />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {dialog && draft ? (
        <ModalBackdrop
          onClose={closeDialog}
          allowBackdropDismiss={!dialogDirty}
          onBlockedDismiss={() => flashStatus(blockedDismissMessage(), 'warning')}
        >
          <div
            className="modal-dialog ai-conn-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ai-conn-dialog-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="page-header-row" style={{ marginBottom: 16 }}>
              <h2 id="ai-conn-dialog-title" className="page-title" style={{ marginBottom: 0, fontSize: 18 }}>
                {dialog.kind === 'create' ? 'Add connection' : 'Edit connection'}
              </h2>
              <span
                className={`ai-conn-status${draftStatus === 'online' ? ' is-online' : ' is-offline'}`}
                title={draftStatus === 'online' ? 'Endpoint responded' : 'Cannot reach this endpoint'}
              >
                <span className="ai-conn-dot" aria-hidden />
                {draftStatus === 'online' ? 'Online' : 'Offline'}
              </span>
            </div>

            <div className="form-grid">
              <label className="form-field">
                <span>Name</span>
                <input
                  value={draft.name}
                  disabled={backendMissing}
                  autoFocus
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
              </label>
              <label className="form-field">
                <span>Provider</span>
                <select
                  value={draft.provider}
                  disabled={backendMissing}
                  onChange={(e) => {
                    const provider = e.target.value as AiConnectionProvider;
                    const meta = providerMeta(provider);
                    setDraft({
                      ...draft,
                      provider,
                      baseUrl: meta.defaultBaseUrl,
                      name:
                        !draft.name.trim() || draft.name.trim() === providerMeta(draft.provider).label
                          ? meta.label
                          : draft.name,
                    });
                  }}
                >
                  {AI_CONNECTION_PROVIDERS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="form-field">
                <span>Base URL</span>
                <input
                  value={draft.baseUrl}
                  disabled={backendMissing}
                  spellCheck={false}
                  onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
                />
              </label>
              <label className="form-field">
                <span>Model</span>
                <div className="path-field-row">
                  <select
                    value={draft.model}
                    disabled={backendMissing || modelsLoading || modelOptions.length === 0}
                    onChange={(e) => setDraft({ ...draft, model: e.target.value })}
                  >
                    {modelOptions.length === 0 ? (
                      <option value={draft.model || ''}>
                        {modelsLoading ? 'Discovering models…' : 'No models discovered'}
                      </option>
                    ) : (
                      modelOptions.map((id) => (
                        <option key={id} value={id}>
                          {id}
                        </option>
                      ))
                    )}
                  </select>
                  <button
                    type="button"
                    className="btn"
                    disabled={backendMissing || modelsLoading}
                    title="Refresh model list from this endpoint"
                    onClick={() => void refreshModels(draft)}
                  >
                    {modelsLoading ? '…' : 'Refresh'}
                  </button>
                </div>
                {modelsError ? <span className="field-hint field-hint-error">{modelsError}</span> : null}
                {!modelsError && discoveredModels.length > 0 ? (
                  <span className="field-hint">
                    {discoveredModels.length} model{discoveredModels.length === 1 ? '' : 's'} from endpoint
                  </span>
                ) : null}
              </label>
              <label className="form-field">
                <span>API key (optional, stored in userData only)</span>
                <input
                  type="password"
                  value={draft.apiKey}
                  disabled={backendMissing}
                  onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
                />
              </label>
            </div>

            <div className="toolbar" style={{ marginTop: 16, marginBottom: 0 }}>
              <button
                type="button"
                className="btn"
                disabled={backendMissing || testing || modelsLoading}
                onClick={() => void testDraft()}
              >
                {testing || modelsLoading ? 'Testing…' : 'Test'}
              </button>
              <button type="button" className="btn" disabled={backendMissing} onClick={closeDialog}>
                Cancel
              </button>
              <button
                type="button"
                className="btn primary"
                disabled={backendMissing || !draft.baseUrl.trim()}
                onClick={() => void saveDialog()}
              >
                {dialog.kind === 'create' ? 'Add' : 'Save'}
              </button>
            </div>
          </div>
        </ModalBackdrop>
      ) : null}
    </section>
  );
}
