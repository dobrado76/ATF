import { useEffect, useMemo, useRef, useState } from 'react';
import { Brain, Cpu, KeyRound, Sparkles } from 'lucide-react';
import type { AiDisclosureDto, AiProposalDto, AppSettings } from '../../../shared/contracts';
import { normalizeAiConnectionsSettings } from '../../../shared/aiConnections';
import { asArray, FALLBACK_SETTINGS, hasMmg } from '../../mmg/api';
import { PageTitle, SectionTitle } from '../../components/PageTitle';
import { usePersistedTab } from '../../hooks/useModuleMemory';
import { ModelIntelligencePanel } from './ModelIntelligencePanel';
import { AiConnectionManager } from '../settings/AiConnectionManager';
import { ProviderReadinessPanel } from '../settings/ProviderReadinessPanel';
import { JevSettingsPanel } from '../settings/JevSettingsPanel';
import { ContextSeedsPanel } from '../settings/ContextSeedsPanel';
import { formatLabel } from '../../lib/formatLabel';
import { useAppStore } from '../../state/appStore';
import { flashStatus } from '../../state/statusBar';

const AI_SECTION_TABS = ['models', 'providers', 'intelligence', 'tasks'] as const;
type AiSectionTab = (typeof AI_SECTION_TABS)[number];

const TASKS = [
  { id: 'add_new_asset', label: 'Add New Asset' },
  { id: 'summarise_asset', label: 'Summarise asset' },
  { id: 'suggest_tags', label: 'Suggest tags' },
  { id: 'propose_relationships', label: 'Propose relationships' },
  { id: 'explain_coverage_gaps', label: 'Explain coverage gaps' },
] as const;

const TASK_LABEL: Record<string, string> = Object.fromEntries(TASKS.map((t) => [t.id, t.label]));

/** While offline (or AI disabled), probe often so coming online is noticed quickly. */
const AI_PING_OFFLINE_MS = 5_000;
/** Once online, probe rarely — disconnects are uncommon and less urgent. */
const AI_PING_ONLINE_MS = 5 * 60_000;

type AiConnection = 'online' | 'offline';

function statusBadgeClass(status: string): string {
  if (status === 'approved' || status === 'applied') return 'success';
  if (status === 'rejected') return 'danger';
  return 'warning';
}

function filePathsFromDrop(files: FileList | null): string[] {
  if (!files?.length) return [];
  const paths: string[] = [];
  for (const file of Array.from(files)) {
    const p = (file as File & { path?: string }).path;
    if (typeof p === 'string' && p.trim()) paths.push(p.trim());
  }
  return paths;
}

export function AiPage() {
  const [sectionTab, setSectionTab] = usePersistedTab<AiSectionTab>(
    'ai',
    'sectionTab',
    AI_SECTION_TABS,
    'models',
  );
  const assets = useAppStore((s) => s.assets);
  const ips = useAppStore((s) => s.ips);
  const refresh = useAppStore((s) => s.refresh);
  const [settings, setSettings] = useState<AppSettings>(FALLBACK_SETTINGS);
  const [backendMissing, setBackendMissing] = useState(false);
  const [assetId, setAssetId] = useState('');
  const [ipId, setIpId] = useState('');
  const [task, setTask] = useState<(typeof TASKS)[number]['id']>('add_new_asset');
  const [sourcePaths, setSourcePaths] = useState<string[]>([]);
  const [dropActive, setDropActive] = useState(false);
  const [disclosure, setDisclosure] = useState<AiDisclosureDto | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [proposals, setProposals] = useState<AiProposalDto[]>([]);
  const [busy, setBusy] = useState(false);
  const [aiEnabled, setAiEnabled] = useState(false);
  const [connection, setConnection] = useState<AiConnection>('offline');
  const pingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isAddNew = task === 'add_new_asset';

  const assetTitleById = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of assets) map.set(a.id, a.title || a.id);
    for (const ip of ips) map.set(ip.id, ip.title || ip.id);
    return map;
  }, [assets, ips]);

  const focusId = isAddNew ? ipId : assetId;

  const patchSettings = async (next: Partial<AppSettings>) => {
    if (!hasMmg()) {
      flashStatus('Backend unavailable — restart the desktop app.');
      return;
    }
    const updated = normalizeAiConnectionsSettings(await window.mmg.settings.set(next)) as AppSettings;
    setSettings(updated);
    setAiEnabled(updated.aiEnabled);
    flashStatus('AI settings saved.', 'success');
  };

  const reload = async () => {
    if (!hasMmg()) {
      setBackendMissing(true);
      setProposals([]);
      setAiEnabled(false);
      setSettings(FALLBACK_SETTINGS);
      return;
    }
    setProposals(asArray(await window.mmg.ai.listProposals()));
    const loaded = normalizeAiConnectionsSettings(await window.mmg.settings.get()) as AppSettings;
    setSettings(loaded);
    setAiEnabled(loaded.aiEnabled);
  };

  useEffect(() => {
    void reload();
  }, []);

  useEffect(() => {
    let cancelled = false;

    const clearPing = () => {
      if (pingTimerRef.current != null) {
        clearTimeout(pingTimerRef.current);
        pingTimerRef.current = null;
      }
    };

    const schedule = (ms: number) => {
      clearPing();
      pingTimerRef.current = setTimeout(() => {
        void tick();
      }, ms);
    };

    const tick = async () => {
      if (cancelled) return;
      if (!hasMmg()) {
        setAiEnabled(false);
        setConnection('offline');
        schedule(AI_PING_OFFLINE_MS);
        return;
      }
      try {
        const settings = await window.mmg.settings.get();
        if (cancelled) return;
        setAiEnabled(settings.aiEnabled);
        if (!settings.aiEnabled) {
          setConnection('offline');
          schedule(AI_PING_OFFLINE_MS);
          return;
        }
        const result = await window.mmg.ai.listModels();
        if (cancelled) return;
        const online = Boolean(result.ok);
        setConnection(online ? 'online' : 'offline');
        schedule(online ? AI_PING_ONLINE_MS : AI_PING_OFFLINE_MS);
      } catch {
        if (cancelled) return;
        setConnection('offline');
        schedule(AI_PING_OFFLINE_MS);
      }
    };

    void tick();
    return () => {
      cancelled = true;
      clearPing();
    };
  }, []);

  useEffect(() => {
    if (!hasMmg() || !focusId) {
      setDisclosure(null);
      return;
    }
    void window.mmg.ai
      .describeDisclosure({
        scope: isAddNew ? 'ip' : 'asset',
        focusId,
        sourcePaths: isAddNew ? sourcePaths : undefined,
      })
      .then(setDisclosure)
      .catch((err: unknown) => flashStatus(err instanceof Error ? err.message : String(err)));
    setAccepted(false);
  }, [focusId, isAddNew, sourcePaths]);

  const addPaths = (paths: string[]) => {
    if (paths.length === 0) {
      flashStatus('Could not read file paths — use Browse Files in the desktop app.');
      return;
    }
    setSourcePaths((prev) => [...new Set([...prev, ...paths])]);
  };

  const browseFiles = async () => {
    if (!hasMmg()) return;
    const picked = await window.mmg.shell.pickFiles({ title: 'Select files to inspect for a new asset' });
    if (picked.length) addPaths(picked);
  };

  const browseFolder = async () => {
    if (!hasMmg()) return;
    const picked = await window.mmg.shell.pickDirectory({ title: 'Select a folder to inspect' });
    if (picked) addPaths([picked]);
  };

  const run = async () => {
    if (isAddNew) {
      if (!ipId) {
        flashStatus('Select an IP class for the new asset.');
        return;
      }
      if (sourcePaths.length === 0) {
        flashStatus('Add at least one file or folder to inspect.');
        return;
      }
    } else if (!assetId) {
      flashStatus('Select an asset first.');
      return;
    }

    setBusy(true);
    try {
      const result = await window.mmg.ai.runTask({
        task,
        entityId: focusId,
        scope: isAddNew ? 'ip' : 'asset',
        disclosureAccepted: accepted || !disclosure?.sentExternally,
        sourcePaths: isAddNew ? sourcePaths : undefined,
      });
      if (!result.ok) {
        flashStatus(`${result.code}: ${result.message}`);
      } else {
        flashStatus('Proposal created — review it below before applying.');
        if (isAddNew) setSourcePaths([]);
        await reload();
      }
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const pendingCount = proposals.filter((p) => p.status === 'pending').length;
  const canRun =
    aiEnabled &&
    connection === 'online' &&
    !busy &&
    Boolean(focusId) &&
    (!disclosure?.sentExternally || accepted) &&
    (!isAddNew || sourcePaths.length > 0);

  return (
    <div className="kf-root">
      <div className="page-header-row">
        <PageTitle
          hint="Centralized AI hub: Models & Adaptive Routing, Providers & API Keys, JEV & Context Seeds, and bounded AI Tasks & Proposals."
          style={{ marginBottom: 0 }}
        >
          AI Control Center
        </PageTitle>
        <span
          className={`ai-conn-status${connection === 'online' ? ' is-online' : ' is-offline'}`}
          title={
            !aiEnabled
              ? 'AI assistance is disabled — enable it under Providers & API Keys'
              : connection === 'online'
                ? 'AI endpoint responded'
                : 'Cannot reach the configured AI endpoint'
          }
        >
          <span className="ai-conn-dot" aria-hidden />
          {connection === 'online' ? 'Online' : 'Offline'}
        </span>
      </div>

      <nav className="kf-subnav" role="tablist" aria-label="AI sections">
        <button
          type="button"
          role="tab"
          aria-selected={sectionTab === 'models'}
          className={sectionTab === 'models' ? 'is-active' : ''}
          data-testid="ai-tab-models"
          onClick={() => setSectionTab('models')}
        >
          <Cpu size={14} />
          <span>Models &amp; Routing</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sectionTab === 'providers'}
          className={sectionTab === 'providers' ? 'is-active' : ''}
          data-testid="ai-tab-providers"
          onClick={() => setSectionTab('providers')}
        >
          <KeyRound size={14} />
          <span>Providers &amp; API Keys</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sectionTab === 'intelligence'}
          className={sectionTab === 'intelligence' ? 'is-active' : ''}
          data-testid="ai-tab-intelligence"
          onClick={() => setSectionTab('intelligence')}
        >
          <Brain size={14} />
          <span>Intelligence &amp; Context</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sectionTab === 'tasks'}
          className={sectionTab === 'tasks' ? 'is-active' : ''}
          data-testid="ai-tab-tasks"
          onClick={() => setSectionTab('tasks')}
        >
          <Sparkles size={14} />
          <span>
            Tasks &amp; Proposals
            {pendingCount > 0 ? ` (${pendingCount})` : ''}
          </span>
        </button>
      </nav>

      {!aiEnabled && sectionTab !== 'providers' ? (
        <div className="fixture-banner">
          AI is currently disabled. Open <strong>Providers &amp; API Keys</strong> to enable AI and configure your connections.
        </div>
      ) : null}

      {sectionTab === 'models' ? (
        <ModelIntelligencePanel />
      ) : null}

      {sectionTab === 'providers' ? (
        <div className="kf-section" data-testid="ai-section-providers">
          <AiConnectionManager
            settings={settings}
            backendMissing={backendMissing}
            patch={patchSettings}
          />
          <ProviderReadinessPanel />
        </div>
      ) : null}

      {sectionTab === 'intelligence' ? (
        <div className="kf-section" data-testid="ai-section-intelligence">
          <JevSettingsPanel />
          <ContextSeedsPanel disabled={backendMissing} />
        </div>
      ) : null}

      {sectionTab === 'tasks' ? (
        <div className="kf-section" data-testid="ai-section-tasks">
      <section className="panel" style={{ marginBottom: 16 }}>
        <SectionTitle hint="Pick a task, provide context (and source files for Add New Asset), review disclosure, then run. Nothing is written to the library until you apply a proposal.">
          Run bounded task
        </SectionTitle>
        <div className="form-grid">
          <label className="form-field">
            <span>Task</span>
            <select
              value={task}
              onChange={(e) => {
                setTask(e.target.value as (typeof TASKS)[number]['id']);
                setAccepted(false);
              }}
            >
              {TASKS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
          {isAddNew ? (
            <label className="form-field">
              <span>IP class</span>
              <select value={ipId} onChange={(e) => setIpId(e.target.value)}>
                <option value="">Select IP class</option>
                {ips.map((ip) => (
                  <option key={ip.id} value={ip.id}>
                    {ip.title}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label className="form-field">
              <span>Asset</span>
              <select value={assetId} onChange={(e) => setAssetId(e.target.value)}>
                <option value="">Select asset</option>
                {assets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {isAddNew ? (
          <div style={{ marginTop: 12 }}>
            <SectionTitle hint="Dropped or browsed paths are inspected in the desktop process. Excerpts may be sent to your AI endpoint after you accept disclosure. The result is always a proposal — never a direct create.">
              Source files
            </SectionTitle>
            <div
              className={`ai-dropzone${dropActive ? ' is-active' : ''}`}
              onDragEnter={(e) => {
                e.preventDefault();
                setDropActive(true);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDropActive(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                setDropActive(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDropActive(false);
                addPaths(filePathsFromDrop(e.dataTransfer.files));
              }}
            >
              <p className="ai-dropzone-title">Drag &amp; drop files or folders here</p>
              <p className="page-sub" style={{ margin: 0 }}>
                Or browse — contents are inspected to auto-fill a New Asset proposal.
              </p>
              <div className="toolbar" style={{ marginTop: 10, marginBottom: 0, justifyContent: 'center' }}>
                <button type="button" className="btn" disabled={!hasMmg()} onClick={() => void browseFiles()}>
                  Browse Files…
                </button>
                <button type="button" className="btn" disabled={!hasMmg()} onClick={() => void browseFolder()}>
                  Browse Folder…
                </button>
              </div>
            </div>
            {sourcePaths.length > 0 ? (
              <ul className="ai-source-list">
                {sourcePaths.map((p) => (
                  <li key={p}>
                    <span className="topbar-meta" title={p}>
                      {p}
                    </span>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => setSourcePaths((prev) => prev.filter((x) => x !== p))}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="page-sub">No sources selected yet.</p>
            )}
          </div>
        ) : null}

        {disclosure ? (
          <div style={{ marginTop: 12 }}>
            <SectionTitle hint="Shows exactly which library paths and source files would be included in the request to your configured endpoint.">
              Disclosure
            </SectionTitle>
            <p>{disclosure.warning}</p>
            <p className="page-sub">
              Provider: {disclosure.provider} · {disclosure.entityCount} entities ·{' '}
              {disclosure.paths.length} paths
            </p>
            <ul>
              {disclosure.paths.slice(0, 16).map((p) => (
                <li key={p} className="topbar-meta">
                  {p}
                </li>
              ))}
            </ul>
            {disclosure.sentExternally ? (
              <label className="form-field" style={{ flexDirection: 'row', alignItems: 'center' }}>
                <input
                  type="checkbox"
                  checked={accepted}
                  onChange={(e) => setAccepted(e.target.checked)}
                />
                <span>I accept sending this context to the configured endpoint</span>
              </label>
            ) : null}
          </div>
        ) : null}

        <div className="toolbar" style={{ marginTop: 12, marginBottom: 0 }}>
          <button type="button" className="btn primary" disabled={!canRun} onClick={() => void run()}>
            {busy ? 'Running…' : isAddNew ? 'Inspect & propose' : 'Run task'}
          </button>
        </div>
      </section>

      <section className="panel">
        <SectionTitle hint="AI suggestions waiting for human review. Approve or reject, then Apply to write into the library. Rejected and applied proposals stay here for history.">
          Proposals ({proposals.length}
          {pendingCount > 0 ? ` · ${pendingCount} pending` : ''})
        </SectionTitle>
        <p className="page-sub" style={{ marginTop: 0 }}>
          A proposal is a draft change from an AI task. It is stored separately from the library until you apply it — so the model never silently edits canonical JSON or Markdown.
        </p>
        {proposals.length === 0 ? (
          <div className="empty">
            No proposals yet. Run a task above — results appear here for review before any library write.
          </div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Task</th>
                <th>Focus</th>
                <th>Status</th>
                <th>Source</th>
                <th>Suggested change</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {proposals.map((p) => (
                <tr key={p.id}>
                  <td>{TASK_LABEL[p.task] ?? formatLabel(p.task)}</td>
                  <td title={p.entityId}>
                    {p.task === 'add_new_asset'
                      ? (() => {
                          const asset = p.payload.asset as { title?: string } | undefined;
                          return asset?.title
                            ? `New: ${asset.title}`
                            : (assetTitleById.get(p.entityId) ?? p.entityId);
                        })()
                      : (assetTitleById.get(p.entityId) ?? p.entityId)}
                  </td>
                  <td>
                    <span className={`badge ${statusBadgeClass(p.status)}`}>
                      {formatLabel(p.status)}
                    </span>
                  </td>
                  <td className="topbar-meta">
                    {p.provider}/{p.model}
                    {p.provenance.sentExternally ? ' · external' : ' · local'}
                  </td>
                  <td>
                    <pre className="search-pre ai-proposal-payload">{JSON.stringify(p.payload, null, 2)}</pre>
                  </td>
                  <td>
                    {p.status === 'pending' || p.status === 'approved' ? (
                      <div className="toolbar asset-row-actions" style={{ marginBottom: 0 }}>
                        {p.status === 'pending' ? (
                          <>
                            <button
                              type="button"
                              className="btn"
                              onClick={() =>
                                void window.mmg.ai.setProposalStatus(p.id, 'approved').then(reload)
                              }
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              className="btn"
                              onClick={() =>
                                void window.mmg.ai.setProposalStatus(p.id, 'rejected').then(reload)
                              }
                            >
                              Reject
                            </button>
                          </>
                        ) : null}
                        <button
                          type="button"
                          className="btn primary"
                          title="Write this proposal into the library (validated canonical update)"
                          onClick={() =>
                            void window.mmg.ai.applyProposal(p.id).then((r) => {
                              flashStatus(r.message);
                              void reload();
                              if (r.ok) void refresh();
                            })
                          }
                        >
                          Apply to library
                        </button>
                      </div>
                    ) : (
                      <span className="topbar-meta">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
        </div>
      ) : null}
    </div>
  );
}
