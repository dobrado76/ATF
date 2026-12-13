import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ExternalLink, FolderOpen, FolderSearch, X } from 'lucide-react';
import { LEGACY_MARKETING_CHANNELS, MARKETING_CHANNELS } from '@mmg/schemas';
import type { EntityDetail, FindingRow, SaveEntityResult } from '../../shared/contracts';
import { formatLabel } from '../lib/formatLabel';
import { TASK_COLOR_DEFAULT, TASK_COLOR_PRESETS, normalizeTaskColor } from '../lib/taskColor';
import { TASK_FIELD_DEFS, TASK_PRIORITIES, pruneTaskRecord } from '../lib/taskFields';
import {
  fromDatetimeLocalValue,
  REMINDER_PRESETS_MINUTES,
  reminderLabel,
  toDatetimeLocalValue,
} from '../lib/datetimeLocal';
import { useAssigneeDirectory } from '../lib/taskAssignee';
import { useAppStore } from '../state/appStore';
import { flashStatus } from '../state/statusBar';
import { MarketingChannelSelector } from '../modules/campaigns/MarketingChannelSelector';
import { AssetExternalLinksEditor } from './AssetExternalLinksEditor';
import { CampaignDeliverablesEditor } from './CampaignDeliverablesEditor';

type Field =
  | { key: string; label: string; kind: 'text' | 'date' | 'datetime' | 'number' | 'ipSelect' | 'projectSelect' | 'assetMultiSelect' | 'color' | 'url' | 'folder' | 'checkbox'; fullWidth?: boolean; whenAssetTypes?: string[] }
  | { key: string; label: string; kind: 'textarea'; rows?: number; fullWidth?: boolean }
  | { key: string; label: string; kind: 'select'; options: string[] }
  | { key: string; label: string; kind: 'employeeSelect' }
  | { key: string; label: string; kind: 'stringArray' }
  | { key: string; label: string; kind: 'marketingChannelMultiSelect' }
  | { key: string; label: string; kind: 'reminders' }
  | { key: string; label: string; kind: 'objectArray'; itemFields: Array<{ key: string; label: string }> };

export type EntityEditorDraftApi = {
  draft: Record<string, unknown>;
  setValue: (key: string, value: unknown) => void;
  setAssignmentField: (key: string, value: unknown) => void;
};

const PRIORITY: string[] = [...TASK_PRIORITIES];

/** Ctrl/Cmd+S belongs to whichever editor contains the focused field. */
function shortcutTarget(event: KeyboardEvent, root: HTMLElement): 'this' | 'other' | 'foreign' | 'page' {
  const target = event.target;
  if (target instanceof Node && root.contains(target)) return 'this';
  if (!(target instanceof Element)) return 'page';
  if (target.closest('[data-entity-editor]')) return 'other';
  if (target.closest('.mmg-wysiwyg, .cm-editor, input, textarea, select, [contenteditable="true"]')) return 'foreign';
  return 'page';
}

/** Lift legacy extensions.catalogCode into first-class `code` for editing. */
function hydrateRecord(record: Record<string, unknown>): Record<string, unknown> {
  if (record.entityType !== 'asset') return record;
  if (typeof record.code === 'string' && record.code.trim()) return record;
  const extensions = record.extensions;
  if (extensions && typeof extensions === 'object' && !Array.isArray(extensions)) {
    const catalogCode = (extensions as Record<string, unknown>).catalogCode;
    if (typeof catalogCode === 'string' && catalogCode.trim()) {
      return { ...record, code: catalogCode.trim() };
    }
  }
  return record;
}

const ASSET_FIELDS: Field[] = [
  { key: 'title', label: 'Title', kind: 'text' },
  { key: 'code', label: 'Code', kind: 'text' },
  { key: 'ipId', label: 'IP class', kind: 'ipSelect' },
  {
    key: 'assetType',
    label: 'Asset type',
    kind: 'select',
    options: [
      'software', 'website', 'documentation', 'scientific_paper', 'article',
      'book', 'book_series', 'media_collection', 'video', 'diagram', 'other',
    ],
  },
  {
    key: 'status',
    label: 'Status',
    kind: 'select',
    options: [
      'idea', 'research', 'drafting', 'active_development', 'review',
      'ready', 'published', 'maintained', 'superseded', 'archived',
    ],
  },
  { key: 'priority', label: 'Priority', kind: 'select', options: PRIORITY },
];

const PUBLICATION_FIELDS: Field[] = [
  { key: 'title', label: 'Title', kind: 'text' },
  { key: 'assetId', label: 'Asset ID', kind: 'text' },
  {
    key: 'platform',
    label: 'Platform',
    kind: 'select',
    options: [
      'mmg_website', 'medium', 'substack', 'zenodo', 'orcid', 'researchgate',
      'philarchive', 'google_scholar', 'ssrn', 'github', 'book_retailer', 'other',
    ],
  },
  { key: 'status', label: 'Status', kind: 'select', options: ['draft', 'scheduled', 'published', 'failed', 'withdrawn'] },
  { key: 'url', label: 'URL', kind: 'text' },
  { key: 'doi', label: 'DOI', kind: 'text' },
  { key: 'publishedAt', label: 'Published at', kind: 'date' },
];

const PROMOTION_FIELDS: Field[] = [
  { key: 'title', label: 'Title', kind: 'text' },
  { key: 'assetId', label: 'Asset ID', kind: 'text' },
  { key: 'campaignId', label: 'Campaign ID', kind: 'text' },
  {
    key: 'channel',
    label: 'Channel',
    kind: 'select',
    options: [...MARKETING_CHANNELS, ...LEGACY_MARKETING_CHANNELS],
  },
  { key: 'status', label: 'Status', kind: 'select', options: ['planned', 'scheduled', 'published', 'failed', 'cancelled'] },
  { key: 'destinationKey', label: 'Destination key', kind: 'text' },
  { key: 'body', label: 'Post copy', kind: 'textarea', rows: 6 },
  { key: 'callToAction', label: 'Call to action', kind: 'textarea', rows: 2 },
  { key: 'targetUrl', label: 'Target URL', kind: 'url' },
  { key: 'scheduledAt', label: 'Scheduled at', kind: 'datetime' },
  { key: 'url', label: 'Published URL', kind: 'url' },
  { key: 'publishedAt', label: 'Published at', kind: 'datetime' },
];

const PROJECT_FIELDS: Field[] = [
  { key: 'title', label: 'Title', kind: 'text' },
  { key: 'ipId', label: 'IP class', kind: 'ipSelect' },
  { key: 'status', label: 'Status', kind: 'select', options: ['planned', 'active', 'blocked', 'paused', 'completed', 'archived'] },
  { key: 'priority', label: 'Priority', kind: 'select', options: PRIORITY },
  { key: 'health', label: 'Health', kind: 'select', options: ['on_track', 'attention', 'at_risk', 'blocked', 'paused', 'completed'] },
  { key: 'phase', label: 'Phase', kind: 'text' },
  { key: 'nextAction', label: 'Next action', kind: 'text' },
];

const SPRINT_FIELDS: Field[] = [
  { key: 'title', label: 'Title', kind: 'text' },
  { key: 'status', label: 'Status', kind: 'select', options: ['planned', 'active', 'completed', 'archived'] },
  { key: 'goal', label: 'Goal', kind: 'textarea', rows: 3, fullWidth: true },
  { key: 'projectId', label: 'Project', kind: 'projectSelect' },
  { key: 'ipId', label: 'IP class', kind: 'ipSelect' },
  { key: 'startAt', label: 'Start', kind: 'datetime' },
  { key: 'endAt', label: 'End', kind: 'datetime' },
  { key: 'capacityHours', label: 'Capacity (hours)', kind: 'text' },
  { key: 'summary', label: 'Summary', kind: 'textarea', rows: 3, fullWidth: true },
];

export const TASK_FIELDS: Field[] = TASK_FIELD_DEFS.map((field) =>
  field.kind === 'select' ? { ...field, options: [...field.options] } : { ...field },
);

const RELATIONSHIP_FIELDS: Field[] = [
  {
    key: 'relationshipType',
    label: 'Type',
    kind: 'select',
    options: [
      'explained_by', 'explains', 'derived_from', 'belongs_to_series',
      'implements', 'hosts', 'promotes', 'related_media', 'other',
    ],
  },
];

const CAMPAIGN_FIELDS: Field[] = [
  { key: 'title', label: 'Title', kind: 'text' },
  { key: 'ipId', label: 'IP class', kind: 'ipSelect' },
  { key: 'projectId', label: 'Project', kind: 'projectSelect' },
  { key: 'status', label: 'Status', kind: 'select', options: ['planned', 'active', 'completed', 'cancelled', 'archived'] },
  { key: 'approvalState', label: 'Approval', kind: 'select', options: ['draft', 'pending_review', 'approved', 'rejected'] },
  { key: 'startsAt', label: 'Starts at', kind: 'date' },
  { key: 'endsAt', label: 'Ends at', kind: 'date' },
  { key: 'assetIds', label: 'Source assets', kind: 'assetMultiSelect' },
  { key: 'channels', label: 'Channels', kind: 'marketingChannelMultiSelect' },
  { key: 'objective', label: 'Objective', kind: 'textarea', rows: 2 },
  { key: 'audience', label: 'Audience', kind: 'textarea', rows: 2 },
  { key: 'keyMessage', label: 'Key message', kind: 'textarea', rows: 3 },
  { key: 'callToAction', label: 'Call to action', kind: 'textarea', rows: 2 },
  { key: 'notes', label: 'Notes', kind: 'textarea', rows: 4 },
];

const IP_FIELDS: Field[] = [
  { key: 'title', label: 'Title', kind: 'text' },
  { key: 'status', label: 'Status', kind: 'select', options: ['idea', 'active', 'maintained', 'paused', 'archived'] },
  { key: 'classification', label: 'Access classification', kind: 'text' },
];

const COMPANY_FIELDS: Field[] = [
  { key: 'name', label: 'Name', kind: 'text' },
  { key: 'status', label: 'Status', kind: 'text' },
];

const SOURCE_FIELDS: Field[] = [
  { key: 'title', label: 'Title', kind: 'text' },
  { key: 'assetId', label: 'Asset ID', kind: 'text' },
  {
    key: 'sourceType',
    label: 'Source type',
    kind: 'select',
    options: ['git_repository', 'local_file', 'managed_file', 'website', 'doi', 'url', 'other'],
  },
  {
    key: 'managementMode',
    label: 'Management',
    kind: 'select',
    options: ['managed', 'external_reference'],
  },
  { key: 'authority', label: 'Authority', kind: 'text' },
];

const JOB_REQUEST_FIELDS: Field[] = [
  { key: 'title', label: 'Title', kind: 'text', fullWidth: true },
  { key: 'description', label: 'Description', kind: 'textarea', rows: 10 },
  { key: 'url', label: 'Job URL', kind: 'url' },
  { key: 'workingFolder', label: 'Assets folder', kind: 'folder' },
  { key: 'jobType', label: 'Job type', kind: 'text' },
  {
    key: 'status',
    label: 'Status',
    kind: 'select',
    options: ['draft', 'open', 'sourcing', 'evaluating', 'awarded', 'closed', 'cancelled'],
  },
  { key: 'priority', label: 'Priority', kind: 'select', options: PRIORITY },
  { key: 'ipId', label: 'IP class', kind: 'ipSelect' },
  { key: 'assetId', label: 'Asset ID', kind: 'text' },
  { key: 'budgetMin', label: 'Budget min', kind: 'number' },
  { key: 'budgetMax', label: 'Budget max', kind: 'number' },
  { key: 'currency', label: 'Currency', kind: 'text' },
  { key: 'deadline', label: 'Deadline', kind: 'date' },
  { key: 'rightsRequired', label: 'Rights required', kind: 'text' },
  { key: 'tags', label: 'Tags', kind: 'stringArray' },
];

const PROVIDER_FIELDS: Field[] = [
  { key: 'title', label: 'Title', kind: 'text' },
  { key: 'providerType', label: 'Provider type', kind: 'text' },
  {
    key: 'status',
    label: 'Status',
    kind: 'select',
    options: ['prospect', 'active', 'preferred', 'on_hold', 'blocked', 'archived'],
  },
  { key: 'skills', label: 'Skills', kind: 'stringArray' },
  { key: 'platforms', label: 'Platforms', kind: 'stringArray' },
  { key: 'contactEmail', label: 'Contact email', kind: 'text' },
  { key: 'website', label: 'Website', kind: 'text' },
  { key: 'rating', label: 'Rating (0–5)', kind: 'number' },
  { key: 'notes', label: 'Notes', kind: 'textarea' },
  { key: 'tags', label: 'Tags', kind: 'stringArray' },
];

const ENGAGEMENT_FIELDS: Field[] = [
  { key: 'title', label: 'Title', kind: 'text' },
  { key: 'providerId', label: 'Provider ID', kind: 'text' },
  { key: 'jobRequestId', label: 'Job request ID', kind: 'text' },
  { key: 'proposalId', label: 'Proposal ID', kind: 'text' },
  {
    key: 'status',
    label: 'Status',
    kind: 'select',
    options: ['draft', 'active', 'on_hold', 'completed', 'terminated'],
  },
  { key: 'startDate', label: 'Start', kind: 'date' },
  { key: 'endDate', label: 'End', kind: 'date' },
  { key: 'contractAmount', label: 'Contract amount', kind: 'number' },
  { key: 'currency', label: 'Currency', kind: 'text' },
  { key: 'notes', label: 'Notes', kind: 'textarea' },
];

function fieldsFor(entityType: string): Field[] {
  switch (entityType) {
    case 'asset': return ASSET_FIELDS;
    case 'publication': return PUBLICATION_FIELDS;
    case 'promotion': return PROMOTION_FIELDS;
    case 'project': return PROJECT_FIELDS;
    case 'sprint': return SPRINT_FIELDS;
    case 'task': return TASK_FIELDS;
    case 'relationship': return RELATIONSHIP_FIELDS;
    case 'campaign': return CAMPAIGN_FIELDS;
    case 'ip': return IP_FIELDS;
    case 'company': return COMPANY_FIELDS;
    case 'source': return SOURCE_FIELDS;
    case 'job_request': return JOB_REQUEST_FIELDS;
    case 'provider': return PROVIDER_FIELDS;
    case 'engagement': return ENGAGEMENT_FIELDS;
    default: return [{ key: 'title', label: 'Title', kind: 'text' }];
  }
}

function toStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map((v) => String(v)) : [];
}

export function EntityEditor({
  detail,
  onSaved,
  onRemoved,
  onCancel,
  /**
   * When true, successful Save dismisses the editor via onCancel (same as Cancel).
   * Defaults to true whenever onCancel is provided — panel editors must close on Save.
   * Pass false only for persistent panes that stay open after save (e.g. Records).
   */
  closeAfterSave,
  onDirtyChange,
  afterTitleSlot,
  beforeFooterSlot,
  footerExtra,
  detailsLabel,
  compactLayout = false,
  hideRawJson = false,
  hideOpenInEditor = false,
  disabledFieldKeys = [],
}: {
  detail: EntityDetail;
  onSaved: (detail: EntityDetail) => void;
  onRemoved?: () => void;
  /** Dismisses the editor (Cancel, and Save when closeAfterSave is active). */
  onCancel?: () => void;
  /** Override dismiss-on-save. Defaults to true whenever onCancel is provided. */
  closeAfterSave?: boolean;
  /** Notify parent overlays (e.g. ModalBackdrop) when dirty state changes. */
  onDirtyChange?: (dirty: boolean) => void;
  /** Optional content rendered right after the Title field (e.g. Original Prompt & Assignment Brief). */
  afterTitleSlot?: ReactNode | ((api: EntityEditorDraftApi) => ReactNode);
  /** Optional content rendered inside the scrollable body above the action footer. */
  beforeFooterSlot?: ReactNode;
  /** Optional extra actions rendered in the bottom footer toolbar. */
  footerExtra?: ReactNode;
  /** When set, groups non-title metadata fields in a collapsible section with this heading. */
  detailsLabel?: string;
  /** Uses a flex-column modal layout with scrollable body and pinned footer. */
  compactLayout?: boolean;
  /** Hides the Raw JSON toggle and shows a standard X close icon button in the header. */
  hideRawJson?: boolean;
  /** Hides the "Open in editor" button in the footer. */
  hideOpenInEditor?: boolean;
  /** Field keys rendered read-only (e.g. description while a Softeng run is executing). */
  disabledFieldKeys?: string[];
}) {
  const refresh = useAppStore((s) => s.refresh);
  const ips = useAppStore((s) => s.ips);
  const assets = useAppStore((s) => s.assets);
  const projects = useAppStore((s) => s.projects);
  const [draft, setDraft] = useState<Record<string, unknown>>(() => hydrateRecord(detail.record));
  const [revision, setRevision] = useState(detail.revision);
  const [dirty, setDirty] = useState(false);
  const [conflict, setConflict] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [rawMode, setRawMode] = useState(false);
  const [rawText, setRawText] = useState('');
  const [rawError, setRawError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const savingRef = useRef(false);
  const saveRef = useRef<() => Promise<void>>(async () => {});
  const editorRef = useRef<HTMLElement | null>(null);

  const dismissAfterSave = closeAfterSave ?? Boolean(onCancel);
  const onCancelRef = useRef(onCancel);
  const onSavedRef = useRef(onSaved);
  const onDirtyChangeRef = useRef(onDirtyChange);
  const dismissAfterSaveRef = useRef(dismissAfterSave);
  onCancelRef.current = onCancel;
  onSavedRef.current = onSaved;
  onDirtyChangeRef.current = onDirtyChange;
  dismissAfterSaveRef.current = dismissAfterSave;

  useEffect(() => {
    onDirtyChangeRef.current?.(dirty);
  }, [dirty]);

  const fields = useMemo(() => fieldsFor(detail.summary.entityType), [detail.summary.entityType]);
  const assignees = useAssigneeDirectory(detail.summary.entityType === 'task');
  const visibleFields = useMemo(() => {
    const assetType = String(draft.assetType ?? '');
    const hasIp = Boolean(String(draft.ipId ?? '').trim());
    return fields.filter((field) => {
      if (!('whenAssetTypes' in field) || !field.whenAssetTypes?.length) {
        // Todo-style tasks: hide Asset until an IP is attached.
        if (detail.summary.entityType === 'task' && field.key === 'assetId' && !hasIp) {
          return false;
        }
        return true;
      }
      return field.whenAssetTypes.includes(assetType);
    });
  }, [fields, draft.assetType, draft.ipId, detail.summary.entityType]);

  useEffect(() => {
    let cancelled = false;
    setDraft(hydrateRecord(detail.record));
    setRevision(detail.revision);
    setDirty(false);
    setConflict(null);
    setRawMode(false);
    void (async () => {
      const recovery = await window.mmg.drafts.get(detail.summary.id);
      if (cancelled || !recovery) return;
      setDraft(hydrateRecord(recovery.record));
      setRevision(recovery.expectedRevision);
      setDirty(true);
      flashStatus('Recovered unsaved draft from previous session.');
    })();
    return () => {
      cancelled = true;
    };
  }, [detail.summary.id, detail.revision, detail.record]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirty) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      if (event.key.toLowerCase() !== 's') return;
      const root = editorRef.current;
      if (!root || !root.isConnected) return;
      const where = shortcutTarget(event, root);
      if (where === 'other' || where === 'foreign') return;
      if (where === 'page') {
        const editors = document.querySelectorAll('[data-entity-editor]');
        if (editors.item(editors.length - 1) !== root) return;
      }
      event.preventDefault();
      if (event.repeat) return;
      void saveRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const setValue = (key: string, value: unknown) => {
    setDraft((prev) => {
      const next = { ...prev, [key]: value };
      if (detail.summary.entityType === 'task' && key === 'ipId' && !value) {
        next.assetId = null;
      }
      return next;
    });
    setDirty(true);
    setSaveError(null);
  };

  const setAssignmentField = (key: string, value: unknown) => {
    setDraft((prev) => {
      const base =
        prev.assignment && typeof prev.assignment === 'object' && !Array.isArray(prev.assignment)
          ? { ...(prev.assignment as Record<string, unknown>) }
          : {};
      return { ...prev, assignment: { ...base, [key]: value } };
    });
    setDirty(true);
    setSaveError(null);
  };

  const draftApi: EntityEditorDraftApi = { draft, setValue, setAssignmentField };
  const renderedAfterTitle =
    typeof afterTitleSlot === 'function' ? afterTitleSlot(draftApi) : afterTitleSlot;
  const disabledFields = new Set(disabledFieldKeys);

  const persistDraft = async (record: Record<string, unknown>) => {
    await window.mmg.drafts.save({
      id: `draft-${detail.summary.id}`,
      entityId: detail.summary.id,
      entityType: detail.summary.entityType,
      targetPath: detail.absolutePath,
      record,
      expectedRevision: revision,
    });
  };

  const pruneRecord = pruneTaskRecord;

  const commit = async (record: Record<string, unknown>): Promise<boolean> => {
    if (savingRef.current) return false;
    savingRef.current = true;
    setSaving(true);
    setConflict(null);
    setSaveError(null);
    try {
      const cleaned = pruneRecord(record);
      try {
        await persistDraft(cleaned);
      } catch {
        /* recovery draft is best-effort; never block canonical save */
      }
      const result: SaveEntityResult = await window.mmg.entities.save({
        id: detail.summary.id,
        record: cleaned,
        expectedRevision: revision,
      });

      if (!result.ok) {
        if (result.code === 'stale_revision') {
          setConflict(result.currentRevision ?? 'unknown');
          flashStatus(result.message, 'warning');
          return false;
        }
        const details =
          result.findings?.map((f: FindingRow) => f.message).filter(Boolean).join('; ') ||
          result.message ||
          'Save failed';
        setSaveError(details);
        flashStatus(details, 'error');
        return false;
      }

      try {
        await window.mmg.drafts.discard(detail.summary.id);
      } catch {
        /* ignore */
      }
      setDirty(false);
      flashStatus('Saved.', 'success');

      // Panel editors always leave after a successful save. onSaved updates the
      // parent record; onCancel is what unmounts the form.
      try {
        onSavedRef.current(result.detail);
      } catch (err) {
        console.error(err);
      }
      if (dismissAfterSaveRef.current && onCancelRef.current) {
        onCancelRef.current();
      } else {
        setRevision(result.detail.revision);
        setDraft(hydrateRecord(result.detail.record));
      }
      void refresh().catch(() => {
        /* list refresh is best-effort after a successful save */
      });
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setSaveError(message);
      flashStatus(message, 'error');
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const save = async () => {
    if (savingRef.current) return;
    // Clean primary action is Close. A dirty one writes, then closes the same way.
    if (!dirty && dismissAfterSaveRef.current) {
      onCancelRef.current?.();
      return;
    }

    if (rawMode) {
      try {
        const parsed = JSON.parse(rawText) as Record<string, unknown>;
        setRawError(null);
        await commit(parsed);
      } catch (err) {
        setRawError(`Invalid JSON: ${String(err)}`);
      }
      return;
    }

    await commit(draft);
  };
  saveRef.current = save;

  const reloadDisk = async () => {
    const latest = await window.mmg.entities.get(detail.summary.id);
    if (!latest) return;
    setDraft(hydrateRecord(latest.record));
    setRevision(latest.revision);
    setDirty(false);
    setConflict(null);
    flashStatus('Reloaded from disk.');
    onSaved(latest);
  };

  const cancel = async () => {
    setDraft(hydrateRecord(detail.record));
    setRevision(detail.revision);
    setDirty(false);
    setConflict(null);
    setRawMode(false);
    await window.mmg.drafts.discard(detail.summary.id);
    onCancel?.();
  };

  const softArchive = async () => {
    if (!window.confirm(`Archive "${detail.summary.title ?? detail.summary.id}"? It will be hidden by default (status = archived).`)) {
      return;
    }
    await commit({ ...draft, status: 'archived' });
  };

  const remove = async () => {
    if (!window.confirm(`Delete "${detail.summary.title ?? detail.summary.id}"? It will be moved to the library .trash/ folder (recoverable).`)) {
      return;
    }
    const result = await window.mmg.entities.remove(detail.summary.id, 'delete');
    if (result.ok) {
      try {
        await window.mmg.drafts.discard(detail.summary.id);
      } catch {
        /* ignore */
      }
      flashStatus('Deleted.');
      onRemoved?.();
      // Do not refresh global collections here — parents update from onRemoved.
      // A post-delete list refresh was the calendar ghost source.
    } else {
      flashStatus(result.message ?? 'Delete failed');
    }
  };

  const enterRaw = () => {
    setRawText(JSON.stringify(draft, null, 2));
    setRawError(null);
    setRawMode(true);
  };

  const renderField = (field: Field) => {
    const fieldStyle =
      field.kind === 'textarea' ||
      field.kind === 'url' ||
      field.kind === 'folder' ||
      field.kind === 'assetMultiSelect' ||
      field.kind === 'marketingChannelMultiSelect' ||
      field.kind === 'reminders' ||
      (field.kind === 'text' && field.fullWidth)
        ? { gridColumn: '1 / -1' }
        : undefined;

    if (field.kind === 'reminders') {
      return (
        <div key={field.key} className="form-field" style={fieldStyle}>
          <span>{field.label}</span>
          <div className="reminder-preset-grid">
            {REMINDER_PRESETS_MINUTES.map((mins) => {
              const selected = Array.isArray(draft.reminders)
                ? draft.reminders.some(
                    (r) =>
                      r &&
                      typeof r === 'object' &&
                      (r as { minutesBefore?: number }).minutesBefore === mins,
                  )
                : false;
              return (
                <label key={mins} className="form-field reminder-preset-option">
                  <input
                    type="checkbox"
                    checked={selected}
                    onChange={(e) => {
                      const current = Array.isArray(draft.reminders)
                        ? [...(draft.reminders as Array<Record<string, unknown>>)]
                        : [];
                      let next: Array<Record<string, unknown>>;
                      if (e.target.checked) {
                        next = [...current.filter((r) => r.minutesBefore !== mins), { minutesBefore: mins }];
                      } else {
                        next = current.filter((r) => r.minutesBefore !== mins);
                      }
                      setValue('reminders', next.length ? next : null);
                    }}
                  />
                  <span>{reminderLabel(mins)}</span>
                </label>
              );
            })}
          </div>
        </div>
      );
    }

    return (
    <label
      key={field.key}
      className="form-field"
      style={fieldStyle}
    >
      <span>{field.label}</span>
      {field.kind === 'employeeSelect' ? (
        <select
          value={String(draft[field.key] ?? '')}
          onChange={(e) => setValue(field.key, e.target.value || null)}
        >
          <option value="">Unassigned</option>
          {(() => {
            const current = String(draft[field.key] ?? '');
            const choices = assignees.people
              .filter((person) => person.status !== 'disabled' || person.id === current)
              .map((person) => ({ id: person.id, label: assignees.label(person.id) }))
              .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }));
            const known = choices.some((choice) => choice.id === current);
            return (
              <>
                {current && !known ? <option value={current}>{current}</option> : null}
                {choices.map((choice) => (
                  <option key={choice.id} value={choice.id}>{choice.label}</option>
                ))}
              </>
            );
          })()}
        </select>
      ) : field.kind === 'select' ? (
        <select
          value={String(draft[field.key] ?? '')}
          onChange={(e) => setValue(field.key, e.target.value || null)}
        >
          <option value="">—</option>
          {field.options.map((opt) => (
            <option key={opt} value={opt}>
              {formatLabel(opt)}
            </option>
          ))}
        </select>
      ) : field.kind === 'ipSelect' ? (
        <select
          value={String(draft[field.key] ?? '')}
          onChange={(e) => setValue(field.key, e.target.value || null)}
        >
          <option value="">{detail.summary.entityType === 'task' ? 'No IP' : 'Select IP class…'}</option>
          {[...ips]
            .filter((ip) => ip.status !== 'archived')
            .sort((a, b) =>
              (a.title ?? a.id).localeCompare(b.title ?? b.id, undefined, {
                sensitivity: 'base',
              }),
            )
            .map((ip) => (
              <option key={ip.id} value={ip.id}>
                {ip.title ?? ip.id}
              </option>
            ))}
        </select>
      ) : field.kind === 'projectSelect' ? (
        <select
          value={String(draft[field.key] ?? '')}
          onChange={(e) => setValue(field.key, e.target.value || null)}
        >
          <option value="">No project</option>
          {[...projects]
            .filter((project) => project.status !== 'archived')
            .sort((a, b) =>
              (a.title ?? a.id).localeCompare(b.title ?? b.id, undefined, {
                sensitivity: 'base',
              }),
            )
            .map((project) => (
              <option key={project.id} value={project.id}>
                {project.title ?? project.id}
              </option>
            ))}
        </select>
      ) : field.kind === 'assetMultiSelect' ? (
        <select
          multiple
          size={Math.min(
            8,
            Math.max(
              4,
              assets.filter((asset) => asset.status !== 'archived').length,
            ),
          )}
          value={toStringArray(draft[field.key])}
          onChange={(e) =>
            setValue(
              field.key,
              Array.from(e.currentTarget.selectedOptions, (option) => option.value),
            )
          }
        >
          {[...assets]
            .filter((asset) => asset.status !== 'archived')
            .sort((a, b) =>
              (a.title ?? a.id).localeCompare(b.title ?? b.id, undefined, {
                sensitivity: 'base',
              }),
            )
            .map((asset) => (
              <option key={asset.id} value={asset.id}>
                {asset.title ?? asset.id}
              </option>
            ))}
        </select>
      ) : field.kind === 'marketingChannelMultiSelect' ? (
        <MarketingChannelSelector
          value={toStringArray(draft[field.key])}
          onChange={(next) => setValue(field.key, next)}
        />
      ) : field.kind === 'textarea' ? (
        <textarea
          value={String(draft[field.key] ?? '')}
          onChange={(e) => setValue(field.key, e.target.value)}
          rows={field.rows ?? 4}
          disabled={disabledFields.has(field.key)}
          data-testid={field.key === 'description' ? 'task-description-input' : undefined}
        />
      ) : field.kind === 'url' ? (
        <div className="path-field-row">
          <input
            type="url"
            value={String(draft[field.key] ?? '')}
            onChange={(e) => setValue(field.key, e.target.value.trim() || null)}
            placeholder="https://…"
          />
          <button
            type="button"
            className="btn icon"
            disabled={!String(draft[field.key] ?? '').trim()}
            title="Open in browser"
            aria-label="Open in browser"
            onClick={() => {
              void (async () => {
                const res = await window.mmg.shell.openExternalUrl(String(draft[field.key]));
                if (!res.ok) flashStatus(res.message ?? 'Could not open URL', 'error');
              })();
            }}
          >
            <ExternalLink size={15} strokeWidth={1.75} aria-hidden />
          </button>
          <button
            type="button"
            className="btn icon"
            disabled={!draft[field.key]}
            title="Clear URL"
            aria-label="Clear URL"
            onClick={() => setValue(field.key, null)}
          >
            <X size={15} strokeWidth={1.75} aria-hidden />
          </button>
        </div>
      ) : field.kind === 'folder' ? (
        <div className="path-field-row">
          <input
            type="text"
            value={String(draft[field.key] ?? '')}
            onChange={(e) => setValue(field.key, e.target.value.trim() || null)}
            placeholder="Absolute folder path"
            spellCheck={false}
          />
          <button
            type="button"
            className="btn icon"
            title="Browse for folder"
            aria-label="Browse for folder"
            onClick={() => {
              void (async () => {
                const picked = await window.mmg.shell.pickDirectory({
                  title: `Select ${field.label.toLowerCase()}`,
                });
                if (picked) setValue(field.key, picked);
              })();
            }}
          >
            <FolderSearch size={15} strokeWidth={1.75} aria-hidden />
          </button>
          <button
            type="button"
            className="btn icon"
            disabled={!String(draft[field.key] ?? '').trim()}
            title="Open folder"
            aria-label="Open folder"
            onClick={() => {
              void (async () => {
                const res = await window.mmg.shell.revealAbsolute(String(draft[field.key]));
                if (!res.ok) flashStatus(res.message ?? 'Could not reveal folder', 'error');
              })();
            }}
          >
            <FolderOpen size={15} strokeWidth={1.75} aria-hidden />
          </button>
          <button
            type="button"
            className="btn icon"
            disabled={!draft[field.key]}
            title="Clear folder"
            aria-label="Clear folder"
            onClick={() => setValue(field.key, null)}
          >
            <X size={15} strokeWidth={1.75} aria-hidden />
          </button>
        </div>
      ) : field.kind === 'checkbox' ? (
        <input
          type="checkbox"
          checked={Boolean(draft[field.key])}
          onChange={(e) => {
            const on = e.target.checked;
            if (field.key === 'allDay') {
              setDraft((prev) => {
                const next: Record<string, unknown> = {
                  ...prev,
                  allDay: on,
                };
                if (on) {
                  const startDay = String(prev.scheduledStart ?? '').slice(0, 10);
                  const endDay = String(prev.scheduledEnd ?? prev.scheduledStart ?? '').slice(0, 10);
                  if (startDay) {
                    next.scheduledStart = `${startDay}T00:00:00.000Z`;
                    next.scheduledEnd = `${(endDay || startDay)}T23:59:59.999Z`;
                  }
                }
                return next;
              });
              setDirty(true);
              setSaveError(null);
              return;
            }
            setValue(field.key, on);
          }}
        />
      ) : field.kind === 'datetime' ? (
        <div className="date-field-row">
          <input
            type="datetime-local"
            value={toDatetimeLocalValue(
              draft[field.key] == null || draft[field.key] === ''
                ? ''
                : String(draft[field.key]),
            )}
            onChange={(e) => {
              const v = e.target.value;
              if (!v) {
                setValue(field.key, null);
                return;
              }
              setValue(field.key, fromDatetimeLocalValue(v));
              if (field.key === 'scheduledStart' || field.key === 'scheduledEnd') {
                setValue('allDay', false);
              }
            }}
          />
          <button
            type="button"
            className="btn"
            disabled={draft[field.key] == null || draft[field.key] === ''}
            onClick={() => setValue(field.key, null)}
          >
            Clear
          </button>
        </div>
      ) : field.kind === 'date' ? (
        <div className="date-field-row">
          <input
            type="date"
            value={
              draft[field.key] == null || draft[field.key] === ''
                ? ''
                : String(draft[field.key]).slice(0, 10)
            }
            onChange={(e) => {
              const day = e.target.value;
              if (!day) {
                setValue(field.key, null);
                return;
              }
              // Noon UTC avoids off-by-one when displaying local date inputs.
              setValue(field.key, `${day}T12:00:00.000Z`);
            }}
          />
          <button
            type="button"
            className="btn"
            disabled={!draft[field.key]}
            title={`Clear ${field.label.toLowerCase()}`}
            onClick={() => setValue(field.key, null)}
          >
            Clear
          </button>
        </div>
      ) : field.kind === 'color' ? (
        <div className="color-field">
          <input
            type="color"
            value={normalizeTaskColor(draft[field.key]) ?? TASK_COLOR_DEFAULT}
            onChange={(e) => setValue(field.key, e.target.value)}
            title="Pick colour"
          />
          <div className="color-presets">
            {TASK_COLOR_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                className={`color-swatch${normalizeTaskColor(draft[field.key]) === preset ? ' active' : ''}`}
                style={{ background: preset }}
                title={preset}
                aria-label={`Colour ${preset}`}
                onClick={() => setValue(field.key, preset)}
              />
            ))}
          </div>
          <button
            type="button"
            className="btn"
            disabled={!draft[field.key]}
            onClick={() => setValue(field.key, null)}
          >
            Default
          </button>
        </div>
      ) : field.kind === 'number' ? (
        <input
          type="number"
          value={String(draft[field.key] ?? '')}
          onChange={(e) => setValue(field.key, e.target.value === '' ? '' : Number(e.target.value))}
        />
      ) : field.kind === 'stringArray' ? (
        <textarea
          value={toStringArray(draft[field.key]).join('\n')}
          onChange={(e) => setValue(field.key, e.target.value.split('\n').map((s) => s.trim()).filter(Boolean))}
          rows={compactLayout ? 2 : 3}
          placeholder="One value per line"
        />
      ) : (
        <input value={String(draft[field.key] ?? '')} onChange={(e) => setValue(field.key, e.target.value)} />
      )}
    </label>
    );
  };

  const splitTitleAndDetails = Boolean(afterTitleSlot || detailsLabel);
  const titleField = splitTitleAndDetails ? visibleFields.find((f) => f.key === 'title') : undefined;
  const descriptionField =
    splitTitleAndDetails && detail.summary.entityType === 'task'
      ? visibleFields.find((f) => f.key === 'description')
      : undefined;
  const detailFields = titleField
    ? visibleFields.filter((f) => f.key !== 'title' && f.key !== 'description')
    : visibleFields;

  const bodyContent = (
    <>
      {conflict ? (
        <div className="fixture-banner">
          Conflict detected (disk revision {conflict}). Reload disk values or keep editing and retry after reload.
          <div className="toolbar" style={{ marginTop: 8, marginBottom: 0 }}>
            <button type="button" className="btn" onClick={() => void reloadDisk()}>Reload from disk</button>
          </div>
        </div>
      ) : null}

      {rawMode ? (
        <div className="form-field">
          <span>Full record (edits every field)</span>
          <textarea
            value={rawText}
            spellCheck={false}
            onChange={(e) => {
              setRawText(e.target.value);
              setDirty(true);
            }}
            rows={22}
            style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 12 }}
          />
          {rawError ? <span className="badge danger">{rawError}</span> : null}
        </div>
      ) : splitTitleAndDetails && compactLayout ? (
        <div className="task-editor-columns" data-testid="task-editor-columns">
          <div className="task-editor-col-main" data-testid="task-editor-col-main">
            {titleField ? (
              <div className="task-editor-title-row">
                {renderField(titleField)}
              </div>
            ) : null}
            {descriptionField ? (
              <div className="task-editor-description-row" data-testid="task-description-field">
                {renderField(descriptionField)}
              </div>
            ) : null}
            {renderedAfterTitle}
            {beforeFooterSlot}
          </div>
          <div className="task-editor-col-meta" data-testid="task-editor-col-meta">
            <section className="kf-section task-editor-details" data-testid="task-editor-details">
              <div className="task-editor-section-head">
                <h4>{detailsLabel ?? 'Details & Schedule'}</h4>
              </div>
              <div className="task-editor-meta-rows">
                {detailFields.map(renderField)}
              </div>
            </section>
          </div>
        </div>
      ) : splitTitleAndDetails ? (
        <>
          {titleField ? (
            <div className="task-editor-title-row">
              {renderField(titleField)}
            </div>
          ) : null}
          {descriptionField ? (
            <div className="task-editor-description-row" data-testid="task-description-field">
              {renderField(descriptionField)}
            </div>
          ) : null}
          {renderedAfterTitle}
          <details className="kf-section task-editor-details" open>
            <summary className="task-editor-section-summary">
              {detailsLabel ?? 'Details & Schedule'}
            </summary>
            <div className="form-grid task-editor-meta-grid">
              {detailFields.map(renderField)}
            </div>
          </details>
        </>
      ) : (
        <div className="form-grid">
          {visibleFields.map(renderField)}
        </div>
      )}

      {!rawMode && detail.summary.entityType === 'asset' ? (
        <AssetExternalLinksEditor
          key={`${detail.summary.id}:${revision}`}
          links={draft.links}
          externalAssetFolder={draft.externalAssetFolder}
          onChange={(next) => {
            setDraft((prev) => ({
              ...prev,
              links: next.links,
              externalAssetFolder: next.externalAssetFolder,
            }));
            setDirty(true);
            setSaveError(null);
          }}
        />
      ) : null}

      {!rawMode && detail.summary.entityType === 'campaign' ? (
        <CampaignDeliverablesEditor
          value={(draft.deliverables as Array<Record<string, unknown>>) ?? []}
          onChange={(next) => setValue('deliverables', next)}
        />
      ) : null}

      {!rawMode && detail.summary.entityType === 'job_request' ? (
        <ObjectArrayEditor
          label="Evaluation criteria"
          itemFields={[
            { key: 'key', label: 'Key' },
            { key: 'label', label: 'Label' },
            { key: 'weight', label: 'Weight' },
            { key: 'mandatory', label: 'Mandatory (true/false)' },
          ]}
          value={(draft.evaluationCriteria as Array<Record<string, unknown>>) ?? []}
          onChange={(next) =>
            setValue(
              'evaluationCriteria',
              next.map((row) => ({
                ...row,
                weight: row.weight === '' || row.weight == null ? 0 : Number(row.weight),
                mandatory:
                  row.mandatory === true ||
                  row.mandatory === 'true' ||
                  row.mandatory === '1' ||
                  row.mandatory === 'yes',
              })),
            )
          }
        />
      ) : null}

      {!rawMode && detail.summary.entityType === 'relationship' ? (
        <div className="form-grid" style={{ marginTop: 12 }}>
          <label className="form-field">
            <span>From entity ID</span>
            <input
              value={String((draft.from as { entityId?: string } | undefined)?.entityId ?? '')}
              onChange={(e) => setValue('from', { entityId: e.target.value })}
            />
          </label>
          <label className="form-field">
            <span>To entity ID</span>
            <input
              value={String((draft.to as { entityId?: string } | undefined)?.entityId ?? '')}
              onChange={(e) => setValue('to', { entityId: e.target.value })}
            />
          </label>
        </div>
      ) : null}

      {!rawMode && !(splitTitleAndDetails && compactLayout) ? beforeFooterSlot : null}

      {saveError ? (
        <div className="fixture-banner" style={{ marginTop: 12 }} role="alert">
          {saveError}
        </div>
      ) : null}
    </>
  );

  const footerActions = (
    <>
      <button
        type="button"
        className="btn primary"
        // Panel mode: the primary button always leaves. Dirty writes first.
        // Persistent panes (no onCancel): grey out until dirty.
        aria-keyshortcuts="Control+S"
        title={saving ? 'Saving…' : !dirty && dismissAfterSave ? 'Close' : 'Save and close (Ctrl+S)'}
        disabled={saving || (!dirty && !dismissAfterSave)}
        onClick={() => void save()}
      >
        {saving ? 'Saving…' : !dirty && dismissAfterSave ? 'Close' : 'Save'}
      </button>
      <button type="button" className="btn" disabled={saving} onClick={() => void cancel()}>
        Cancel
      </button>
      {footerExtra}
      {hideOpenInEditor ? null : (
        <button type="button" className="btn" onClick={() => {
          void window.mmg.shell.openInExternalEditor(detail.absolutePath).then((result) => {
            if (!result.ok) flashStatus(result.message ?? 'Could not open that file.', 'error');
            else if (result.message) flashStatus(result.message, 'info');
          });
        }}>
          Open in editor
        </button>
      )}
      <button type="button" className="btn" onClick={() => void softArchive()}>Archive</button>
      <button type="button" className="btn danger" onClick={() => void remove()}>Delete</button>
      {dirty ? <span className="badge warning">Unsaved changes</span> : null}
    </>
  );

  return (
    <section
      ref={editorRef}
      className={compactLayout ? 'panel task-editor-shell' : 'panel'}
      data-entity-editor=""
      style={compactLayout ? undefined : { marginTop: 16, marginBottom: 16 }}
    >
      <div
        className={compactLayout ? 'task-editor-header' : undefined}
        data-testid={compactLayout ? 'task-editor-header' : undefined}
        style={compactLayout ? undefined : { display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
      >
        <h3>Edit {detail.summary.entityType}</h3>
        {hideRawJson ? (
          <button
            type="button"
            className="kf-icon-btn"
            title="Close"
            aria-label="Close"
            data-testid="task-editor-close"
            onClick={() => void cancel()}
          >
            <X size={16} aria-hidden="true" />
          </button>
        ) : (
          <button type="button" className="btn" onClick={() => (rawMode ? setRawMode(false) : enterRaw())}>
            {rawMode ? 'Structured fields' : 'Raw JSON'}
          </button>
        )}
      </div>

      {compactLayout ? (
        <>
          <div className="task-editor-body" data-testid="task-editor-body">
            {bodyContent}
          </div>
          <div className="toolbar task-editor-footer" data-testid="task-editor-footer">
            {footerActions}
          </div>
        </>
      ) : (
        <>
          {bodyContent}
          <div className="toolbar" style={{ marginTop: 16, marginBottom: 0 }}>
            {footerActions}
          </div>
        </>
      )}
    </section>
  );
}

function ObjectArrayEditor({
  label,
  itemFields,
  value,
  onChange,
}: {
  label: string;
  itemFields: Array<{ key: string; label: string }>;
  value: Array<Record<string, unknown>>;
  onChange: (next: Array<Record<string, unknown>>) => void;
}) {
  const rows = Array.isArray(value) ? value : [];
  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <strong style={{ fontSize: 13 }}>{label}</strong>
        <button type="button" className="btn" onClick={() => onChange([...rows, {}])}>+ Add</button>
      </div>
      {rows.length === 0 ? <p className="page-sub">None.</p> : null}
      {rows.map((row, idx) => (
        <div key={idx} className="form-grid" style={{ marginTop: 8, alignItems: 'end' }}>
          {itemFields.map((f) => (
            <label key={f.key} className="form-field">
              <span>{f.label}</span>
              <input
                value={String(row[f.key] ?? '')}
                onChange={(e) => {
                  const next = rows.slice();
                  next[idx] = { ...row, [f.key]: e.target.value };
                  onChange(next);
                }}
              />
            </label>
          ))}
          <button type="button" className="btn danger" onClick={() => onChange(rows.filter((_, i) => i !== idx))}>
            Remove
          </button>
        </div>
      ))}
    </div>
  );
}
