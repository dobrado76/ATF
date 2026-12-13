import { useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  FolderInput,
  Loader2,
  Plus,
  RefreshCw,
  Rss,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { ModalBackdrop, blockedDismissMessage } from '../../components/ModalBackdrop';
import { flashStatus } from '../../state/statusBar';

export type FolioTopicDto = {
  id: string;
  name: string;
  slug: string;
  priority: number;
  mode: 'product-tracker' | 'broad';
  notification: 'immediate' | 'digest' | 'silent';
  dedicatedView: boolean;
  includeTerms: string[];
  requiredPhrases: string[];
  contextTerms: string[];
  excludeTerms: string[];
  sourceIds: string[];
  description: string;
  updatedAt: string;
};

export type FolioSourceDto = {
  id: string;
  name: string;
  url: string;
  type: 'rss' | 'atom' | 'json';
  official: boolean;
  enabled: boolean;
  priorityBoost: number;
  fetchIntervalMinutes: number;
  lastFetchedAt: string | null;
  lastStatus: 'ok' | 'error' | 'pending';
  lastError?: string;
  notes: string;
  updatedAt: string;
};

export type FolioSuggestedSourceDraftDto = {
  name: string;
  url: string;
  type: 'rss' | 'atom' | 'json';
  official: boolean;
  notes?: string;
  verified?: boolean;
  itemCount?: number;
  sampleTitle?: string;
  error?: string;
};

export type FolioGeneratedTopicDraftDto = {
  name: string;
  description: string;
  priority: number;
  mode: 'product-tracker' | 'broad';
  notification: 'immediate' | 'digest' | 'silent';
  dedicatedView: boolean;
  includeTerms: string[];
  requiredPhrases: string[];
  contextTerms: string[];
  excludeTerms: string[];
  existingSourceIds: string[];
  suggestedNewSources: FolioSuggestedSourceDraftDto[];
};

interface NewsFolioTopicsModalProps {
  open: boolean;
  topics: FolioTopicDto[];
  sources: FolioSourceDto[];
  vaultDir: string;
  onClose: () => void;
  onSaveTopic: (topic: Partial<FolioTopicDto>) => Promise<boolean>;
  onDeleteTopic: (id: string) => Promise<void>;
  onReorderTopics: (orderedIds: string[]) => Promise<void>;
  onGenerateTopicWithAi: (prompt: string) => Promise<{ ok: boolean; suggestion?: FolioGeneratedTopicDraftDto; message?: string }>;
  onCreateTopicFromAi: (payload: {
    topic: Partial<FolioTopicDto>;
    newSources: FolioSuggestedSourceDraftDto[];
  }) => Promise<boolean>;
  onSaveSource: (source: Partial<FolioSourceDto>) => Promise<boolean>;
  onDeleteSource: (id: string) => Promise<void>;
  onTestSource: (id: string) => Promise<{ ok: boolean; itemCount?: number; sampleTitles?: string[]; error?: string }>;
  onImportVault: () => Promise<void>;
  allowVaultImport?: boolean;
  onSeedDefaults: () => Promise<void>;
  onRecategorize: () => Promise<void>;
}

const splitCsv = (val: string) =>
  val
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

export function NewsFolioTopicsModal({
  open,
  topics,
  sources,
  vaultDir,
  onClose,
  onSaveTopic,
  onDeleteTopic,
  onReorderTopics,
  onGenerateTopicWithAi,
  onCreateTopicFromAi,
  onSaveSource,
  onDeleteSource,
  onTestSource,
  onImportVault,
  allowVaultImport = true,
  onSeedDefaults,
  onRecategorize,
}: NewsFolioTopicsModalProps) {
  const [tab, setTab] = useState<'topics' | 'sources'>('topics');
  const [editingTopic, setEditingTopic] = useState<Partial<FolioTopicDto> | null>(null);
  const [editingSource, setEditingSource] = useState<Partial<FolioSourceDto> | null>(null);
  const [testResult, setTestResult] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [aiPrompt, setAiPrompt] = useState('');
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiDraft, setAiDraft] = useState<FolioGeneratedTopicDraftDto | null>(null);
  const [aiKeywordsText, setAiKeywordsText] = useState('');
  const [aiExcludesText, setAiExcludesText] = useState('');
  const [selectedNewSourceUrls, setSelectedNewSourceUrls] = useState<Set<string>>(new Set());

  if (!open) return null;

  const dirty = Boolean(editingTopic || editingSource || aiDraft);
  const sortedTopics = [...topics].sort((a, b) =>
    b.priority !== a.priority ? b.priority - a.priority : a.name.localeCompare(b.name),
  );
  const trackerTopics = sortedTopics.filter((t) => t.mode === 'product-tracker');
  const broadTopics = sortedTopics.filter((t) => t.mode !== 'product-tracker');

  const moveTopicInGroup = async (group: FolioTopicDto[], index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= group.length) return;
    const currentId = group[index]!.id;
    const swapId = group[target]!.id;
    const ids = sortedTopics.map((t) => t.id);
    const posA = ids.indexOf(currentId);
    const posB = ids.indexOf(swapId);
    if (posA === -1 || posB === -1) return;
    ids[posA] = swapId;
    ids[posB] = currentId;
    await onReorderTopics(ids);
  };

  const handleAiGenerate = async (e: FormEvent) => {
    e.preventDefault();
    if (!aiPrompt.trim() || aiGenerating) return;
    setAiGenerating(true);
    setErrorMsg('');
    try {
      const res = await onGenerateTopicWithAi(aiPrompt.trim());
      if (!res.ok || !res.suggestion) {
        setErrorMsg(res.message || 'Failed to generate topic with AI.');
        return;
      }
      const draft = res.suggestion;
      setAiDraft(draft);
      setAiKeywordsText(draft.includeTerms.join(', '));
      setAiExcludesText(draft.excludeTerms.join(', '));
      setSelectedNewSourceUrls(
        new Set(draft.suggestedNewSources.filter((s) => s.verified).map((s) => s.url)),
      );
    } finally {
      setAiGenerating(false);
    }
  };

  const handleCreateFromAi = async () => {
    if (!aiDraft || saving) return;
    if (!aiDraft.name.trim()) {
      setErrorMsg('Topic name is required.');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      const chosenNewSources = aiDraft.suggestedNewSources.filter((s) =>
        selectedNewSourceUrls.has(s.url),
      );
      const ok = await onCreateTopicFromAi({
        topic: {
          name: aiDraft.name.trim(),
          description: aiDraft.description,
          priority: aiDraft.priority,
          mode: aiDraft.mode,
          notification: aiDraft.notification,
          dedicatedView: aiDraft.dedicatedView,
          includeTerms: splitCsv(aiKeywordsText),
          requiredPhrases: aiDraft.requiredPhrases,
          contextTerms: aiDraft.contextTerms,
          excludeTerms: splitCsv(aiExcludesText),
          sourceIds: aiDraft.existingSourceIds,
        },
        newSources: chosenNewSources,
      });
      if (ok) {
        setAiDraft(null);
        setAiPrompt('');
        setAiKeywordsText('');
        setAiExcludesText('');
        setSelectedNewSourceUrls(new Set());
      }
    } finally {
      setSaving(false);
    }
  };

  const handleTopicSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingTopic?.name?.trim()) {
      setErrorMsg('Topic name is required.');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      if (!editingTopic.id && aiDraft) {
        const chosenNewSources = aiDraft.suggestedNewSources.filter((s) =>
          selectedNewSourceUrls.has(s.url),
        );
        const ok = await onCreateTopicFromAi({
          topic: editingTopic,
          newSources: chosenNewSources,
        });
        if (ok) {
          setAiDraft(null);
          setAiPrompt('');
          setSelectedNewSourceUrls(new Set());
          setEditingTopic(null);
        }
      } else {
        const ok = await onSaveTopic(editingTopic);
        if (ok) setEditingTopic(null);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSourceSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingSource?.name?.trim() || !editingSource?.url?.trim()) {
      setErrorMsg('Source name and feed URL are required.');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      const ok = await onSaveSource(editingSource);
      if (ok) setEditingSource(null);
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async (sourceId: string) => {
    setTestResult((prev) => ({ ...prev, [sourceId]: 'Testing…' }));
    const res = await onTestSource(sourceId);
    if (res.ok) {
      setTestResult((prev) => ({
        ...prev,
        [sourceId]: `OK · ${res.itemCount ?? 0} items${res.sampleTitles?.[0] ? ` (${res.sampleTitles[0]})` : ''}`,
      }));
    } else {
      setTestResult((prev) => ({ ...prev, [sourceId]: `Error: ${res.error || 'Feed unreachable'}` }));
    }
  };

  return (
    <ModalBackdrop
      onClose={onClose}
      allowBackdropDismiss={!dirty}
      onBlockedDismiss={() => flashStatus(blockedDismissMessage(), 'warning')}
    >
      <div
        className="modal-dialog folio-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Topics and Sources"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="folio-modal-head">
          <div className="folio-modal-head-left">
            <h2>Topics &amp; Sources</h2>
            <div className="folio-seg" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'topics'}
                className={tab === 'topics' ? 'is-active' : ''}
                onClick={() => {
                  setTab('topics');
                  setEditingSource(null);
                  setErrorMsg('');
                }}
              >
                Topics ({topics.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'sources'}
                className={tab === 'sources' ? 'is-active' : ''}
                onClick={() => {
                  setTab('sources');
                  setEditingTopic(null);
                  setErrorMsg('');
                }}
              >
                Sources ({sources.length})
              </button>
            </div>
          </div>
          <button type="button" className="folio-icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="folio-modal-body">
          {errorMsg ? <div className="folio-alert">{errorMsg}</div> : null}

          {tab === 'topics' && !editingTopic ? (
            <>
              {/* Add Topic with AI (matching NewsFolio) */}
              <div className="folio-ai-card" data-testid="folio-ai-topic-builder">
                <div className="folio-ai-card-head">
                  <div className="folio-ai-card-title">
                    <Sparkles size={15} className="folio-ai-sparkle" />
                    <h3>Add Topic with AI</h3>
                  </div>
                  <button
                    type="button"
                    className="folio-manual-link"
                    onClick={() =>
                      setEditingTopic({
                        name: '',
                        priority: 75,
                        mode: 'broad',
                        notification: 'digest',
                        dedicatedView: false,
                        includeTerms: [],
                        requiredPhrases: [],
                        contextTerms: [],
                        excludeTerms: [],
                        sourceIds: [],
                        description: '',
                      })
                    }
                  >
                    Manual form
                  </button>
                </div>

                <p className="folio-ai-card-sub">
                  Describe what you want to follow in plain English. Folio will configure rules and verify live RSS
                  sources automatically.
                </p>

                <form onSubmit={(e) => void handleAiGenerate(e)} className="folio-ai-prompt-row">
                  <input
                    type="text"
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    placeholder='e.g. "I want a more general global news" or "Rust and systems engineering"'
                    disabled={aiGenerating || saving}
                  />
                  <button
                    type="submit"
                    className="folio-btn-primary"
                    disabled={aiGenerating || saving || !aiPrompt.trim()}
                  >
                    {aiGenerating ? (
                      <>
                        <Loader2 size={14} className="is-spinning" />
                        <span>Finding feeds…</span>
                      </>
                    ) : (
                      <>
                        <Sparkles size={14} />
                        <span>Generate</span>
                      </>
                    )}
                  </button>
                </form>

                {aiDraft ? (
                  <div className="folio-ai-draft">
                    <div className="folio-form-grid three">
                      <label className="folio-field">
                        <span>Topic Name</span>
                        <input
                          type="text"
                          value={aiDraft.name}
                          onChange={(e) => setAiDraft({ ...aiDraft, name: e.target.value })}
                        />
                      </label>
                      <label className="folio-field">
                        <span>Priority (1–100)</span>
                        <input
                          type="number"
                          min={1}
                          max={100}
                          value={aiDraft.priority}
                          onChange={(e) => setAiDraft({ ...aiDraft, priority: Number(e.target.value) })}
                        />
                      </label>
                      <label className="folio-field">
                        <span>Notifications</span>
                        <select
                          value={aiDraft.notification}
                          onChange={(e) =>
                            setAiDraft({
                              ...aiDraft,
                              notification: e.target.value as FolioTopicDto['notification'],
                            })
                          }
                        >
                          <option value="immediate">Immediate</option>
                          <option value="digest">Periodic Digest</option>
                          <option value="silent">Silent</option>
                        </select>
                      </label>
                    </div>

                    {aiDraft.description ? <p className="folio-ai-card-sub">{aiDraft.description}</p> : null}

                    <div className="folio-form-grid two">
                      <label className="folio-field">
                        <span>Keywords (comma-separated)</span>
                        <input
                          type="text"
                          value={aiKeywordsText}
                          onChange={(e) => setAiKeywordsText(e.target.value)}
                          placeholder="world, geopolitics, diplomacy, trade…"
                        />
                      </label>
                      <label className="folio-field">
                        <span>Exclude Terms (optional)</span>
                        <input
                          type="text"
                          value={aiExcludesText}
                          onChange={(e) => setAiExcludesText(e.target.value)}
                          placeholder="None"
                        />
                      </label>
                    </div>

                    {aiDraft.existingSourceIds.length > 0 ? (
                      <div className="folio-field">
                        <span>Matched Existing Sources</span>
                        <div className="folio-chip-checks">
                          {sources
                            .filter((s) => aiDraft.existingSourceIds.includes(s.id))
                            .map((src) => (
                              <label key={src.id} className="folio-chip-check">
                                <input
                                  type="checkbox"
                                  checked={aiDraft.existingSourceIds.includes(src.id)}
                                  onChange={(e) => {
                                    const nextIds = e.target.checked
                                      ? [...aiDraft.existingSourceIds, src.id]
                                      : aiDraft.existingSourceIds.filter((id) => id !== src.id);
                                    setAiDraft({ ...aiDraft, existingSourceIds: nextIds });
                                  }}
                                />
                                <span>{src.name}</span>
                              </label>
                            ))}
                        </div>
                      </div>
                    ) : null}

                    {aiDraft.suggestedNewSources.length > 0 ? (
                      <div className="folio-field">
                        <span>Suggested Live Feeds ({selectedNewSourceUrls.size} selected)</span>
                        <div className="folio-modal-list">
                          {aiDraft.suggestedNewSources.map((src) => {
                            const checked = selectedNewSourceUrls.has(src.url);
                            return (
                              <label key={src.url} className="folio-suggested-feed">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    const next = new Set(selectedNewSourceUrls);
                                    if (e.target.checked) next.add(src.url);
                                    else next.delete(src.url);
                                    setSelectedNewSourceUrls(next);
                                  }}
                                />
                                <div className="folio-suggested-feed-body">
                                  <div className="folio-suggested-feed-top">
                                    <strong>{src.name}</strong>
                                    {src.verified ? (
                                      <span className="folio-feed-badge is-live">
                                        <CheckCircle2 size={12} />
                                        <span>Live · {src.itemCount ?? 0} items</span>
                                      </span>
                                    ) : (
                                      <span className="folio-feed-badge is-warn">
                                        <XCircle size={12} />
                                        <span>{src.error || 'Unreachable'}</span>
                                      </span>
                                    )}
                                  </div>
                                  <div className="folio-modal-row-sub folio-mono">{src.url}</div>
                                  {src.sampleTitle ? (
                                    <div className="folio-modal-row-sub">Sample: {src.sampleTitle}</div>
                                  ) : null}
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}

                    <div className="folio-ai-draft-foot">
                      <button
                        type="button"
                        className="folio-manual-link"
                        onClick={() =>
                          setEditingTopic({
                            name: aiDraft.name,
                            description: aiDraft.description,
                            priority: aiDraft.priority,
                            mode: aiDraft.mode,
                            notification: aiDraft.notification,
                            dedicatedView: aiDraft.dedicatedView,
                            includeTerms: splitCsv(aiKeywordsText),
                            requiredPhrases: aiDraft.requiredPhrases,
                            contextTerms: aiDraft.contextTerms,
                            excludeTerms: splitCsv(aiExcludesText),
                            sourceIds: aiDraft.existingSourceIds,
                          })
                        }
                      >
                        Edit advanced rules
                      </button>
                      <div className="folio-form-actions">
                        <button type="button" className="folio-btn-subtle" onClick={() => setAiDraft(null)}>
                          Discard
                        </button>
                        <button
                          type="button"
                          className="folio-btn-primary"
                          disabled={saving || !aiDraft.name.trim()}
                          onClick={() => void handleCreateFromAi()}
                        >
                          {saving ? (
                            <>
                              <Loader2 size={14} className="is-spinning" />
                              <span>Creating &amp; fetching…</span>
                            </>
                          ) : (
                            <span>Create Topic &amp; Fetch News</span>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="folio-vault-strip">
                <div className="folio-vault-strip-meta">
                  <span className="folio-mono">{vaultDir}</span>
                  <span>Obsidian-compatible Markdown vault</span>
                </div>
                <div className="folio-vault-strip-actions">
                  {allowVaultImport ? (
                    <button type="button" className="folio-btn-subtle" onClick={() => void onImportVault()}>
                      <FolderInput size={13} />
                      <span>Import Vault…</span>
                    </button>
                  ) : null}
                  <button type="button" className="folio-btn-subtle" onClick={() => void onSeedDefaults()}>
                    <Rss size={13} />
                    <span>Starter Pack</span>
                  </button>
                  <button type="button" className="folio-btn-subtle" onClick={() => void onRecategorize()}>
                    <RefreshCw size={13} />
                    <span>Re-categorize</span>
                  </button>
                </div>
              </div>

              <div className="folio-modal-subbar">
                <p>Each article belongs exclusively to its single highest-scoring topic so sections never repeat news.</p>
              </div>

              {sortedTopics.length === 0 ? (
                <div className="folio-modal-empty">
                  No topics configured yet. Describe a topic above with AI, click Manual form, load the Starter Pack, or
                  import an existing NewsFolio vault folder.
                </div>
              ) : null}

              {[
                { label: 'Strict Product Trackers', items: trackerTopics },
                { label: 'Broad Topics', items: broadTopics },
              ].map((section) =>
                section.items.length > 0 ? (
                  <div key={section.label} className="folio-modal-group">
                    <h4>{section.label}</h4>
                    <div className="folio-modal-list">
                      {section.items.map((t, idx) => (
                        <div key={t.id} className="folio-modal-row">
                          <div className="folio-modal-row-main">
                            <div className="folio-modal-row-title">
                              <strong>{t.name}</strong>
                              <span>Priority {t.priority} · Notify: {t.notification}</span>
                            </div>
                            <p className="folio-modal-row-sub">
                              Matches: {t.includeTerms.slice(0, 6).join(', ') || 'All source items'}
                              {t.excludeTerms.length > 0 ? ` · Excludes: ${t.excludeTerms.slice(0, 3).join(', ')}` : ''}
                            </p>
                          </div>
                          <div className="folio-modal-row-actions">
                            <button
                              type="button"
                              className="folio-icon-btn"
                              disabled={idx === 0}
                              onClick={() => void moveTopicInGroup(section.items, idx, -1)}
                              title="Move up priority"
                            >
                              <ArrowUp size={14} />
                            </button>
                            <button
                              type="button"
                              className="folio-icon-btn"
                              disabled={idx === section.items.length - 1}
                              onClick={() => void moveTopicInGroup(section.items, idx, 1)}
                              title="Move down priority"
                            >
                              <ArrowDown size={14} />
                            </button>
                            <button
                              type="button"
                              className="folio-btn-subtle"
                              onClick={() => setEditingTopic({ ...t })}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="folio-icon-btn is-danger"
                              onClick={() => void onDeleteTopic(t.id)}
                              title="Delete topic"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null,
              )}
            </>
          ) : null}

          {tab === 'topics' && editingTopic ? (
            <form onSubmit={(e) => void handleTopicSubmit(e)} className="folio-form">
              <div className="folio-form-grid two">
                <label className="folio-field">
                  <span>Topic Name</span>
                  <input
                    type="text"
                    required
                    value={editingTopic.name || ''}
                    onChange={(e) => setEditingTopic({ ...editingTopic, name: e.target.value })}
                    placeholder="e.g. Global News"
                  />
                </label>
                <label className="folio-field">
                  <span>Priority (1–100)</span>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={editingTopic.priority ?? 70}
                    onChange={(e) => setEditingTopic({ ...editingTopic, priority: Number(e.target.value) })}
                  />
                </label>
              </div>

              <div className="folio-form-grid two">
                <label className="folio-field">
                  <span>Match Mode</span>
                  <select
                    value={editingTopic.mode || 'broad'}
                    onChange={(e) => setEditingTopic({ ...editingTopic, mode: e.target.value as FolioTopicDto['mode'] })}
                  >
                    <option value="broad">Broad Topic</option>
                    <option value="product-tracker">Strict Product Tracker</option>
                  </select>
                </label>
                <label className="folio-field">
                  <span>Notification Setting</span>
                  <select
                    value={editingTopic.notification || 'digest'}
                    onChange={(e) =>
                      setEditingTopic({ ...editingTopic, notification: e.target.value as FolioTopicDto['notification'] })
                    }
                  >
                    <option value="immediate">Immediate</option>
                    <option value="digest">Periodic Digest</option>
                    <option value="silent">Silent</option>
                  </select>
                </label>
              </div>

              <div className="folio-form-grid two">
                <label className="folio-field">
                  <span>Include Terms (comma-separated)</span>
                  <input
                    type="text"
                    value={(editingTopic.includeTerms || []).join(', ')}
                    onChange={(e) => setEditingTopic({ ...editingTopic, includeTerms: splitCsv(e.target.value) })}
                    placeholder="github copilot, copilot cli, copilot extensions"
                  />
                </label>
                <label className="folio-field">
                  <span>Required Phrases (overrides exclusions)</span>
                  <input
                    type="text"
                    value={(editingTopic.requiredPhrases || []).join(', ')}
                    onChange={(e) => setEditingTopic({ ...editingTopic, requiredPhrases: splitCsv(e.target.value) })}
                    placeholder="github copilot"
                  />
                </label>
              </div>

              <div className="folio-form-grid two">
                <label className="folio-field">
                  <span>Context Terms (strict product matching)</span>
                  <input
                    type="text"
                    value={(editingTopic.contextTerms || []).join(', ')}
                    onChange={(e) => setEditingTopic({ ...editingTopic, contextTerms: splitCsv(e.target.value) })}
                    placeholder="github, vs code, pull request"
                  />
                </label>
                <label className="folio-field">
                  <span>Exclude Terms (blocks noisy matches)</span>
                  <input
                    type="text"
                    value={(editingTopic.excludeTerms || []).join(', ')}
                    onChange={(e) => setEditingTopic({ ...editingTopic, excludeTerms: splitCsv(e.target.value) })}
                    placeholder="microsoft 365 copilot, windows copilot"
                  />
                </label>
              </div>

              <label className="folio-field">
                <span>Description</span>
                <input
                  type="text"
                  value={editingTopic.description || ''}
                  onChange={(e) => setEditingTopic({ ...editingTopic, description: e.target.value })}
                  placeholder="Short note describing what this topic tracks"
                />
              </label>

              {sources.length > 0 ? (
                <div className="folio-field">
                  <span>Sources Used (leave all unchecked to match across all enabled sources)</span>
                  <div className="folio-source-checklist">
                    {sources.map((src) => {
                      const checked = (editingTopic.sourceIds || []).includes(src.id);
                      return (
                        <label key={src.id} className="folio-check">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const next = new Set(editingTopic.sourceIds || []);
                              if (e.target.checked) next.add(src.id);
                              else next.delete(src.id);
                              setEditingTopic({ ...editingTopic, sourceIds: Array.from(next) });
                            }}
                          />
                          <span>
                            {src.name}
                            {src.official ? ' (Official)' : ''}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <div className="folio-form-actions">
                <button type="button" className="folio-btn-subtle" onClick={() => setEditingTopic(null)}>
                  Cancel
                </button>
                <button type="submit" className="folio-btn-primary" disabled={saving}>
                  {saving ? 'Saving…' : 'Save Topic to Vault'}
                </button>
              </div>
            </form>
          ) : null}

          {tab === 'sources' && !editingSource ? (
            <>
              <div className="folio-modal-subbar">
                <p>
                  Stored in <span className="folio-mono">{vaultDir}/sources/</span>. Supports RSS 2.0, Atom, and JSON Feeds.
                </p>
                <button
                  type="button"
                  className="folio-btn-primary"
                  onClick={() =>
                    setEditingSource({
                      name: '',
                      url: '',
                      type: 'rss',
                      official: false,
                      enabled: true,
                      priorityBoost: 10,
                      fetchIntervalMinutes: 30,
                      notes: '',
                    })
                  }
                >
                  <Plus size={14} />
                  <span>Add Source</span>
                </button>
              </div>

              {sources.length === 0 ? (
                <div className="folio-modal-empty">
                  No sources configured yet. Add an RSS/Atom/JSON feed URL or load the Starter Pack.
                </div>
              ) : (
                <div className="folio-modal-list">
                  {sources.map((src) => (
                    <div key={src.id} className="folio-modal-row is-col">
                      <div className="folio-modal-row-top">
                        <div className="folio-modal-row-main">
                          <div className="folio-modal-row-title">
                            <strong className={src.enabled ? '' : 'is-disabled'}>{src.name}</strong>
                            <span>
                              {src.official ? 'Official' : 'Community'} · {src.type.toUpperCase()} ·{' '}
                              {src.lastStatus === 'error'
                                ? `Error (${src.lastError || 'fetch failed'})`
                                : src.lastStatus === 'ok'
                                  ? 'OK'
                                  : 'Pending'}
                            </span>
                          </div>
                          <p className="folio-modal-row-sub folio-mono">{src.url}</p>
                        </div>
                        <div className="folio-modal-row-actions">
                          <button type="button" className="folio-btn-subtle" onClick={() => void handleTest(src.id)}>
                            Test
                          </button>
                          <button
                            type="button"
                            className="folio-btn-subtle"
                            onClick={() => setEditingSource({ ...src })}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="folio-icon-btn is-danger"
                            onClick={() => void onDeleteSource(src.id)}
                            title="Remove source"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                      {testResult[src.id] ? <p className="folio-test-result">{testResult[src.id]}</p> : null}
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : null}

          {tab === 'sources' && editingSource ? (
            <form onSubmit={(e) => void handleSourceSubmit(e)} className="folio-form">
              <div className="folio-form-grid two">
                <label className="folio-field">
                  <span>Source Name</span>
                  <input
                    type="text"
                    required
                    value={editingSource.name || ''}
                    onChange={(e) => setEditingSource({ ...editingSource, name: e.target.value })}
                    placeholder="e.g. Ars Technica"
                  />
                </label>
                <label className="folio-field">
                  <span>Feed Type</span>
                  <select
                    value={editingSource.type || 'rss'}
                    onChange={(e) =>
                      setEditingSource({ ...editingSource, type: e.target.value as FolioSourceDto['type'] })
                    }
                  >
                    <option value="rss">RSS 2.0</option>
                    <option value="atom">Atom</option>
                    <option value="json">JSON Feed</option>
                  </select>
                </label>
              </div>

              <label className="folio-field">
                <span>Feed URL (https://...)</span>
                <input
                  type="url"
                  required
                  value={editingSource.url || ''}
                  onChange={(e) => setEditingSource({ ...editingSource, url: e.target.value })}
                  placeholder="https://github.blog/changelog/label/copilot/feed/"
                  className="folio-mono"
                />
              </label>

              <div className="folio-check-row">
                <label className="folio-check">
                  <input
                    type="checkbox"
                    checked={editingSource.enabled !== false}
                    onChange={(e) => setEditingSource({ ...editingSource, enabled: e.target.checked })}
                  />
                  <span>Enabled</span>
                </label>
                <label className="folio-check">
                  <input
                    type="checkbox"
                    checked={Boolean(editingSource.official)}
                    onChange={(e) => setEditingSource({ ...editingSource, official: e.target.checked })}
                  />
                  <span>Official Product Blog / Changelog (boosts relevance)</span>
                </label>
              </div>

              <div className="folio-form-actions">
                <button type="button" className="folio-btn-subtle" onClick={() => setEditingSource(null)}>
                  Cancel
                </button>
                <button type="submit" className="folio-btn-primary" disabled={saving}>
                  {saving ? 'Saving…' : 'Save Source'}
                </button>
              </div>
            </form>
          ) : null}
        </div>
      </div>
    </ModalBackdrop>
  );
}
