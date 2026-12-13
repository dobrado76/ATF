import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Archive,
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ExternalLink,
  FileCode2,
  FileText,
  Flag,
  GitBranch,
  History,
  Image as ImageIcon,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import {
  formatWorkLogJson,
  formatWorkLogMarkdown,
  type ChatAttachmentRef,
  type ManualMilestoneCategory,
  type WorkLogCategoryFilter,
  type WorkLogDatePreset,
  type WorkLogEntry,
  type WorkLogFilters,
  type WorkLogOutcome,
  type WorkLogOutcomeFilter,
  type WorkLogQueryResult,
} from '@mmg/domain/workforce/workLog';
import { ModalBackdrop } from '../../components/ModalBackdrop';
import {
  ChatAttachmentLightbox,
  useChatAttachmentPreview,
  type LightboxAttachmentItem,
} from './ChatAttachmentLightbox';
import { flashStatus } from '../../state/statusBar';

const PAGE_SIZE = 50;

const DATE_PRESETS: Array<{ value: WorkLogDatePreset; label: string }> = [
  { value: 'all', label: 'All time' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '90d', label: 'Last 90 days' },
  { value: '1y', label: 'Last 1 year' },
  { value: 'custom', label: 'Custom range' },
];

const CATEGORY_PILLS: Array<{ value: WorkLogCategoryFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'task', label: 'Tasks' },
  { value: 'organization', label: 'Organisation' },
  { value: 'publishing', label: 'Publishing' },
  { value: 'project', label: 'Projects & Sprints' },
  { value: 'deal', label: 'Deals' },
  { value: 'milestone', label: 'Milestones' },
];

const MANUAL_CATEGORY_OPTIONS: Array<{ value: ManualMilestoneCategory; label: string }> = [
  { value: 'milestone', label: 'General Milestone' },
  { value: 'organization', label: 'Organisation' },
  { value: 'publishing', label: 'Publishing' },
  { value: 'project', label: 'Projects & Sprints' },
  { value: 'deal', label: 'Deals' },
];

function categoryLabel(category: WorkLogEntry['category']): string {
  switch (category) {
    case 'task': return 'Task';
    case 'organization': return 'Organisation';
    case 'publishing': return 'Publishing';
    case 'project': return 'Project / Sprint';
    case 'deal': return 'Deal';
    case 'milestone': return 'Milestone';
  }
}

const OUTCOME_OPTIONS: Array<{ value: WorkLogOutcomeFilter; label: string }> = [
  { value: 'all', label: 'All outcomes' },
  { value: 'completed', label: 'Completed (all)' },
  { value: 'approved', label: 'Approved & Merged' },
  { value: 'auto_approved', label: 'QA Auto-approved' },
  { value: 'discarded', label: 'Discarded' },
  { value: 'failed', label: 'Failed' },
  { value: 'open', label: 'Open' },
];

function outcomeBadgeClass(outcome: WorkLogOutcome): string {
  if (outcome === 'auto_approved' || outcome === 'approved' || outcome === 'completed') return 'kf-badge is-ok';
  if (outcome === 'failed') return 'kf-badge is-danger';
  if (outcome === 'discarded') return 'kf-badge is-muted';
  return 'kf-badge is-info';
}

function timelineKindLabel(kind: string): string {
  switch (kind) {
    case 'instruction': return 'Instruction';
    case 'execution': return 'Execution';
    case 'qa': return 'QA';
    case 'decision': return 'Decision';
    case 'completion': return 'Completed';
    case 'status': return 'Status';
    case 'reply': return 'Reply';
    case 'journal': return 'Journal';
    default: return 'Event';
  }
}

function formatDateShort(iso?: string): string {
  if (!iso) return '—';
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return iso.slice(0, 10);
  return new Date(parsed).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return iso;
  return new Date(parsed).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDuration(ms: number): string {
  if (ms <= 0) return '—';
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const rem = seconds % 60;
  return rem ? `${minutes}m ${rem}s` : `${minutes}m`;
}

function downloadBlob(content: string, mimeType: string, filename: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function entryPromptAttachmentCounts(entry: WorkLogEntry): { total: number; images: number } {
  const promptAtts = entry.originatingPrompt?.attachments ?? [];
  if (promptAtts.length > 0) {
    const images = promptAtts.filter(
      (att) => att.kind === 'image' || Boolean(att.mimeType?.startsWith('image/')),
    ).length;
    return { total: promptAtts.length, images };
  }
  const staged = entry.attachments.filter((att) => att.kind === 'prompt_attachment' || att.ref.startsWith('catt_'));
  return { total: staged.length, images: 0 };
}

export function PromptAttachmentPreviewTile({
  att,
  onOpen,
}: {
  att: ChatAttachmentRef;
  onOpen: (item: LightboxAttachmentItem, isImage: boolean) => void;
}) {
  const preview = useChatAttachmentPreview(att.id, true);
  const isImage = Boolean(
    (preview?.ok && preview.isImage) ||
      att.kind === 'image' ||
      att.mimeType?.startsWith('image/'),
  );
  const thumbUrl = preview?.ok && preview.isImage ? preview.dataUrl : undefined;
  const displayName = (preview?.ok && preview.name) || att.name || att.id;

  return (
    <button
      type="button"
      className="worklog-prompt-att-card"
      title={`Preview ${displayName}`}
      aria-label={`Preview ${displayName}`}
      data-testid={`worklog-prompt-attachment-${att.id}`}
      onClick={() =>
        onOpen(
          {
            id: att.id,
            name: displayName,
            kind: att.kind,
            byteSize: preview?.byteSize ?? att.byteSize,
          },
          isImage,
        )
      }
    >
      {thumbUrl ? (
        <img
          src={thumbUrl}
          alt={displayName}
          className="worklog-prompt-att-thumb"
          data-testid={`worklog-prompt-attachment-thumb-${att.id}`}
        />
      ) : (
        <span className="worklog-prompt-att-icon" aria-hidden="true">
          {isImage ? <ImageIcon size={18} /> : <Paperclip size={16} />}
        </span>
      )}
      <span className="worklog-prompt-att-name">{displayName}</span>
    </button>
  );
}

export function WorkLogAttachmentChip({
  att,
  onOpen,
}: {
  att: { kind: string; ref: string; note?: string };
  onOpen: (item: LightboxAttachmentItem, isImage: boolean) => void;
}) {
  const isStagedChat = att.ref.startsWith('catt_');
  const preview = useChatAttachmentPreview(att.ref, isStagedChat);
  const thumbUrl = preview?.ok && preview.isImage ? preview.dataUrl : undefined;
  const displayName = preview?.ok && preview.name ? preview.name : att.ref;

  if (!isStagedChat) {
    return (
      <span className="kf-rel-chip" title={att.note ?? att.ref}>
        <Paperclip size={11} aria-hidden="true" />
        <span className="kf-rel-type">{att.kind}</span>
        <span>{att.ref}</span>
      </span>
    );
  }

  return (
    <button
      type="button"
      className="kf-rel-chip worklog-attachment-btn"
      title={att.note ?? `Preview ${displayName}`}
      data-testid={`worklog-attachment-${att.ref}`}
      onClick={() => onOpen(
        {
          id: att.ref,
          name: displayName,
          byteSize: preview?.byteSize,
        },
        Boolean(preview?.ok && preview.isImage),
      )}
    >
      {thumbUrl ? (
        <img
          src={thumbUrl}
          alt={displayName}
          className="worklog-attachment-thumb"
          data-testid={`worklog-attachment-thumb-${att.ref}`}
        />
      ) : (
        <Paperclip size={11} aria-hidden="true" />
      )}
      <span className="kf-rel-type">{att.kind}</span>
      <span>{displayName}</span>
    </button>
  );
}

export function resetDossierScrollTop(el: { scrollTop: number } | null): void {
  if (el) {
    el.scrollTop = 0;
  }
}

export function WorkLogPanel({
  focusTaskId,
  onOpenEmployeeDesk,
  onOpenWorkRequest,
}: {
  focusTaskId?: string;
  onOpenEmployeeDesk?: (employeeId: string) => void;
  onOpenWorkRequest?: (workSpecId: string) => void;
} = {}) {
  const navigate = useNavigate();

  const [query, setQuery] = useState('');
  const [employeeId, setEmployeeId] = useState('all');
  const [unitId, setUnitId] = useState('all');
  const [workKind, setWorkKind] = useState<string>('all');
  const [outcome, setOutcome] = useState<WorkLogOutcomeFilter>('all');
  const [category, setCategory] = useState<WorkLogCategoryFilter>('all');
  const [milestonesOnly, setMilestonesOnly] = useState(false);
  const [datePreset, setDatePreset] = useState<WorkLogDatePreset>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest');

  // Manual milestone modal state
  const [milestoneModalOpen, setMilestoneModalOpen] = useState(false);
  const [lightboxItem, setLightboxItem] = useState<LightboxAttachmentItem | null>(null);

  const handleOpenExternalAttachment = useCallback((attachmentId: string) => {
    void window.mmg.workforce.chatAttachmentsOpenPreview({ attachmentId }).then((res) => {
      if (!res.ok) flashStatus(String(res.message ?? 'Could not open attachment.'), 'warning');
    });
  }, []);

  const handleOpenWorkLogAttachment = useCallback((item: LightboxAttachmentItem, isImage: boolean) => {
    if (isImage) {
      setLightboxItem(item);
      return;
    }
    setLightboxItem(item);
  }, []);
  const [editingMilestoneId, setEditingMilestoneId] = useState<string | null>(null);
  const [msTitle, setMsTitle] = useState('');
  const [msDate, setMsDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [msCategory, setMsCategory] = useState<ManualMilestoneCategory>('milestone');
  const [msSummary, setMsSummary] = useState('');
  const [msEntityRef, setMsEntityRef] = useState('');
  const [msBaseline, setMsBaseline] = useState('');
  const [msSaving, setMsSaving] = useState(false);

  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [organizationName, setOrganizationName] = useState<string | undefined>(undefined);
  const [result, setResult] = useState<WorkLogQueryResult | null>(null);
  const [entries, setEntries] = useState<WorkLogEntry[]>([]);
  const [selectedTaskId, setSelectedTaskId] = useState<string>(focusTaskId ?? '');
  useEffect(() => {
    if (focusTaskId) setSelectedTaskId(focusTaskId);
  }, [focusTaskId]);
  const dossierRef = useRef<HTMLDivElement | null>(null);
  const requestSeq = useRef(0);

  const buildFilters = useCallback(
    (offset = 0, limit = PAGE_SIZE): WorkLogFilters => ({
      ...(query.trim() ? { query: query.trim() } : {}),
      ...(employeeId !== 'all' ? { employeeId } : {}),
      ...(unitId !== 'all' ? { unitId } : {}),
      ...(workKind !== 'all' ? { workKind: workKind as WorkLogFilters['workKind'] } : {}),
      outcome,
      category,
      ...(milestonesOnly ? { milestonesOnly: true } : {}),
      datePreset,
      ...(datePreset === 'custom' && fromDate ? { from: fromDate } : {}),
      ...(datePreset === 'custom' && toDate ? { to: toDate } : {}),
      sort,
      offset,
      limit,
    }),
    [query, employeeId, unitId, workKind, outcome, category, milestonesOnly, datePreset, fromDate, toDate, sort],
  );

  const fetchWorkLog = useCallback(
    async (append = false) => {
      const seq = ++requestSeq.current;
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);
      try {
        const offset = append ? entries.length : 0;
        const response = await window.mmg.workforce.workLog(buildFilters(offset, PAGE_SIZE));
        if (seq !== requestSeq.current) return;
        if (!response.ok) {
          setError(response.message);
          return;
        }
        setOrganizationName(response.organizationName);
        setResult(response.result);
        const incoming = response.result.entries;
        setEntries((prev) => (append ? [...prev, ...incoming] : incoming));
        if (!append) {
          setSelectedTaskId((current) =>
            current && incoming.some((item) => item.taskId === current)
              ? current
              : (incoming[0]?.taskId ?? ''),
          );
        }
      } catch (err) {
        if (seq !== requestSeq.current) return;
        setError(err instanceof Error ? err.message : 'Failed to load Work Log.');
      } finally {
        if (seq === requestSeq.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [buildFilters, entries.length],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchWorkLog(false);
    }, query ? 180 : 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, employeeId, unitId, workKind, outcome, category, milestonesOnly, datePreset, fromDate, toDate, sort]);

  const resetFilters = () => {
    setQuery('');
    setEmployeeId('all');
    setUnitId('all');
    setWorkKind('all');
    setOutcome('all');
    setCategory('all');
    setMilestonesOnly(false);
    setDatePreset('all');
    setFromDate('');
    setToDate('');
    setSort('newest');
  };

  const milestoneSnapshot = JSON.stringify({ msTitle, msDate, msCategory, msSummary, msEntityRef });
  const milestoneDirty = milestoneModalOpen && milestoneSnapshot !== msBaseline;

  const openAddMilestone = () => {
    const today = new Date().toISOString().slice(0, 10);
    setEditingMilestoneId(null);
    setMsTitle('');
    setMsDate(today);
    setMsCategory('milestone');
    setMsSummary('');
    setMsEntityRef('');
    setMsBaseline(
      JSON.stringify({ msTitle: '', msDate: today, msCategory: 'milestone', msSummary: '', msEntityRef: '' }),
    );
    setMilestoneModalOpen(true);
  };

  const openEditMilestone = (entry: WorkLogEntry) => {
    if (!entry.manualMilestoneId) return;
    const dateVal = (entry.activityAt ?? new Date().toISOString()).slice(0, 10);
    const catVal: ManualMilestoneCategory = entry.category === 'task' ? 'milestone' : entry.category;
    const summaryVal = entry.summary ?? '';
    const refVal = entry.entityRef ?? '';
    setEditingMilestoneId(entry.manualMilestoneId);
    setMsTitle(entry.title);
    setMsDate(dateVal);
    setMsCategory(catVal);
    setMsSummary(summaryVal);
    setMsEntityRef(refVal);
    setMsBaseline(
      JSON.stringify({ msTitle: entry.title, msDate: dateVal, msCategory: catVal, msSummary: summaryVal, msEntityRef: refVal }),
    );
    setMilestoneModalOpen(true);
  };

  const handleSaveMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (msSaving) return;
    setMsSaving(true);
    try {
      const response = await window.mmg.workforce.addMilestone({
        action: editingMilestoneId ? 'update' : 'add',
        ...(editingMilestoneId ? { id: editingMilestoneId } : {}),
        title: msTitle.trim(),
        at: msDate,
        category: msCategory,
        ...(msSummary.trim() ? { summary: msSummary.trim() } : {}),
        ...(msEntityRef.trim() ? { entityRef: msEntityRef.trim() } : {}),
      });
      if (!response.ok) {
        flashStatus(response.message, 'error');
        return;
      }
      setMilestoneModalOpen(false);
      flashStatus(editingMilestoneId ? 'Milestone updated.' : 'Milestone logged.', 'info');
      await fetchWorkLog(false);
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : 'Failed to save milestone.', 'error');
    } finally {
      setMsSaving(false);
    }
  };

  const handleArchiveMilestone = async (id: string) => {
    try {
      const response = await window.mmg.workforce.addMilestone({ action: 'archive', id });
      if (!response.ok) {
        flashStatus(response.message, 'error');
        return;
      }
      flashStatus('Milestone archived.', 'info');
      await fetchWorkLog(false);
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : 'Failed to archive milestone.', 'error');
    }
  };

  const handleExport = async (format: 'markdown' | 'json') => {
    if (exporting) return;
    setExporting(true);
    try {
      const response = await window.mmg.workforce.workLog(buildFilters(0, 500));
      if (!response.ok) {
        flashStatus(response.message, 'error');
        return;
      }
      const stamp = new Date().toISOString().slice(0, 10);
      const generatedAt = new Date().toISOString();
      if (format === 'markdown') {
        const md = formatWorkLogMarkdown(response.result, {
          organizationName: response.organizationName,
          generatedAt,
        });
        downloadBlob(md, 'text/markdown;charset=utf-8', `workforce-work-log-${stamp}.md`);
        flashStatus(`Exported ${response.result.entries.length} Work Log entry(s) as Markdown.`, 'info');
      } else {
        const json = formatWorkLogJson(response.result, {
          organizationName: response.organizationName,
          generatedAt,
        });
        downloadBlob(json, 'application/json;charset=utf-8', `workforce-work-log-${stamp}.json`);
        flashStatus(`Exported ${response.result.entries.length} Work Log entry(s) as JSON.`, 'info');
      }
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : 'Export failed.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const selectedEntry = entries.find((item) => item.taskId === selectedTaskId) ?? entries[0] ?? null;
  const activeSelectedId = selectedEntry?.taskId ?? selectedTaskId;

  useEffect(() => {
    resetDossierScrollTop(dossierRef.current);
  }, [activeSelectedId]);

  const stats = result?.stats;
  const facets = result?.facets;
  const hasActiveFilters = Boolean(
    query.trim() ||
    employeeId !== 'all' ||
    unitId !== 'all' ||
    workKind !== 'all' ||
    outcome !== 'all' ||
    category !== 'all' ||
    milestonesOnly ||
    datePreset !== 'all',
  );

  return (
    <div className="kf-root worklog-panel" data-testid="workforce-work-log">
      <div className="kf-stats-row" data-testid="worklog-stats">
        <div className="kf-stat">
          <strong>{stats?.total ?? 0}</strong>
          <span>Matched entries</span>
        </div>
        <div className="kf-stat">
          <strong>{stats?.milestones ?? 0}</strong>
          <span>Milestones</span>
        </div>
        <div
          className="kf-stat"
          title={
            stats
              ? `Approved & merged: ${stats.approved} · QA auto-approved: ${stats.autoApproved} · Marked completed: ${stats.markedCompleted}`
              : 'Completed tasks in active window'
          }
        >
          <strong>{stats?.completed ?? 0}</strong>
          <span>Completed</span>
        </div>
        <div className="kf-stat">
          <strong>{stats?.autoApproved ?? 0}</strong>
          <span>QA Auto-approved</span>
        </div>
        <div className="kf-stat">
          <strong>{stats?.discarded ?? 0}</strong>
          <span>Discarded</span>
        </div>
        <div className="kf-stat">
          <strong>{stats?.failed ?? 0}</strong>
          <span>Failed</span>
        </div>
        <div className="kf-stat">
          <strong>{stats?.open ?? 0}</strong>
          <span>Open</span>
        </div>
        <div
          className="kf-stat"
          title={stats ? `${stats.liveVerifiedCount} task(s) live-verified` : 'Total recorded executions'}
        >
          <strong>{stats?.totalExecutions ?? 0}</strong>
          <span>Executions</span>
        </div>
      </div>

      <div className="kf-browser">
        <div className="kf-toolbar" data-testid="worklog-category-bar">
          <div className="kf-rel-chips" role="tablist" aria-label="Work Log categories">
            {CATEGORY_PILLS.map((pill) => {
              const active = category === pill.value;
              return (
                <button
                  key={pill.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`kf-rel-chip${active ? ' is-selected' : ''}`}
                  onClick={() => {
                    setCategory(pill.value);
                    if (pill.value === 'task') setMilestonesOnly(false);
                  }}
                  data-testid={`worklog-cat-${pill.value}`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
          <label
            className={`kf-rel-chip worklog-milestones-toggle${milestonesOnly ? ' is-selected' : ''}`}
            data-testid="worklog-milestones-only"
          >
            <input
              type="checkbox"
              checked={milestonesOnly}
              onChange={(e) => {
                const next = e.target.checked;
                setMilestonesOnly(next);
                if (next && category === 'task') setCategory('all');
              }}
            />
            <Flag size={13} aria-hidden="true" />
            <span>Milestones only</span>
          </label>
        </div>

        <div className="kf-browser-filters" data-testid="worklog-filters">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search title, summary, decision, employee, task ID…"
            aria-label="Search Work Log"
            data-testid="worklog-search"
          />

          <select
            value={datePreset}
            onChange={(e) => setDatePreset(e.target.value as WorkLogDatePreset)}
            aria-label="Date range"
            title="Filter by date range"
            data-testid="worklog-date-preset"
          >
            {DATE_PRESETS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>

          {datePreset === 'custom' ? (
            <>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                aria-label="From date"
                title="Start date (inclusive)"
                data-testid="worklog-from-date"
              />
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                aria-label="To date"
                title="End date (inclusive)"
                data-testid="worklog-to-date"
              />
            </>
          ) : null}

          <select
            value={outcome}
            onChange={(e) => setOutcome(e.target.value as WorkLogOutcomeFilter)}
            aria-label="Outcome"
            title="Filter by outcome"
            data-testid="worklog-outcome-filter"
          >
            {OUTCOME_OPTIONS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>

          <select
            value={unitId}
            onChange={(e) => setUnitId(e.target.value)}
            aria-label="Department"
            title="Filter by department"
            data-testid="worklog-department-filter"
          >
            <option value="all">All departments</option>
            {(facets?.departments ?? []).map((dept) => (
              <option key={dept.id} value={dept.id}>
                {dept.title}
              </option>
            ))}
          </select>

          <select
            value={employeeId}
            onChange={(e) => setEmployeeId(e.target.value)}
            aria-label="Employee"
            title="Filter by employee (includes former and disabled)"
            data-testid="worklog-employee-filter"
          >
            <option value="all">All employees</option>
            {(facets?.employees ?? []).map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.label}
              </option>
            ))}
          </select>

          <select
            value={workKind}
            onChange={(e) => setWorkKind(e.target.value)}
            aria-label="Work kind"
            title="Filter by work kind"
            data-testid="worklog-kind-filter"
          >
            <option value="all">All kinds</option>
            {(facets?.workKinds ?? []).map((kind) => (
              <option key={kind} value={kind}>
                {kind}
              </option>
            ))}
          </select>

          <div className="kf-toolbar-actions">
            <button
              type="button"
              className="kf-icon-btn is-accent"
              onClick={openAddMilestone}
              title="Log milestone"
              aria-label="Log milestone"
              data-testid="worklog-add-milestone-btn"
            >
              <Plus size={15} />
            </button>
            <button
              type="button"
              className="kf-icon-btn"
              onClick={() => setSort((prev) => (prev === 'newest' ? 'oldest' : 'newest'))}
              title={sort === 'newest' ? 'Sorted newest first — click for oldest first' : 'Sorted oldest first — click for newest first'}
              aria-label={sort === 'newest' ? 'Sort oldest first' : 'Sort newest first'}
              data-testid="worklog-sort-btn"
            >
              {sort === 'newest' ? <ArrowDownWideNarrow size={15} /> : <ArrowUpNarrowWide size={15} />}
            </button>
            <button
              type="button"
              className="kf-icon-btn"
              disabled={!hasActiveFilters}
              onClick={resetFilters}
              title="Reset all filters"
              aria-label="Reset all filters"
              data-testid="worklog-reset-btn"
            >
              <RotateCcw size={15} />
            </button>
            <button
              type="button"
              className="kf-icon-btn is-info"
              disabled={loading}
              onClick={() => void fetchWorkLog(false)}
              title="Refresh Work Log"
              aria-label="Refresh Work Log"
              data-testid="worklog-refresh-btn"
            >
              <RefreshCw size={15} />
            </button>
            <button
              type="button"
              className="kf-icon-btn is-accent"
              disabled={exporting || !result || result.totalMatched === 0}
              onClick={() => void handleExport('markdown')}
              title="Export filtered Work Log as Markdown (.md)"
              aria-label="Export Work Log as Markdown"
              data-testid="worklog-export-md"
            >
              <FileText size={15} />
            </button>
            <button
              type="button"
              className="kf-icon-btn is-accent"
              disabled={exporting || !result || result.totalMatched === 0}
              onClick={() => void handleExport('json')}
              title="Export filtered Work Log as JSON (.json)"
              aria-label="Export Work Log as JSON"
              data-testid="worklog-export-json"
            >
              <FileCode2 size={15} />
            </button>
          </div>
        </div>

        {error ? (
          <div className="kf-empty" role="alert">
            {error}
          </div>
        ) : null}

        <div className="kf-browser-split">
          <div className="kf-entry-list" data-testid="worklog-list">
            {loading && entries.length === 0 ? (
              <div className="kf-empty">Loading Work Log…</div>
            ) : entries.length === 0 ? (
              <div className="kf-empty">
                <History size={18} aria-hidden="true" />
                <p>No workforce assignments match the current filters.</p>
              </div>
            ) : (
              <>
                {entries.map((entry) => {
                  const selected = selectedEntry?.taskId === entry.taskId;
                  const attCounts = entryPromptAttachmentCounts(entry);
                  return (
                    <button
                      key={entry.taskId}
                      type="button"
                      className={`kf-entry-row${selected ? ' is-selected' : ''}`}
                      onClick={() => setSelectedTaskId(entry.taskId)}
                      data-testid={`worklog-row-${entry.taskId}`}
                    >
                      <div className="kf-entry-row-top">
                        <span className="kf-entry-title">{entry.title}</span>
                        <span className="worklog-row-badges">
                          {attCounts.total > 0 ? (
                            <span
                              className="kf-badge is-muted worklog-row-att-badge"
                              title={
                                attCounts.images > 0
                                  ? `${attCounts.images} screenshot${attCounts.images === 1 ? '' : 's'} attached`
                                  : `${attCounts.total} attachment${attCounts.total === 1 ? '' : 's'}`
                              }
                              aria-label={
                                attCounts.images > 0
                                  ? `${attCounts.images} screenshot${attCounts.images === 1 ? '' : 's'} attached`
                                  : `${attCounts.total} attachment${attCounts.total === 1 ? '' : 's'}`
                              }
                              data-testid={`worklog-row-att-${entry.taskId}`}
                            >
                              {attCounts.images > 0 ? (
                                <ImageIcon size={11} aria-hidden="true" />
                              ) : (
                                <Paperclip size={11} aria-hidden="true" />
                              )}
                              {attCounts.total}
                            </span>
                          ) : null}
                          <span className={outcomeBadgeClass(entry.outcome)}>{entry.outcomeLabel}</span>
                        </span>
                      </div>
                      <div className="kf-entry-sub">
                        {formatDateShort(entry.activityAt)} · {categoryLabel(entry.category)} · {entry.assigneeLabel} · {entry.unitTitle}
                        {entry.executions.count > 0 ? ` · ${entry.executions.count} run${entry.executions.count === 1 ? '' : 's'}` : ''}
                        {entry.qa.status !== 'none' ? ` · QA: ${entry.qa.status.replace('_', ' ')}` : ''}
                      </div>
                      {entry.summary ? <div className="kf-entry-excerpt">{entry.summary}</div> : null}
                    </button>
                  );
                })}
                <div className="worklog-list-footer">
                  <span className="kf-count">
                    Showing {entries.length} of {result?.totalMatched ?? entries.length}
                    {result && result.totalAll !== result.totalMatched ? ` (${result.totalAll} total)` : ''}
                  </span>
                  {result?.hasMore ? (
                    <button
                      type="button"
                      className="btn"
                      disabled={loadingMore}
                      onClick={() => void fetchWorkLog(true)}
                      data-testid="worklog-load-more"
                    >
                      {loadingMore ? 'Loading…' : 'Load more'}
                    </button>
                  ) : null}
                </div>
              </>
            )}
          </div>

          <div ref={dossierRef} className="kf-entry-viewer" data-testid="worklog-dossier">
            {!selectedEntry ? (
              <div className="kf-empty">Select a task on the left to inspect its full execution, QA, and decision dossier.</div>
            ) : (
              <>
                <div className="kf-viewer-head">
                  <div>
                    <h3>{selectedEntry.title}</h3>
                    <div className="kf-entry-sub">
                      <code>{selectedEntry.taskId}</code>
                      {organizationName ? ` · ${organizationName}` : ''}
                    </div>
                  </div>
                  <div className="kf-toolbar-actions">
                    <span className="kf-badge is-muted">{categoryLabel(selectedEntry.category)}</span>
                    <span className={outcomeBadgeClass(selectedEntry.outcome)}>{selectedEntry.outcomeLabel}</span>
                    {selectedEntry.manualMilestoneId ? (
                      <>
                        <button
                          type="button"
                          className="kf-icon-btn is-info"
                          onClick={() => openEditMilestone(selectedEntry)}
                          title="Edit milestone"
                          aria-label="Edit milestone"
                          data-testid="worklog-edit-milestone-btn"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          className="kf-icon-btn is-danger"
                          onClick={() => void handleArchiveMilestone(selectedEntry.manualMilestoneId!)}
                          title="Archive milestone"
                          aria-label="Archive milestone"
                          data-testid="worklog-archive-milestone-btn"
                        >
                          <Archive size={15} />
                        </button>
                      </>
                    ) : null}
                    {selectedEntry.assigneeEmployeeId && selectedEntry.assigneeStatus !== 'former' && onOpenEmployeeDesk ? (
                      <button
                        type="button"
                        className="kf-icon-btn is-info"
                        onClick={() => onOpenEmployeeDesk(selectedEntry.assigneeEmployeeId!)}
                        title={`Open ${selectedEntry.assigneeLabel}'s Desk`}
                        aria-label={`Open ${selectedEntry.assigneeLabel}'s Desk`}
                        data-testid="worklog-jump-desk"
                      >
                        <UserRound size={15} />
                      </button>
                    ) : null}
                    {selectedEntry.workSpecId && onOpenWorkRequest ? (
                      <button
                        type="button"
                        className="kf-icon-btn is-accent"
                        onClick={() => onOpenWorkRequest(selectedEntry.workSpecId!)}
                        title={`Open Work Request ${selectedEntry.workSpecId}`}
                        aria-label="Open linked Work Request"
                        data-testid="worklog-jump-workspec"
                      >
                        <ClipboardCheck size={15} />
                      </button>
                    ) : null}
                    {selectedEntry.deliverableIds.length > 0 ? (
                      <button
                        type="button"
                        className="kf-icon-btn is-ok"
                        onClick={() => navigate('/deliverables')}
                        title={`Open Deliverables (${selectedEntry.deliverableIds.join(', ')})`}
                        aria-label="Open linked Deliverable"
                        data-testid="worklog-jump-deliverable"
                      >
                        <ExternalLink size={15} />
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className="kf-meta-strip">
                  <span className="kf-badge">{selectedEntry.assigneeLabel}</span>
                  <span className="kf-badge">{selectedEntry.unitTitle}</span>
                  <span className="kf-badge">{selectedEntry.workKind}</span>
                  <span className="kf-badge">lifecycle: {selectedEntry.lifecycle}</span>
                  {selectedEntry.priority ? <span className="kf-badge">priority: {selectedEntry.priority}</span> : null}
                  {selectedEntry.startedAt ? (
                    <span className="kf-badge" title="Started">
                      <Clock size={11} aria-hidden="true" /> {formatDateShort(selectedEntry.startedAt)}
                    </span>
                  ) : null}
                  {selectedEntry.completedAt ? (
                    <span className="kf-badge is-ok" title="Completed">
                      <CheckCircle2 size={11} aria-hidden="true" /> {formatDateShort(selectedEntry.completedAt)}
                    </span>
                  ) : null}
                  {selectedEntry.executions.liveVerified ? (
                    <span className="kf-badge is-ok">
                      <ShieldCheck size={11} aria-hidden="true" /> Live-verified
                    </span>
                  ) : null}
                </div>

                <div className="kf-viewer-body worklog-dossier-sections">
                  {selectedEntry.originatingPrompt ? (
                    <section className="worklog-section" data-testid="worklog-original-request">
                      <div className="worklog-section-head">
                        <h4>Original request</h4>
                        {selectedEntry.originatingPrompt.sentAt ? (
                          <span className="kf-entry-sub">
                            <Clock size={11} aria-hidden="true" /> {formatDateTime(selectedEntry.originatingPrompt.sentAt)}
                          </span>
                        ) : null}
                      </div>
                      <p className="worklog-prose worklog-prompt-text" data-testid="worklog-original-request-text">
                        {selectedEntry.originatingPrompt.text}
                      </p>
                      {selectedEntry.originatingPrompt.attachments && selectedEntry.originatingPrompt.attachments.length > 0 ? (
                        <div className="worklog-prompt-attachments" data-testid="worklog-original-request-attachments">
                          {selectedEntry.originatingPrompt.attachments.map((att) => (
                            <PromptAttachmentPreviewTile
                              key={att.id}
                              att={att}
                              onOpen={handleOpenWorkLogAttachment}
                            />
                          ))}
                        </div>
                      ) : null}
                    </section>
                  ) : null}

                  {(selectedEntry.description || selectedEntry.acceptanceCriteria) ? (
                    <section className="worklog-section">
                      <h4>Prompt & Acceptance Criteria</h4>
                      {selectedEntry.description ? <p className="worklog-prose">{selectedEntry.description}</p> : null}
                      {selectedEntry.acceptanceCriteria ? (
                        <div className="worklog-criteria">
                          <strong>Acceptance criteria:</strong> {selectedEntry.acceptanceCriteria}
                        </div>
                      ) : null}
                    </section>
                  ) : null}

                  <section className="worklog-section">
                    <h4>Executions ({selectedEntry.executions.count})</h4>
                    {selectedEntry.executions.count === 0 ? (
                      <p className="kf-entry-sub">No execution records linked to this assignment.</p>
                    ) : (
                      <>
                        <div className="kf-rel-chips">
                          {selectedEntry.executions.providers.map((provider) => (
                            <span key={provider} className="kf-badge">{provider}</span>
                          ))}
                          {selectedEntry.executions.totalLocalMs > 0 ? (
                            <span className="kf-badge">Duration: {formatDuration(selectedEntry.executions.totalLocalMs)}</span>
                          ) : null}
                          {selectedEntry.executions.totalTokens > 0 ? (
                            <span className="kf-badge">{selectedEntry.executions.totalTokens.toLocaleString()} tokens</span>
                          ) : null}
                          {(selectedEntry.executions.reportedCost > 0 || selectedEntry.executions.estimatedCost > 0) ? (
                            <span className="kf-badge">
                              Cost: ${(selectedEntry.executions.reportedCost || selectedEntry.executions.estimatedCost).toFixed(2)}
                            </span>
                          ) : null}
                        </div>
                        <ul className="worklog-compact-list">
                          {selectedEntry.executions.items.map((exec) => (
                            <li key={exec.id}>
                              <strong>{exec.title}</strong> — {exec.employeeLabel} · {exec.providerId}
                              {exec.modelId ? ` (${exec.modelId})` : ''} · {exec.processState}
                              {exec.liveVerified ? ' · live-verified' : ''}
                              {exec.localMs ? ` · ${formatDuration(exec.localMs)}` : ''}
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                  </section>

                  {selectedEntry.qa.status !== 'none' ? (
                    <section className="worklog-section">
                      <h4>QA Verification</h4>
                      <div className="kf-rel-chips">
                        <span className="kf-badge is-accent">Status: {selectedEntry.qa.status.replace('_', ' ')}</span>
                        {selectedEntry.qa.rounds > 0 ? (
                          <span className="kf-badge">
                            Round {selectedEntry.qa.rounds}
                            {selectedEntry.qa.maxRounds ? `/${selectedEntry.qa.maxRounds}` : ''}
                          </span>
                        ) : null}
                        {selectedEntry.qa.qaEmployeeLabel ? (
                          <span className="kf-badge">QA: {selectedEntry.qa.qaEmployeeLabel}</span>
                        ) : null}
                      </div>
                      {selectedEntry.qa.verdictSummary ? (
                        <p className="worklog-prose">{selectedEntry.qa.verdictSummary}</p>
                      ) : null}
                      {selectedEntry.qa.escalationReasons.length > 0 ? (
                        <div className="worklog-criteria">
                          <strong>Escalation reasons:</strong> {selectedEntry.qa.escalationReasons.join('; ')}
                        </div>
                      ) : null}
                    </section>
                  ) : null}

                  {(selectedEntry.git.branch || selectedEntry.git.commits.length > 0 || selectedEntry.git.changedFiles.length > 0) ? (
                    <section className="worklog-section">
                      <h4>Branch & Merge Metadata</h4>
                      <div className="kf-rel-chips">
                        {selectedEntry.git.branch ? (
                          <span className="kf-badge">
                            <GitBranch size={11} aria-hidden="true" /> {selectedEntry.git.branch}
                          </span>
                        ) : null}
                        {selectedEntry.git.merged ? <span className="kf-badge is-ok">Merged</span> : null}
                        {selectedEntry.git.commits.map((sha) => (
                          <span key={sha} className="kf-badge"><code>{sha.slice(0, 8)}</code></span>
                        ))}
                      </div>
                      {selectedEntry.git.changedFiles.length > 0 ? (
                        <ul className="worklog-compact-list">
                          {selectedEntry.git.changedFiles.map((file) => (
                            <li key={file}><code>{file}</code></li>
                          ))}
                        </ul>
                      ) : null}
                    </section>
                  ) : null}

                  {selectedEntry.attachments.length > 0 ? (
                    <section className="worklog-section">
                      <h4>Linked Attachments & Outputs</h4>
                      <div className="kf-rel-chips">
                        {selectedEntry.attachments.map((att) => (
                          <WorkLogAttachmentChip
                            key={`${att.kind}:${att.ref}`}
                            att={att}
                            onOpen={handleOpenWorkLogAttachment}
                          />
                        ))}
                      </div>
                    </section>
                  ) : null}

                  <section className="worklog-section">
                    <h4>Timeline ({selectedEntry.timeline.length})</h4>
                    {selectedEntry.timeline.length === 0 ? (
                      <p className="kf-entry-sub">No timeline events recorded for this assignment.</p>
                    ) : (
                      <ol className="worklog-timeline" data-testid="worklog-timeline">
                        {selectedEntry.timeline.map((item) => (
                          <li key={item.id} className="worklog-timeline-item">
                            <div className="worklog-timeline-head">
                              <span className="kf-badge">{timelineKindLabel(item.kind)}</span>
                              <span className="worklog-timeline-title">{item.title}</span>
                              <span className="kf-entry-sub">{formatDateTime(item.at)}</span>
                            </div>
                            {item.actorLabel || item.detail ? (
                              <div className="worklog-timeline-detail">
                                {item.actorLabel ? <strong>{item.actorLabel}: </strong> : null}
                                {item.detail}
                              </div>
                            ) : null}
                          </li>
                        ))}
                      </ol>
                    )}
                  </section>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {milestoneModalOpen ? (
        <ModalBackdrop
          onClose={() => setMilestoneModalOpen(false)}
          allowBackdropDismiss={!milestoneDirty}
          onBlockedDismiss={() => flashStatus('Save or cancel your milestone edits before closing.', 'warning')}
        >
          <div
            className="modal-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="worklog-milestone-modal-title"
            onClick={(e) => e.stopPropagation()}
            data-testid="worklog-milestone-modal"
          >
            <div className="modal-header">
              <h3 id="worklog-milestone-modal-title">
                {editingMilestoneId ? 'Edit Company Milestone' : 'Log Company Milestone'}
              </h3>
            </div>
            <form onSubmit={(e) => void handleSaveMilestone(e)} className="worklog-milestone-form">
              <label className="worklog-milestone-field">
                <span>Title</span>
                <input
                  type="text"
                  className="kf-input"
                  required
                  maxLength={200}
                  value={msTitle}
                  onChange={(e) => setMsTitle(e.target.value)}
                  placeholder="e.g., Signed Series A or Shipped v2.0"
                  data-testid="worklog-ms-title"
                />
              </label>
              <div className="worklog-milestone-row">
                <label className="worklog-milestone-field">
                  <span>Date</span>
                  <input
                    type="date"
                    className="kf-input"
                    required
                    value={msDate}
                    onChange={(e) => setMsDate(e.target.value)}
                    data-testid="worklog-ms-date"
                  />
                </label>
                <label className="worklog-milestone-field">
                  <span>Category</span>
                  <select
                    className="kf-select"
                    value={msCategory}
                    onChange={(e) => setMsCategory(e.target.value as ManualMilestoneCategory)}
                    data-testid="worklog-ms-category"
                  >
                    {MANUAL_CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="worklog-milestone-field">
                <span>Summary</span>
                <textarea
                  className="kf-textarea"
                  rows={3}
                  value={msSummary}
                  onChange={(e) => setMsSummary(e.target.value)}
                  placeholder="Short executive summary of what happened and why it matters…"
                  data-testid="worklog-ms-summary"
                />
              </label>
              <label className="worklog-milestone-field">
                <span>Linked entity reference (optional)</span>
                <input
                  type="text"
                  className="kf-input"
                  value={msEntityRef}
                  onChange={(e) => setMsEntityRef(e.target.value)}
                  placeholder="e.g., MMG-PROJ-… or MMG-LEAD-…"
                  data-testid="worklog-ms-entity-ref"
                />
              </label>
              <div className="worklog-milestone-actions">
                <button
                  type="button"
                  className="btn"
                  onClick={() => setMilestoneModalOpen(false)}
                  disabled={msSaving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={msSaving || !msTitle.trim() || !msDate}
                  data-testid="worklog-ms-save"
                >
                  {msSaving ? 'Saving…' : editingMilestoneId ? 'Save changes' : 'Log milestone'}
                </button>
              </div>
            </form>
          </div>
        </ModalBackdrop>
      ) : null}

      <ChatAttachmentLightbox
        item={lightboxItem}
        onClose={() => setLightboxItem(null)}
        onOpenExternal={handleOpenExternalAttachment}
      />
    </div>
  );
}
