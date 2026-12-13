import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bookmark,
  Crosshair,
  ExternalLink,
  GitFork,
  History,
  ListPlus,
  MessageSquare,
  Scale,
  Trash2,
  X,
} from 'lucide-react';
import { ModalBackdrop } from '../../components/ModalBackdrop';
import { ProgressiveMarkdownView } from '../../components/ProgressiveMarkdownView';
import {
  extractIpSlugFromPath,
  formatShortDate,
  meaningfulEdgeLabel,
  memoryKindColor,
  memoryKindLabel,
  memoryStoreLabel,
  sourceRouteForNode,
  type MemoryBookmarkDto,
  type MemoryEdgeDto,
  type MemoryInspectResultDto,
  type MemoryNodeDto,
} from './memoryExplorerHelpers';

type Props = {
  inspect: MemoryInspectResultDto | null;
  inspectLoading: boolean;
  bookmarks: MemoryBookmarkDto[];
  onSelectNode: (nodeId: string) => void;
  onFocusInGraph: (nodeId: string) => void;
  onImpactAnalysis: (nodeId: string) => void;
  onArchaeology: (decisionSourceId: string) => void;
  onApplyBookmark: (bm: MemoryBookmarkDto) => void;
  onDeleteBookmark: (id: string) => void;
  onMutated: (message: string) => void;
};

type ConnectionRow = {
  edge: MemoryEdgeDto;
  other: MemoryNodeDto;
  direction: 'outgoing' | 'incoming';
  label: string | null;
};

export function MemoryInspector({
  inspect,
  inspectLoading,
  bookmarks,
  onSelectNode,
  onFocusInGraph,
  onImpactAnalysis,
  onArchaeology,
  onApplyBookmark,
  onDeleteBookmark,
  onMutated,
}: Props) {
  const navigate = useNavigate();
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDescription, setTaskDescription] = useState('');
  const [taskPriority, setTaskPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [taskSubmitting, setTaskSubmitting] = useState(false);

  const [decisionModalOpen, setDecisionModalOpen] = useState(false);
  const [decisionTitle, setDecisionTitle] = useState('');
  const [decisionContext, setDecisionContext] = useState('');
  const [decisionRationale, setDecisionRationale] = useState('');
  const [decisionSubmitting, setDecisionSubmitting] = useState(false);

  const [modalNotice, setModalNotice] = useState('');

  const node = inspect?.node ?? null;
  const isTypeHub = node?.id.startsWith('__type_hub__:') ?? false;
  const source = node && !isTypeHub ? sourceRouteForNode(node) : null;

  const groupedConnections = useMemo(() => {
    if (!inspect) return [] as Array<{ groupLabel: string; hasSpecificLabel: boolean; items: ConnectionRow[] }>;
    const byId = new Map(inspect.neighbours.map((n) => [n.id, n]));
    const rows: ConnectionRow[] = [];
    for (const edge of inspect.edges) {
      const outgoing = edge.fromId === inspect.node.id;
      const otherId = outgoing ? edge.toId : edge.fromId;
      const other = byId.get(otherId);
      if (!other) continue;
      rows.push({
        edge,
        other,
        direction: outgoing ? 'outgoing' : 'incoming',
        label: meaningfulEdgeLabel(edge),
      });
    }
    const groups = new Map<string, { hasSpecificLabel: boolean; seenOtherIds: Set<string>; items: ConnectionRow[] }>();
    for (const row of rows) {
      const key = row.label ?? '__connected__';
      const existing = groups.get(key) ?? { hasSpecificLabel: row.label !== null, seenOtherIds: new Set<string>(), items: [] };
      // Deduplicate bidirectional edges to the same neighbour within a group
      if (!existing.seenOtherIds.has(row.other.id)) {
        existing.seenOtherIds.add(row.other.id);
        existing.items.push(row);
      }
      groups.set(key, existing);
    }
    // Put specific semantic relationships first, generic "Connected" last
    return [...groups.entries()]
      .sort((a, b) => {
        if (a[1].hasSpecificLabel !== b[1].hasSpecificLabel) return a[1].hasSpecificLabel ? -1 : 1;
        return b[1].items.length - a[1].items.length;
      })
      .map(([key, val]) => ({
        groupLabel: val.hasSpecificLabel ? key : 'Connected',
        hasSpecificLabel: val.hasSpecificLabel,
        items: val.items.sort((a, b) => a.other.title.localeCompare(b.other.title)),
      }));
  }, [inspect]);

  const openTaskModal = () => {
    if (!node) return;
    setTaskTitle(`Follow up: ${node.title}`);
    setTaskDescription(
      `Linked from Memory Explorer (${memoryKindLabel(node.kind)}: ${node.title}, ref: ${node.sourceRecordId}).\n\n${node.summary ?? ''}`.trim(),
    );
    setTaskPriority('medium');
    setModalNotice('');
    setTaskModalOpen(true);
  };

  const openDecisionModal = () => {
    if (!node) return;
    setDecisionTitle(`Decision on ${node.title}`);
    setDecisionContext(node.summary || `Context from ${memoryKindLabel(node.kind)} "${node.title}".`);
    setDecisionRationale('');
    setModalNotice('');
    setDecisionModalOpen(true);
  };

  const handleAskEmployee = () => {
    if (!node) return;
    const prompt = `Review "${node.title}" (${memoryKindLabel(node.kind)}, source: ${node.sourceRecordId}).\n\nSummary: ${node.summary || '(no summary)'}\n\nWhat key risks, gaps, or next steps should we act on?`;
    const params = new URLSearchParams({ draft: prompt });
    if (node.kind === 'employee') {
      params.set('employee', node.sourceRecordId);
    }
    navigate(`/workforce?${params.toString()}`);
  };

  const submitTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!node || !taskTitle.trim() || taskSubmitting) return;
    setTaskSubmitting(true);
    setModalNotice('');
    try {
      const ipId = node.kind === 'ip' ? node.sourceRecordId : node.ipId;
      const assetId = node.kind === 'asset' ? node.sourceRecordId : node.assetId;
      const ipSlug = extractIpSlugFromPath(node.path);
      const res = await window.mmg.entities.create({
        entityType: 'task',
        ...(ipSlug ? { ipSlug } : {}),
        record: {
          title: taskTitle.trim(),
          ...(taskDescription.trim() ? { description: taskDescription.trim() } : {}),
          status: 'inbox',
          priority: taskPriority,
          urgency: 'normal',
          ...(ipId ? { ipId } : {}),
          ...(assetId ? { assetId } : {}),
        },
      });
      if (!res.ok) {
        setModalNotice(res.message || 'Could not create task.');
        return;
      }
      setTaskModalOpen(false);
      onMutated(`Created inbox task "${taskTitle.trim()}".`);
    } catch (err) {
      setModalNotice(err instanceof Error ? err.message : 'Failed to create task.');
    } finally {
      setTaskSubmitting(false);
    }
  };

  const submitDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!node || !decisionTitle.trim() || !decisionContext.trim() || decisionSubmitting) return;
    setDecisionSubmitting(true);
    setModalNotice('');
    try {
      const res = (await window.mmg.memoryExplorer.recordDecision({
        problem: decisionTitle.trim(),
        recommendation: decisionContext.trim(),
        outcome: decisionRationale.trim() || undefined,
        sourceNodeId: node.id,
        sourceNodeTitle: node.title,
      })) as { ok?: boolean; message?: string };
      if (!res.ok) {
        setModalNotice(res.message || 'Could not record decision.');
        return;
      }
      setDecisionModalOpen(false);
      onMutated(`Recorded decision "${decisionTitle.trim()}" in the Decision Journal.`);
    } catch (err) {
      setModalNotice(err instanceof Error ? err.message : 'Failed to record decision.');
    } finally {
      setDecisionSubmitting(false);
    }
  };

  const taskDirty = taskModalOpen && (taskTitle.trim().length > 0 || taskDescription.trim().length > 0);
  const decisionDirty =
    decisionModalOpen && (decisionTitle.trim().length > 0 || decisionContext.trim().length > 0 || decisionRationale.trim().length > 0);

  return (
    <aside className="memory-inspector-pane">
      {!inspect && !inspectLoading && (
        <div className="memory-inspector-empty">
          <p className="muted">Select any item from the list, cards, gaps, or graph to read its full content, relationships, and actions.</p>
        </div>
      )}

      {inspectLoading && !inspect && (
        <div className="memory-inspector-empty">
          <p className="muted">Loading item…</p>
        </div>
      )}

      {inspect && node && (
        <div className="memory-inspector-content">
          <div className="memory-inspector-head">
            <div className="memory-inspector-title-row">
              <span
                className="memory-kind-dot"
                style={{ backgroundColor: memoryKindColor(node.kind) }}
                aria-hidden="true"
              />
              <span className="kf-badge">{memoryKindLabel(node.kind)}</span>
              {node.status && <span className="kf-badge">{node.status}</span>}
              {node.scopeLayer === 'engineering_reference' && (
                <span className="kf-badge">Engineering ref</span>
              )}
              {node.meta?.agentRelevance === 'ignore' && (
                <span
                  className="kf-badge wiki-badge-ignore"
                  title={typeof node.meta.inheritedAgentRelevanceFrom === 'string'
                    ? `Inherited from folder: ${node.meta.inheritedAgentRelevanceFrom}`
                    : 'Marked human-only — excluded from workforce search and context'}
                >
                  Human only
                </span>
              )}
              {node.meta?.agentRelevance === 'high' && (
                <span
                  className="kf-badge wiki-badge-high"
                  title={typeof node.meta.inheritedAgentRelevanceFrom === 'string'
                    ? `High workforce priority (inherited from ${node.meta.inheritedAgentRelevanceFrom})`
                    : 'High workforce priority'}
                >
                  High priority
                </span>
              )}
            </div>
            <h3 className="memory-inspector-title">{node.title}</h3>
            <div className="kf-meta-strip">
              <span>{memoryStoreLabel(node.authorityStore)}</span>
              <span>·</span>
              <span title={node.sourceRecordId}><code>{node.sourceRecordId}</code></span>
              {(node.updatedAt || node.createdAt) && (
                <>
                  <span>·</span>
                  <span>{formatShortDate(node.updatedAt ?? node.createdAt)}</span>
                </>
              )}
            </div>
          </div>

          {!isTypeHub && (
          <div className="memory-inspector-actions">
            {source && (
              <button
                type="button"
                className="primary-btn small-btn"
                onClick={() => navigate(source.route)}
                title={source.label}
              >
                <ExternalLink size={13} />
                <span>{source.label}</span>
              </button>
            )}
            <div className="memory-inspector-icon-actions">
              <button
                type="button"
                className="kf-icon-btn is-accent"
                title="Focus this item in Graph view"
                aria-label="Focus this item in Graph view"
                onClick={() => onFocusInGraph(node.id)}
              >
                <Crosshair size={14} />
              </button>
              <button
                type="button"
                className="kf-icon-btn is-info"
                title="Ask an employee about this item"
                aria-label="Ask an employee about this item"
                onClick={handleAskEmployee}
              >
                <MessageSquare size={14} />
              </button>
              <button
                type="button"
                className="kf-icon-btn is-ok"
                title="Create follow-up task"
                aria-label="Create follow-up task"
                onClick={openTaskModal}
              >
                <ListPlus size={14} />
              </button>
              <button
                type="button"
                className="kf-icon-btn is-warn"
                title="Record decision about this item"
                aria-label="Record decision about this item"
                onClick={openDecisionModal}
              >
                <Scale size={14} />
              </button>
              <button
                type="button"
                className="kf-icon-btn"
                title="What depends on this? (Impact analysis)"
                aria-label="Impact analysis"
                onClick={() => onImpactAnalysis(node.id)}
              >
                <GitFork size={14} />
              </button>
              {node.kind === 'decision' && (
                <button
                  type="button"
                  className="kf-icon-btn"
                  title="Decision archaeology"
                  aria-label="Decision archaeology"
                  onClick={() => onArchaeology(node.sourceRecordId)}
                >
                  <History size={14} />
                </button>
              )}
            </div>
          </div>
          )}

          {node.tags && node.tags.length > 0 && (
            <div className="memory-inspector-tags">
              {node.tags.slice(0, 12).map((tag) => (
                <span key={tag} className="kf-badge">#{tag}</span>
              ))}
            </div>
          )}

          <div className="memory-inspector-body">
            {node.contentMarkdown ? (
              <div className="memory-inspector-markdown">
                <ProgressiveMarkdownView markdown={node.contentMarkdown} />
              </div>
            ) : node.summary ? (
              <p className="memory-inspector-summary">{node.summary}</p>
            ) : (
              <p className="muted">No body text stored on this record.</p>
            )}
          </div>

          <div className="memory-inspector-connections">
            <div className="memory-inspector-section-head">
              <h4>Connections ({groupedConnections.reduce((sum, g) => sum + g.items.length, 0)})</h4>
            </div>
            {groupedConnections.length === 0 ? (
              <p className="muted">No connections recorded yet for this item.</p>
            ) : (
              <div className="memory-conn-groups">
                {groupedConnections.map((group) => (
                  <div key={group.groupLabel} className="memory-conn-group">
                    <div className="memory-conn-group-title">
                      <span>{group.groupLabel}</span>
                      <span className="muted">({group.items.length})</span>
                    </div>
                    <div className="kf-rel-chips">
                      {group.items.slice(0, 24).map(({ edge, other }) => (
                        <button
                          key={edge.id}
                          type="button"
                          className="kf-rel-chip"
                          onClick={() => onSelectNode(other.id)}
                          title={`${memoryKindLabel(other.kind)}: ${other.title}${edge.provenance === 'extracted' ? ' (inferred link)' : ''}`}
                        >
                          <span
                            className="memory-kind-dot"
                            style={{ backgroundColor: memoryKindColor(other.kind) }}
                            aria-hidden="true"
                          />
                          <span>{other.title}</span>
                          {edge.provenance === 'extracted' && (
                            <span className="memory-edge-inferred" title="Inferred from text or tags">~</span>
                          )}
                        </button>
                      ))}
                      {group.items.length > 24 && (
                        <span className="muted">+{group.items.length - 24} more</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {bookmarks.length > 0 && (
        <div className="memory-bookmarks-footer">
          <div className="memory-inspector-section-head">
            <h4>
              <Bookmark size={12} style={{ marginRight: 5, verticalAlign: -1 }} />
              Bookmarks ({bookmarks.length})
            </h4>
          </div>
          <ul className="memory-bookmark-list">
            {bookmarks.map((bm) => (
              <li key={bm.id} className="memory-bookmark-row">
                <button
                  type="button"
                  className="memory-bookmark-open"
                  onClick={() => onApplyBookmark(bm)}
                  title={`Open saved view: ${bm.name}`}
                >
                  {bm.name}
                </button>
                <button
                  type="button"
                  className="kf-icon-btn is-danger"
                  title="Delete bookmark"
                  aria-label={`Delete bookmark ${bm.name}`}
                  onClick={() => onDeleteBookmark(bm.id)}
                >
                  <Trash2 size={12} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {taskModalOpen && node && (
        <ModalBackdrop
          onClose={() => setTaskModalOpen(false)}
          allowBackdropDismiss={!taskDirty}
          onBlockedDismiss={() => setModalNotice('Use Cancel or Close to discard your task draft.')}
        >
          <div className="modal-dialog memory-action-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Create follow-up task</h3>
              <button
                type="button"
                className="kf-icon-btn"
                aria-label="Close dialog"
                title="Close"
                onClick={() => setTaskModalOpen(false)}
              >
                <X size={14} />
              </button>
            </div>
            <form onSubmit={submitTask} className="memory-modal-form">
              <label className="memory-modal-field">
                <span>Task title</span>
                <input
                  type="text"
                  className="kf-input"
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  required
                  autoFocus
                />
              </label>
              <label className="memory-modal-field">
                <span>Priority</span>
                <select
                  className="kf-select"
                  value={taskPriority}
                  onChange={(e) => setTaskPriority(e.target.value as 'low' | 'medium' | 'high')}
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </label>
              <label className="memory-modal-field">
                <span>Notes</span>
                <textarea
                  className="kf-textarea"
                  rows={4}
                  value={taskDescription}
                  onChange={(e) => setTaskDescription(e.target.value)}
                />
              </label>
              {modalNotice && <p className="memory-modal-notice">{modalNotice}</p>}
              <div className="memory-modal-footer">
                <button type="button" className="secondary-btn" onClick={() => setTaskModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="primary-btn" disabled={taskSubmitting || !taskTitle.trim()}>
                  {taskSubmitting ? 'Creating…' : 'Create inbox task'}
                </button>
              </div>
            </form>
          </div>
        </ModalBackdrop>
      )}

      {decisionModalOpen && node && (
        <ModalBackdrop
          onClose={() => setDecisionModalOpen(false)}
          allowBackdropDismiss={!decisionDirty}
          onBlockedDismiss={() => setModalNotice('Use Cancel or Close to discard your decision draft.')}
        >
          <div className="modal-dialog memory-action-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Record decision</h3>
              <button
                type="button"
                className="kf-icon-btn"
                aria-label="Close dialog"
                title="Close"
                onClick={() => setDecisionModalOpen(false)}
              >
                <X size={14} />
              </button>
            </div>
            <form onSubmit={submitDecision} className="memory-modal-form">
              <label className="memory-modal-field">
                <span>Problem / decision question</span>
                <input
                  type="text"
                  className="kf-input"
                  value={decisionTitle}
                  onChange={(e) => setDecisionTitle(e.target.value)}
                  required
                  autoFocus
                />
              </label>
              <label className="memory-modal-field">
                <span>Recommendation / chosen direction</span>
                <textarea
                  className="kf-textarea"
                  rows={3}
                  value={decisionContext}
                  onChange={(e) => setDecisionContext(e.target.value)}
                  required
                />
              </label>
              <label className="memory-modal-field">
                <span>Outcome (optional)</span>
                <textarea
                  className="kf-textarea"
                  rows={2}
                  value={decisionRationale}
                  onChange={(e) => setDecisionRationale(e.target.value)}
                  placeholder="Leave blank if still open for review."
                />
              </label>
              {modalNotice && <p className="memory-modal-notice">{modalNotice}</p>}
              <div className="memory-modal-footer">
                <button type="button" className="secondary-btn" onClick={() => setDecisionModalOpen(false)}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className="primary-btn"
                  disabled={decisionSubmitting || !decisionTitle.trim() || !decisionContext.trim()}
                >
                  {decisionSubmitting ? 'Saving…' : 'Record decision'}
                </button>
              </div>
            </form>
          </div>
        </ModalBackdrop>
      )}
    </aside>
  );
}
