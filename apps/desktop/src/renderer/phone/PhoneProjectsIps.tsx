import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useModuleMemory } from '../hooks/useModuleMemory';
import {
  ArrowLeft,
  Briefcase,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Flag,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Waypoints,
  X,
} from 'lucide-react';
import {
  EXTERNAL_LINK_KINDS,
  externalLinkKindLabel,
  type ExternalLinkKind,
} from '@mmg/domain/externalLinks';
import { ASSET_TYPES } from '../../shared/assetTypes';
import type { EntityDetail } from '../../shared/contracts';
import { ModalBackdrop, blockedDismissMessage } from '../components/ModalBackdrop';
import { ProgressiveMarkdownView } from '../components/ProgressiveMarkdownView';
import { newAssetLinkId } from '../lib/assetLinks';
import {
  buildEntityEditForm,
  externalLinkDisplayLabel,
  extractCustomExtensionFields,
  extractRecordExternalLinks,
  loadFullEntityDetail,
  saveFullEntityDetail,
  type EntityEditFormState,
} from '../lib/entityDetailLinks';
import { formatLabel } from '../lib/formatLabel';
import { flashStatus } from '../state/statusBar';
import { phoneBoardDeepLink, phoneTaskDeepLink } from './phoneWorkDeepLinks';
import {
  formatPhoneCacheAge,
  isPhoneCacheWithinTtl,
  PHONE_CACHE_PROJECTS,
  readPhoneCachePayload,
  readPhoneCachePayloadIfFresh,
  readPhoneCacheSavedAt,
  writePhoneCache,
} from './phoneCache';
import { getPhoneHomeLinkState } from './phoneHomeLink';
import { PHONE_HOME_RECOVERED_EVENT } from './phoneHomeRestartPopup';

type EntityRow = {
  id: string;
  entityType: string;
  path?: string;
  title?: string;
  code?: string;
  status?: string;
  phase?: string;
  priority?: string;
  health?: string;
  classification?: string;
  assetType?: string;
  summary?: string;
  description?: string;
  ipId?: string;
  projectId?: string;
  nextAction?: string;
  tags?: string[];
  displayOrder?: number;
  createdAt?: string;
  updatedAt?: string;
};

type CreateKind = 'ip' | 'project' | 'asset';

const TABS = [
  { id: 'ip', label: 'IPs' },
  { id: 'project', label: 'Projects' },
  { id: 'asset', label: 'Assets' },
] as const;

const PROJECT_ENTITY_TYPES = ['ip', 'project', 'asset'] as const;

const IP_STATUSES = ['idea', 'active', 'maintained', 'paused', 'archived'] as const;
const ASSET_STATUSES = [
  'idea',
  'research',
  'drafting',
  'active_development',
  'review',
  'ready',
  'published',
  'maintained',
  'superseded',
  'archived',
] as const;
const PROJECT_STATUSES = ['planned', 'active', 'blocked', 'paused', 'completed', 'archived'] as const;
const PROJECT_HEALTHS = ['on_track', 'attention', 'at_risk', 'blocked', 'paused', 'completed'] as const;
const PRIORITIES = ['critical', 'high', 'medium', 'low', 'someday'] as const;

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function formatDateValue(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw.trim();
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function normalizeEntity(row: unknown): EntityRow | null {
  if (!row || typeof row !== 'object') return null;
  const rec = row as Record<string, unknown>;
  const id = typeof rec.id === 'string' ? rec.id : '';
  const entityType = typeof rec.entityType === 'string' ? rec.entityType : '';
  if (!id || !entityType) return null;
  return {
    id,
    entityType,
    path: typeof rec.path === 'string' ? rec.path : undefined,
    title: typeof rec.title === 'string' ? rec.title : undefined,
    code: typeof rec.code === 'string' ? rec.code : undefined,
    status: typeof rec.status === 'string' ? rec.status : undefined,
    phase: typeof rec.phase === 'string' ? rec.phase : undefined,
    priority: typeof rec.priority === 'string' ? rec.priority : undefined,
    health: typeof rec.health === 'string' ? rec.health : undefined,
    classification: typeof rec.classification === 'string' ? rec.classification : undefined,
    assetType: typeof rec.assetType === 'string' ? rec.assetType : undefined,
    summary: typeof rec.summary === 'string' ? rec.summary : undefined,
    description: typeof rec.description === 'string' ? rec.description : undefined,
    ipId: typeof rec.ipId === 'string' ? rec.ipId : undefined,
    projectId: typeof rec.projectId === 'string' ? rec.projectId : undefined,
    nextAction: typeof rec.nextAction === 'string' ? rec.nextAction : undefined,
    tags: Array.isArray(rec.tags) ? rec.tags.map(String) : undefined,
    displayOrder: typeof rec.displayOrder === 'number' ? rec.displayOrder : undefined,
    createdAt: typeof rec.createdAt === 'string' ? rec.createdAt : undefined,
    updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : undefined,
  };
}

function sortByOrderThenTitle<T extends { displayOrder?: number; title?: string; id: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const ao = typeof a.displayOrder === 'number' ? a.displayOrder : Number.MAX_SAFE_INTEGER;
    const bo = typeof b.displayOrder === 'number' ? b.displayOrder : Number.MAX_SAFE_INTEGER;
    if (ao !== bo) return ao - bo;
    return (a.title ?? a.id).localeCompare(b.title ?? b.id, undefined, { sensitivity: 'base' });
  });
}

function cacheHasUsefulRows(rows: EntityRow[] | null): boolean {
  return Boolean(rows && rows.length > 0);
}

function initialProjectsPaint(): { rows: EntityRow[]; loading: boolean; staleAge: string } {
  const savedAt = readPhoneCacheSavedAt(PHONE_CACHE_PROJECTS);
  const fresh = readPhoneCachePayloadIfFresh<EntityRow[]>(PHONE_CACHE_PROJECTS);
  if (cacheHasUsefulRows(fresh)) {
    return {
      rows: fresh ?? [],
      loading: true,
      staleAge: formatPhoneCacheAge(savedAt),
    };
  }
  return { rows: [], loading: true, staleAge: '' };
}

function renderPhoneExternalLink(href: string, label: string): ReactNode {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="mmg-external-link"
      title={href}
    >
      <span>{label}</span>
      <ExternalLink size={13} aria-hidden="true" className="mmg-external-link-icon" />
    </a>
  );
}

export function PhoneProjectsIps() {
  const navigate = useNavigate();
  const location = useLocation();
  const firstPaint = initialProjectsPaint();
  const [entities, setEntities] = useState<EntityRow[]>(() => firstPaint.rows);
  const [loading, setLoading] = useState(firstPaint.loading);
  const [staleAge, setStaleAge] = useState(firstPaint.staleAge);
  const [projMemory, updateProjMemory] = useModuleMemory<{
    tab: (typeof TABS)[number]['id'];
    selectedId: string | null;
    expandedIps: Record<string, boolean>;
  }>('phone.projectsIps', { tab: 'ip', selectedId: null, expandedIps: {} });
  const tab = projMemory.tab;
  const setTab = useCallback((next: (typeof TABS)[number]['id']) => updateProjMemory({ tab: next }), [updateProjMemory]);
  const [query, setQuery] = useState('');
  const [browseAssetType, setBrowseAssetType] = useState('');
  const [browseAssetStatus, setBrowseAssetStatus] = useState('');
  const expandedIps = projMemory.expandedIps ?? {};
  const setExpandedIps = useCallback(
    (next: Record<string, boolean> | ((prev: Record<string, boolean>) => Record<string, boolean>)) => {
      updateProjMemory((prev) => ({
        expandedIps: typeof next === 'function' ? next(prev.expandedIps ?? {}) : next,
      }));
    },
    [updateProjMemory],
  );
  const selectedId = projMemory.selectedId;
  const setSelectedId = useCallback((next: string | null) => updateProjMemory({ selectedId: next }), [updateProjMemory]);
  const resetAt = (location.state as { resetModule?: boolean; resetAt?: number } | null)?.resetAt;
  useEffect(() => {
    if (resetAt) updateProjMemory({ selectedId: null });
  }, [resetAt, updateProjMemory]);
  const [creatingTask, setCreatingTask] = useState(false);

  // Full entity detail state (loaded via entities.get + entities.readMarkdown)
  const [fullDetail, setFullDetail] = useState<EntityDetail | null>(null);
  const [detailMarkdown, setDetailMarkdown] = useState<string | null>(null);
  const [detailMarkdownPath, setDetailMarkdownPath] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [projectTasks, setProjectTasks] = useState<EntityRow[]>([]);

  // Nested IP assets filter on IP detail view
  const [ipAssetQuery, setIpAssetQuery] = useState('');
  const [ipAssetType, setIpAssetType] = useState('');
  const [ipAssetStatus, setIpAssetStatus] = useState('');

  // Edit sheet state
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState<EntityEditFormState | null>(null);
  const [editBaselineMd, setEditBaselineMd] = useState('');
  const [editDirty, setEditDirty] = useState(false);
  const [editSaving, setEditSaving] = useState(false);

  // Create sheet state
  const [createOpen, setCreateOpen] = useState(false);
  const [createKind, setCreateKind] = useState<CreateKind>('asset');
  const [createTitle, setCreateTitle] = useState('');
  const [createCode, setCreateCode] = useState('');
  const [createIpId, setCreateIpId] = useState('');
  const [createAssetType, setCreateAssetType] = useState('software');
  const [createStatus, setCreateStatus] = useState('active');
  const [createPriority, setCreatePriority] = useState('medium');
  const [createClassification, setCreateClassification] = useState('');
  const [createSaving, setCreateSaving] = useState(false);

  const adopt = useCallback((next: EntityRow[]) => {
    setEntities(next);
    writePhoneCache(PHONE_CACHE_PROJECTS, next);
    setStaleAge('');
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (getPhoneHomeLinkState().status === 'offline') {
        const savedAt = readPhoneCacheSavedAt(PHONE_CACHE_PROJECTS);
        const cached = isPhoneCacheWithinTtl(savedAt)
          ? readPhoneCachePayload<EntityRow[]>(PHONE_CACHE_PROJECTS)
          : null;
        if (cacheHasUsefulRows(cached)) {
          setStaleAge(formatPhoneCacheAge(savedAt));
        } else {
          flashStatus('Projects & IPs need home online once to load the catalogue.', 'warning');
          setStaleAge('');
        }
        return;
      }
      const batches = await Promise.all(
        PROJECT_ENTITY_TYPES.map((entityType) =>
          window.mmg?.entities?.query?.({ entityType }).catch(() => null),
        ),
      );
      const next: EntityRow[] = [];
      for (const batch of batches) {
        if (!Array.isArray(batch)) continue;
        for (const row of batch) {
          const normalized = normalizeEntity(row);
          if (normalized) next.push(normalized);
        }
      }
      if (batches.every((batch) => !Array.isArray(batch))) {
        const savedAt = readPhoneCacheSavedAt(PHONE_CACHE_PROJECTS);
        setStaleAge(formatPhoneCacheAge(savedAt));
        flashStatus('Could not refresh Projects & IPs. Showing cache if available.', 'warning');
        return;
      }
      adopt(next);
    } catch (err) {
      const savedAt = readPhoneCacheSavedAt(PHONE_CACHE_PROJECTS);
      setStaleAge(formatPhoneCacheAge(savedAt));
      flashStatus(err instanceof Error ? err.message : 'Could not refresh Projects & IPs.', 'warning');
    } finally {
      setLoading(false);
    }
  }, [adopt]);

  useEffect(() => {
    void load();
    const onRecovered = () => { void load(); };
    window.addEventListener(PHONE_HOME_RECOVERED_EVENT, onRecovered);
    return () => window.removeEventListener(PHONE_HOME_RECOVERED_EVENT, onRecovered);
  }, [load]);

  const loadSelectedDetail = useCallback(async (id: string) => {
    if (!window.mmg?.entities?.get) return;
    setDetailLoading(true);
    try {
      const loaded = await loadFullEntityDetail(id, window.mmg.entities);
      setFullDetail(loaded.detail);
      setDetailMarkdown(loaded.markdown);
      setDetailMarkdownPath(loaded.markdownPath);

      if (loaded.detail?.summary.entityType === 'project') {
        const allTasks = await window.mmg.entities.query({ entityType: 'task' }).catch(() => []);
        const linked = Array.isArray(allTasks)
          ? allTasks
              .map(normalizeEntity)
              .filter((row): row is EntityRow => Boolean(row && row.projectId === id))
          : [];
        setProjectTasks(linked);
      } else {
        setProjectTasks([]);
      }
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : 'Could not load full entity details.', 'warning');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setFullDetail(null);
      setDetailMarkdown(null);
      setDetailMarkdownPath(null);
      setProjectTasks([]);
      setEditOpen(false);
      return;
    }
    setFullDetail(null);
    setDetailMarkdown(null);
    setDetailMarkdownPath(null);
    setProjectTasks([]);
    setIpAssetQuery('');
    setIpAssetType('');
    setIpAssetStatus('');
    void loadSelectedDetail(selectedId);
  }, [selectedId, loadSelectedDetail]);

  const ips = useMemo(
    () => sortByOrderThenTitle(entities.filter((e) => e.entityType === 'ip')),
    [entities],
  );

  const assets = useMemo(
    () => sortByOrderThenTitle(entities.filter((e) => e.entityType === 'asset')),
    [entities],
  );

  const assetsByIp = useMemo(() => {
    const map = new Map<string, EntityRow[]>();
    for (const asset of assets) {
      if (!asset.ipId) continue;
      const list = map.get(asset.ipId) ?? [];
      list.push(asset);
      map.set(asset.ipId, list);
    }
    return map;
  }, [assets]);

  const assetStatuses = useMemo(
    () => [...new Set(assets.map((a) => a.status).filter(Boolean))] as string[],
    [assets],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortByOrderThenTitle(
      entities
        .filter((e) => e.entityType === tab)
        .filter((e) => {
          if (tab === 'asset') {
            if (browseAssetType && e.assetType !== browseAssetType) return false;
            if (browseAssetStatus && e.status !== browseAssetStatus) return false;
          }
          if (!q) return true;
          const ownMatch = `${e.title ?? ''} ${e.code ?? ''} ${e.summary ?? ''} ${e.classification ?? ''} ${(e.tags ?? []).join(' ')}`
            .toLowerCase()
            .includes(q);
          if (ownMatch) return true;
          if (tab === 'ip') {
            const kids = assetsByIp.get(e.id) ?? [];
            return kids.some((k) =>
              `${k.title ?? ''} ${k.code ?? ''} ${k.assetType ?? ''} ${k.status ?? ''}`
                .toLowerCase()
                .includes(q),
            );
          }
          return false;
        }),
    );
  }, [entities, tab, query, browseAssetType, browseAssetStatus, assetsByIp]);

  const selected = useMemo(() => {
    if (!selectedId) return null;
    const fromList = entities.find((e) => e.id === selectedId) ?? null;
    if (fullDetail && fullDetail.summary.id === selectedId) {
      const r = fullDetail.record;
      return {
        ...fromList,
        id: fullDetail.summary.id,
        entityType: fullDetail.summary.entityType,
        path: fullDetail.summary.path,
        title: String(r.title ?? fullDetail.summary.title ?? fromList?.title ?? selectedId),
        code: typeof r.code === 'string' ? r.code : fromList?.code,
        status: typeof r.status === 'string' ? r.status : (fullDetail.summary.status ?? fromList?.status),
        phase: typeof r.phase === 'string' ? r.phase : fromList?.phase,
        priority: typeof r.priority === 'string' ? r.priority : fromList?.priority,
        health: typeof r.health === 'string' ? r.health : fromList?.health,
        classification: typeof r.classification === 'string' ? r.classification : fromList?.classification,
        assetType: typeof r.assetType === 'string' ? r.assetType : fromList?.assetType,
        ipId: typeof r.ipId === 'string' ? r.ipId : fromList?.ipId,
        projectId: typeof r.projectId === 'string' ? r.projectId : fromList?.projectId,
        nextAction: typeof r.nextAction === 'string' ? r.nextAction : fromList?.nextAction,
        tags: Array.isArray(r.tags) ? r.tags.map(String) : fromList?.tags,
      } satisfies EntityRow;
    }
    return fromList;
  }, [entities, selectedId, fullDetail]);

  const relatedItems = useMemo(() => {
    if (!selected) return [];
    return entities.filter((e) => {
      if (e.id === selected.id) return false;
      if (selected.entityType === 'ip') return e.entityType === 'project' && e.ipId === selected.id;
      if (selected.entityType === 'project') {
        return e.projectId === selected.id || (Boolean(selected.ipId) && (e.id === selected.ipId || (e.entityType === 'asset' && e.ipId === selected.ipId)));
      }
      if (selected.entityType === 'asset') return e.id === selected.ipId || e.id === selected.projectId;
      return false;
    });
  }, [entities, selected]);

  const ipChildAssets = useMemo(() => {
    if (!selected || selected.entityType !== 'ip') return [];
    const list = assetsByIp.get(selected.id) ?? [];
    const needle = ipAssetQuery.trim().toLowerCase();
    return list.filter((a) => {
      if (ipAssetType && a.assetType !== ipAssetType) return false;
      if (ipAssetStatus && a.status !== ipAssetStatus) return false;
      if (needle && !`${a.title ?? ''} ${a.code ?? ''} ${a.assetType ?? ''}`.toLowerCase().includes(needle)) {
        return false;
      }
      return true;
    });
  }, [selected, assetsByIp, ipAssetQuery, ipAssetType, ipAssetStatus]);

  const quickCreateTask = async (entity: EntityRow) => {
    setCreatingTask(true);
    try {
      const res = await window.mmg?.entities?.create?.({
        entityType: 'task',
        record: {
          title: `Follow up: ${entity.title || entity.id}`,
          status: 'inbox',
          priority: 'medium',
          urgency: 'normal',
          ...(entity.entityType === 'ip' ? { ipId: entity.id } : entity.ipId ? { ipId: entity.ipId } : {}),
          ...(entity.entityType === 'project' ? { projectId: entity.id } : {}),
          ...(entity.entityType === 'asset' ? { assetId: entity.id } : {}),
        },
      });
      if (res && typeof res === 'object' && 'ok' in res && !(res as { ok: boolean }).ok) {
        flashStatus(String((res as { message?: string }).message ?? 'Could not create task.'), 'warning');
        return;
      }
      flashStatus('Follow-up task added to Inbox.', 'success');
      if (selected?.entityType === 'project') {
        void loadSelectedDetail(selected.id);
      }
      await load();
    } finally {
      setCreatingTask(false);
    }
  };

  const openEditSheet = () => {
    if (!fullDetail) {
      flashStatus('Still loading full record…', 'info');
      return;
    }
    const form = buildEntityEditForm(fullDetail, detailMarkdown);
    setEditForm(form);
    setEditBaselineMd(form.markdown);
    setEditDirty(false);
    setEditOpen(true);
  };

  const updateEditField = <K extends keyof EntityEditFormState>(key: K, value: EntityEditFormState[K]) => {
    setEditForm((prev) => (prev ? { ...prev, [key]: value } : prev));
    setEditDirty(true);
  };

  const handleSaveEdit = async () => {
    if (!fullDetail || !editForm || !detailMarkdownPath || !window.mmg?.entities) return;
    if (!editForm.title.trim()) {
      flashStatus('Title is required.', 'warning');
      return;
    }
    setEditSaving(true);
    try {
      const result = await saveFullEntityDetail({
        detail: fullDetail,
        form: editForm,
        markdownPath: detailMarkdownPath,
        markdownDirty: editForm.markdown !== editBaselineMd,
        api: window.mmg.entities,
      });
      if (!result.ok) {
        flashStatus(result.message, 'error');
        return;
      }
      setFullDetail(result.detail);
      setDetailMarkdown(result.markdown);
      setEditDirty(false);
      setEditOpen(false);
      flashStatus('Saved.', 'success');
      void load();
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : 'Save failed.', 'error');
    } finally {
      setEditSaving(false);
    }
  };

  const openCreateSheet = (kind: CreateKind, presetIpId = '') => {
    setCreateKind(kind);
    setCreateTitle('');
    setCreateCode('');
    setCreateIpId(presetIpId || ips[0]?.id || '');
    setCreateAssetType('software');
    setCreateStatus(kind === 'asset' ? 'idea' : kind === 'project' ? 'planned' : 'active');
    setCreatePriority('medium');
    setCreateClassification('');
    setCreateOpen(true);
  };

  const createDirty = Boolean(createTitle.trim() || createCode.trim() || createClassification.trim());

  const handleCreateEntity = async () => {
    const title = createTitle.trim();
    const slug = slugify(title);
    if (!title || !slug) {
      flashStatus('Title is required.', 'warning');
      return;
    }
    if (!window.mmg?.entities?.create) return;

    setCreateSaving(true);
    try {
      let result;
      if (createKind === 'ip') {
        result = await window.mmg.entities.create({
          entityType: 'ip',
          record: {
            title,
            slug,
            status: createStatus || 'active',
            ...(createClassification.trim() ? { classification: createClassification.trim() } : {}),
          },
        });
      } else if (createKind === 'asset') {
        const ip = ips.find((row) => row.id === createIpId) ?? ips[0];
        if (!ip) {
          flashStatus('Select an IP class first.', 'warning');
          return;
        }
        const ipSlug = ip.path?.split('/')[1] ?? slugify(ip.title ?? ip.id);
        result = await window.mmg.entities.create({
          entityType: 'asset',
          ipSlug,
          record: {
            title,
            slug,
            assetType: createAssetType || 'software',
            status: createStatus || 'idea',
            priority: createPriority || 'medium',
            ...(createCode.trim() ? { code: createCode.trim() } : {}),
            ipId: ip.id,
            createdAt: new Date().toISOString(),
          },
        });
      } else {
        const ip = ips.find((row) => row.id === createIpId) ?? ips[0];
        const ipSlug = ip?.path?.split('/')[1];
        result = await window.mmg.entities.create({
          entityType: 'project',
          ...(ipSlug ? { ipSlug } : {}),
          record: {
            title,
            status: createStatus || 'planned',
            priority: createPriority || 'medium',
            health: 'on_track',
            ...(ip ? { ipId: ip.id } : {}),
          },
        });
      }

      if (!result.ok) {
        flashStatus(result.message ?? 'Create failed.', 'error');
        return;
      }
      flashStatus(`Created ${createKind}: ${title}`, 'success');
      setCreateOpen(false);
      await load();
      setSelectedId(result.detail.summary.id);
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : 'Create failed.', 'error');
    } finally {
      setCreateSaving(false);
    }
  };

  const renderCreateSheet = () => {
    if (!createOpen) return null;
    const statusOptions =
      createKind === 'ip' ? IP_STATUSES : createKind === 'asset' ? ASSET_STATUSES : PROJECT_STATUSES;
    return (
      <ModalBackdrop
        onClose={() => setCreateOpen(false)}
        allowBackdropDismiss={!createDirty && !createSaving}
        onBlockedDismiss={() => flashStatus(blockedDismissMessage(), 'warning')}
      >
        <div
          className="phone-sheet"
          role="dialog"
          aria-modal="true"
          aria-label={`New ${createKind}`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="phone-sheet-head">
            <h3 className="phone-sheet-title">New {formatLabel(createKind)}</h3>
            <button
              type="button"
              className="kf-icon-btn"
              title="Close"
              aria-label="Close"
              onClick={() => setCreateOpen(false)}
            >
              <X size={15} />
            </button>
          </div>
          <div className="phone-sheet-body">
            <label className="phone-field">
              <span>Kind</span>
              <select
                className="phone-input"
                value={createKind}
                onChange={(e) => {
                  const nextKind = e.target.value as CreateKind;
                  setCreateKind(nextKind);
                  setCreateStatus(nextKind === 'asset' ? 'idea' : nextKind === 'project' ? 'planned' : 'active');
                }}
              >
                <option value="ip">IP Class</option>
                <option value="asset">Asset</option>
                <option value="project">Project</option>
              </select>
            </label>

            <label className="phone-field">
              <span>Title</span>
              <input
                className="phone-input"
                value={createTitle}
                autoFocus
                placeholder={createKind === 'ip' ? 'IP class title' : createKind === 'asset' ? 'Asset title' : 'Project title'}
                onChange={(e) => setCreateTitle(e.target.value)}
              />
            </label>

            {createKind !== 'ip' ? (
              <label className="phone-field">
                <span>IP class</span>
                <select
                  className="phone-input"
                  value={createIpId}
                  onChange={(e) => setCreateIpId(e.target.value)}
                >
                  <option value="">Select IP class…</option>
                  {ips.map((ip) => (
                    <option key={ip.id} value={ip.id}>
                      {ip.title || ip.id}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            {createKind === 'asset' ? (
              <div className="phone-form-grid-2">
                <label className="phone-field">
                  <span>Code</span>
                  <input
                    className="phone-input"
                    value={createCode}
                    placeholder="e.g. AET-01"
                    onChange={(e) => setCreateCode(e.target.value)}
                  />
                </label>
                <label className="phone-field">
                  <span>Asset type</span>
                  <select
                    className="phone-input"
                    value={createAssetType}
                    onChange={(e) => setCreateAssetType(e.target.value)}
                  >
                    {ASSET_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {formatLabel(t)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            ) : null}

            {createKind === 'ip' ? (
              <label className="phone-field">
                <span>Access classification</span>
                <input
                  className="phone-input"
                  value={createClassification}
                  placeholder="e.g. Core IP, Product portfolio"
                  onChange={(e) => setCreateClassification(e.target.value)}
                />
              </label>
            ) : null}

            <div className="phone-form-grid-2">
              <label className="phone-field">
                <span>Status</span>
                <select
                  className="phone-input"
                  value={createStatus}
                  onChange={(e) => setCreateStatus(e.target.value)}
                >
                  {statusOptions.map((s) => (
                    <option key={s} value={s}>
                      {formatLabel(s)}
                    </option>
                  ))}
                </select>
              </label>
              {createKind !== 'ip' ? (
                <label className="phone-field">
                  <span>Priority</span>
                  <select
                    className="phone-input"
                    value={createPriority}
                    onChange={(e) => setCreatePriority(e.target.value)}
                  >
                    {PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {formatLabel(p)}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </div>

            <div className="phone-sheet-actions">
              <button
                type="button"
                className="btn primary phone-full-btn"
                disabled={createSaving}
                onClick={() => void handleCreateEntity()}
              >
                {createSaving ? 'Creating…' : `Create ${formatLabel(createKind)}`}
              </button>
            </div>
          </div>
        </div>
      </ModalBackdrop>
    );
  };

  if (selected) {
    const record = fullDetail?.record ?? {};
    const entityType = selected.entityType as 'ip' | 'asset' | 'project';
    const extensions =
      record.extensions && typeof record.extensions === 'object' && !Array.isArray(record.extensions)
        ? (record.extensions as Record<string, unknown>)
        : {};
    const code =
      (typeof record.code === 'string' && record.code.trim()) ||
      (typeof extensions.catalogCode === 'string' && extensions.catalogCode.trim()) ||
      selected.code ||
      '';
    const parentIpId = typeof record.ipId === 'string' ? record.ipId : selected.ipId;
    const parentIp = parentIpId ? entities.find((e) => e.id === parentIpId) : null;
    const externalLinks = extractRecordExternalLinks(record);
    const customFields = extractCustomExtensionFields(record).filter(
      (field) => field.key !== 'catalogCode' && !field.href,
    );
    const createdLabel = formatDateValue(record.createdAt ?? selected.createdAt);
    const updatedLabel = formatDateValue(record.updatedAt ?? selected.updatedAt);
    const tags = Array.isArray(record.tags)
      ? record.tags.map(String).filter(Boolean)
      : (selected.tags ?? []);
    const nextAction = typeof record.nextAction === 'string' ? record.nextAction.trim() : (selected.nextAction ?? '');
    const classification =
      typeof record.classification === 'string' ? record.classification.trim() : (selected.classification ?? '');
    const summaryText =
      (detailMarkdown && detailMarkdown.trim()) ||
      (typeof record.summary === 'string' && record.summary.trim()) ||
      (typeof record.description === 'string' && record.description.trim()) ||
      selected.summary ||
      selected.description ||
      '';

    const factRows: Array<{ label: string; value: ReactNode }> = [
      { label: 'Title', value: selected.title || selected.id },
      { label: 'Status', value: selected.status ? formatLabel(selected.status) : '—' },
    ];

    if (entityType === 'ip') {
      if (classification) factRows.push({ label: 'Access classification', value: formatLabel(classification) });
      if (code) factRows.push({ label: 'Code', value: code });
      factRows.push({ label: 'Assets', value: String((assetsByIp.get(selected.id) ?? []).length) });
    }

    if (entityType === 'asset') {
      if (code) factRows.push({ label: 'Code', value: code });
      if (selected.assetType) factRows.push({ label: 'Asset type', value: formatLabel(selected.assetType) });
      if (selected.priority) factRows.push({ label: 'Priority', value: formatLabel(selected.priority) });
      if (parentIpId) {
        factRows.push({
          label: 'IP class',
          value: (
            <button
              type="button"
              className="phone-link-btn"
              onClick={() => setSelectedId(parentIpId)}
            >
              {parentIp?.title || parentIpId}
            </button>
          ),
        });
      }
    }

    if (entityType === 'project') {
      if (selected.phase) factRows.push({ label: 'Phase', value: formatLabel(selected.phase) });
      if (selected.health) factRows.push({ label: 'Health', value: formatLabel(selected.health) });
      if (selected.priority) factRows.push({ label: 'Priority', value: formatLabel(selected.priority) });
      if (parentIpId) {
        factRows.push({
          label: 'IP class',
          value: (
            <button
              type="button"
              className="phone-link-btn"
              onClick={() => setSelectedId(parentIpId)}
            >
              {parentIp?.title || parentIpId}
            </button>
          ),
        });
      }
    }

    if (nextAction) factRows.push({ label: 'Next action', value: nextAction });
    if (tags.length > 0) {
      factRows.push({
        label: 'Tags',
        value: (
          <div className="phone-pill-wrap">
            {tags.map((tag) => (
              <span key={tag} className="kf-badge">
                {tag}
              </span>
            ))}
          </div>
        ),
      });
    }
    if (createdLabel) factRows.push({ label: 'Created', value: createdLabel });
    if (updatedLabel) factRows.push({ label: 'Updated', value: updatedLabel });

    for (const link of externalLinks) {
      const displayLabel = externalLinkDisplayLabel(link);
      factRows.push({
        label: link.kindLabel,
        value: link.href
          ? renderPhoneExternalLink(link.href, displayLabel)
          : link.label
            ? `${link.label} — ${link.value}`
            : link.value,
      });
    }

    for (const field of customFields) {
      factRows.push({
        label: field.label,
        value: field.href ? renderPhoneExternalLink(field.href, field.value) : field.value,
      });
    }

    const ipAllAssets = entityType === 'ip' ? (assetsByIp.get(selected.id) ?? []) : [];
    const ipAssetStatuses = [...new Set(ipAllAssets.map((a) => a.status).filter(Boolean))] as string[];
    const ipFiltersDirty = Boolean(ipAssetQuery || ipAssetType || ipAssetStatus);

    return (
      <div className="phone-screen" data-testid="phone-entity-detail">
        <div className="phone-detail-bar">
          <button type="button" className="phone-back-btn" onClick={() => setSelectedId(null)}>
            <ArrowLeft size={16} />
            <span>Back</span>
          </button>
          <div className="phone-detail-actions">
            <span className="kf-badge">{selected.entityType.toUpperCase()}</span>
            <button
              type="button"
              className="kf-icon-btn"
              data-testid="phone-entity-edit-btn"
              title={`Edit ${selected.entityType}`}
              aria-label={`Edit ${selected.entityType}`}
              disabled={detailLoading || !fullDetail}
              onClick={openEditSheet}
            >
              <Pencil size={15} />
            </button>
          </div>
        </div>

        <div className="phone-card">
          <h3 style={{ margin: '0 0 6px' }}>{selected.title || selected.id}</h3>
          <div className="phone-pill-wrap" style={{ marginBottom: 10 }}>
            {code ? <span className="kf-badge">{code}</span> : null}
            {selected.status ? <span className="kf-badge">{formatLabel(selected.status)}</span> : null}
            {selected.phase ? <span className="kf-badge">{formatLabel(selected.phase)}</span> : null}
            {selected.health ? <span className="kf-badge">{formatLabel(selected.health)}</span> : null}
            {selected.assetType ? <span className="kf-badge">{formatLabel(selected.assetType)}</span> : null}
            {selected.priority ? <span className="kf-badge">{formatLabel(selected.priority)}</span> : null}
          </div>
          {nextAction ? <p className="phone-item-rec">Next: {nextAction}</p> : null}
          <div className="phone-toolbar-row" style={{ marginTop: 10 }}>
            {entityType === 'project' ? (
              <>
                <button
                  type="button"
                  className="kf-icon-btn"
                  title="Open Board for this project"
                  aria-label="Open Board for this project"
                  onClick={() => navigate(phoneBoardDeepLink({ projectId: selected.id }))}
                >
                  <Briefcase size={16} />
                </button>
                <button
                  type="button"
                  className="kf-icon-btn"
                  title="Open Gantt for this project"
                  aria-label="Open Gantt for this project"
                  onClick={() => navigate(`/phone/gantt?projectId=${encodeURIComponent(selected.id)}`)}
                >
                  <Waypoints size={16} />
                </button>
                <button
                  type="button"
                  className="kf-icon-btn"
                  title="Open Sprints for this project"
                  aria-label="Open Sprints for this project"
                  onClick={() => navigate(`/phone/sprints?projectId=${encodeURIComponent(selected.id)}`)}
                >
                  <Flag size={16} />
                </button>
              </>
            ) : null}
            <button
              type="button"
              className="kf-icon-btn is-accent"
              title={creatingTask ? 'Adding…' : 'Create follow-up task'}
              aria-label="Create follow-up task"
              disabled={creatingTask}
              onClick={() => void quickCreateTask(selected)}
            >
              <Plus size={16} />
            </button>
            <button
              type="button"
              className="kf-icon-btn"
              title="Refresh details"
              aria-label="Refresh details"
              onClick={() => void loadSelectedDetail(selected.id)}
            >
              <RefreshCw size={15} className={detailLoading ? 'spin' : undefined} />
            </button>
          </div>
        </div>

        <section className="phone-card" data-testid="phone-entity-facts">
          <div className="phone-card-head">
            <div className="phone-card-title">Details</div>
            {detailLoading ? <span className="phone-muted" style={{ fontSize: 12 }}>Loading…</span> : null}
          </div>
          <dl className="phone-facts-list">
            {factRows.map((row, idx) => (
              <div key={`${row.label}-${idx}`} className="phone-fact-row">
                <dt className="phone-fact-label">{row.label}</dt>
                <dd className="phone-fact-value" style={{ margin: 0 }}>{row.value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="phone-card" data-testid="phone-entity-summary">
          <div className="phone-card-head">
            <div className="phone-card-title">Summary & Description</div>
          </div>
          {summaryText ? (
            <div className="phone-markdown">
              <ProgressiveMarkdownView markdown={summaryText} />
            </div>
          ) : (
            <p className="phone-muted" style={{ margin: 0 }}>
              {detailLoading ? 'Loading summary…' : 'No summary yet — tap Edit to add one.'}
            </p>
          )}
        </section>

        {entityType === 'ip' ? (
          <section className="phone-card" data-testid="phone-ip-assets">
            <div className="phone-card-head">
              <div className="phone-card-title">Assets in this IP</div>
              <div className="phone-detail-actions">
                <span className="kf-badge">{ipAllAssets.length}</span>
                <button
                  type="button"
                  className="kf-icon-btn is-accent"
                  title="New asset under this IP"
                  aria-label="New asset under this IP"
                  onClick={() => openCreateSheet('asset', selected.id)}
                >
                  <Plus size={15} />
                </button>
              </div>
            </div>
            {ipAllAssets.length > 0 ? (
              <>
                <div className="phone-toolbar-row" style={{ marginBottom: 8 }}>
                  <div className="phone-search-box">
                    <Search size={14} className="phone-muted" aria-hidden />
                    <input
                      className="phone-search-input"
                      value={ipAssetQuery}
                      onChange={(e) => setIpAssetQuery(e.target.value)}
                      placeholder="Filter assets…"
                      aria-label="Filter assets in IP"
                    />
                    {ipAssetQuery ? (
                      <button type="button" className="phone-clear-btn" aria-label="Clear" onClick={() => setIpAssetQuery('')}>
                        <X size={13} />
                      </button>
                    ) : null}
                  </div>
                </div>
                <div className="phone-filter-grid">
                  <select
                    className="phone-input phone-filter-select"
                    aria-label="Filter by asset type"
                    value={ipAssetType}
                    onChange={(e) => setIpAssetType(e.target.value)}
                  >
                    <option value="">All types</option>
                    {ASSET_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {formatLabel(t)}
                      </option>
                    ))}
                  </select>
                  <select
                    className="phone-input phone-filter-select"
                    aria-label="Filter by asset status"
                    value={ipAssetStatus}
                    onChange={(e) => setIpAssetStatus(e.target.value)}
                  >
                    <option value="">All statuses</option>
                    {ipAssetStatuses.map((s) => (
                      <option key={s} value={s}>
                        {formatLabel(s)}
                      </option>
                    ))}
                  </select>
                </div>
                {ipFiltersDirty ? (
                  <button
                    type="button"
                    className="phone-link-btn"
                    style={{ marginBottom: 8 }}
                    onClick={() => {
                      setIpAssetQuery('');
                      setIpAssetType('');
                      setIpAssetStatus('');
                    }}
                  >
                    Clear filters
                  </button>
                ) : null}
              </>
            ) : null}
            {ipChildAssets.length === 0 ? (
              <p className="phone-muted" style={{ margin: 0 }}>
                {ipAllAssets.length === 0 ? 'No assets in this IP class yet.' : 'No assets match these filters.'}
              </p>
            ) : (
              <div className="phone-list">
                {ipChildAssets.map((asset) => (
                  <button
                    key={asset.id}
                    type="button"
                    className="phone-tap-row"
                    onClick={() => setSelectedId(asset.id)}
                  >
                    <span className="phone-tap-row-text">
                      <span className="phone-tap-row-title">{asset.title || asset.id}</span>
                      <span className="phone-tap-row-meta">
                        {[
                          asset.code,
                          asset.assetType ? formatLabel(asset.assetType) : undefined,
                          asset.status ? formatLabel(asset.status) : undefined,
                          asset.priority ? formatLabel(asset.priority) : undefined,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                    <ChevronRight size={15} className="phone-muted" />
                  </button>
                ))}
              </div>
            )}
          </section>
        ) : null}

        {entityType === 'project' ? (
          <section className="phone-card" data-testid="phone-project-tasks">
            <div className="phone-card-head">
              <div className="phone-card-title">Tasks</div>
              <span className="kf-badge">{projectTasks.length}</span>
            </div>
            {projectTasks.length === 0 ? (
              <p className="phone-muted" style={{ margin: 0 }}>No tasks linked to this project.</p>
            ) : (
              <div className="phone-list">
                {projectTasks.slice(0, 20).map((task) => (
                  <button
                    key={task.id}
                    type="button"
                    className="phone-tap-row"
                    onClick={() => navigate(phoneTaskDeepLink(task.id))}
                  >
                    <span className="phone-tap-row-text">
                      <span className="phone-tap-row-title">{task.title || task.id}</span>
                      <span className="phone-tap-row-meta">
                        {[task.status ? formatLabel(task.status) : undefined, task.priority ? formatLabel(task.priority) : undefined]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                    <ChevronRight size={15} className="phone-muted" />
                  </button>
                ))}
              </div>
            )}
          </section>
        ) : null}

        <section className="phone-card">
          <div className="phone-card-head">
            <div className="phone-card-title">Linked items</div>
            <span className="kf-badge">{relatedItems.length}</span>
          </div>
          {relatedItems.length === 0 ? (
            <p className="phone-muted" style={{ margin: 0 }}>No linked records yet.</p>
          ) : (
            <div className="phone-list">
              {relatedItems.slice(0, 30).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="phone-tap-row"
                  onClick={() => setSelectedId(item.id)}
                >
                  <span className="phone-tap-row-text">
                    <span className="phone-tap-row-title">{item.title || item.id}</span>
                    <span className="phone-tap-row-meta">
                      {[
                        formatLabel(item.entityType),
                        item.code,
                        item.status ? formatLabel(item.status) : undefined,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                  <ChevronRight size={15} className="phone-muted" />
                </button>
              ))}
            </div>
          )}
        </section>

        {editOpen && editForm && fullDetail ? (
          <ModalBackdrop
            onClose={() => setEditOpen(false)}
            allowBackdropDismiss={!editDirty && !editSaving}
            onBlockedDismiss={() => flashStatus(blockedDismissMessage(), 'warning')}
          >
            <div
              className="phone-sheet"
              role="dialog"
              aria-modal="true"
              aria-label={`Edit ${entityType}`}
              data-testid="phone-entity-edit-sheet"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="phone-sheet-head">
                <h3 className="phone-sheet-title">Edit {formatLabel(entityType)}</h3>
                <button
                  type="button"
                  className="kf-icon-btn"
                  title="Close"
                  aria-label="Close"
                  onClick={() => setEditOpen(false)}
                >
                  <X size={15} />
                </button>
              </div>
              <div className="phone-sheet-body">
                <label className="phone-field">
                  <span>Title</span>
                  <input
                    className="phone-input"
                    value={editForm.title}
                    onChange={(e) => updateEditField('title', e.target.value)}
                  />
                </label>

                <div className="phone-form-grid-2">
                  <label className="phone-field">
                    <span>Status</span>
                    <select
                      className="phone-input"
                      value={editForm.status}
                      onChange={(e) => updateEditField('status', e.target.value)}
                    >
                      {(entityType === 'ip'
                        ? IP_STATUSES
                        : entityType === 'asset'
                          ? ASSET_STATUSES
                          : PROJECT_STATUSES
                      ).map((s) => (
                        <option key={s} value={s}>
                          {formatLabel(s)}
                        </option>
                      ))}
                    </select>
                  </label>

                  {entityType !== 'project' ? (
                    <label className="phone-field">
                      <span>Code</span>
                      <input
                        className="phone-input"
                        value={editForm.code}
                        placeholder="e.g. AET-01"
                        onChange={(e) => updateEditField('code', e.target.value)}
                      />
                    </label>
                  ) : (
                    <label className="phone-field">
                      <span>Health</span>
                      <select
                        className="phone-input"
                        value={editForm.health}
                        onChange={(e) => updateEditField('health', e.target.value)}
                      >
                        <option value="">—</option>
                        {PROJECT_HEALTHS.map((h) => (
                          <option key={h} value={h}>
                            {formatLabel(h)}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>

                {entityType === 'ip' ? (
                  <label className="phone-field">
                    <span>Access classification</span>
                    <input
                      className="phone-input"
                      value={editForm.classification}
                      onChange={(e) => updateEditField('classification', e.target.value)}
                    />
                  </label>
                ) : null}

                {entityType === 'asset' ? (
                  <>
                    <div className="phone-form-grid-2">
                      <label className="phone-field">
                        <span>Asset type</span>
                        <select
                          className="phone-input"
                          value={editForm.assetType}
                          onChange={(e) => updateEditField('assetType', e.target.value)}
                        >
                          {ASSET_TYPES.map((t) => (
                            <option key={t} value={t}>
                              {formatLabel(t)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="phone-field">
                        <span>Priority</span>
                        <select
                          className="phone-input"
                          value={editForm.priority}
                          onChange={(e) => updateEditField('priority', e.target.value)}
                        >
                          <option value="">—</option>
                          {PRIORITIES.map((p) => (
                            <option key={p} value={p}>
                              {formatLabel(p)}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <label className="phone-field">
                      <span>IP class</span>
                      <select
                        className="phone-input"
                        value={editForm.ipId}
                        onChange={(e) => updateEditField('ipId', e.target.value)}
                      >
                        {ips.map((ip) => (
                          <option key={ip.id} value={ip.id}>
                            {ip.title || ip.id}
                          </option>
                        ))}
                      </select>
                    </label>
                  </>
                ) : null}

                {entityType === 'project' ? (
                  <>
                    <div className="phone-form-grid-2">
                      <label className="phone-field">
                        <span>Phase</span>
                        <input
                          className="phone-input"
                          value={editForm.phase}
                          onChange={(e) => updateEditField('phase', e.target.value)}
                        />
                      </label>
                      <label className="phone-field">
                        <span>Priority</span>
                        <select
                          className="phone-input"
                          value={editForm.priority}
                          onChange={(e) => updateEditField('priority', e.target.value)}
                        >
                          <option value="">—</option>
                          {PRIORITIES.map((p) => (
                            <option key={p} value={p}>
                              {formatLabel(p)}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <label className="phone-field">
                      <span>IP class</span>
                      <select
                        className="phone-input"
                        value={editForm.ipId}
                        onChange={(e) => updateEditField('ipId', e.target.value)}
                      >
                        <option value="">No IP class</option>
                        {ips.map((ip) => (
                          <option key={ip.id} value={ip.id}>
                            {ip.title || ip.id}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="phone-field">
                      <span>Next action</span>
                      <input
                        className="phone-input"
                        value={editForm.nextAction}
                        onChange={(e) => updateEditField('nextAction', e.target.value)}
                      />
                    </label>
                  </>
                ) : null}

                {entityType !== 'project' ? (
                  <label className="phone-field">
                    <span>Tags (comma-separated)</span>
                    <input
                      className="phone-input"
                      value={editForm.tagsText}
                      placeholder="tag1, tag2"
                      onChange={(e) => updateEditField('tagsText', e.target.value)}
                    />
                  </label>
                ) : null}

                {entityType === 'asset' || entityType === 'project' ? (
                  <div className="phone-sheet-section">
                    <div className="phone-card-head" style={{ marginBottom: 6 }}>
                      <span className="phone-card-title">External links</span>
                      <button
                        type="button"
                        className="kf-icon-btn is-accent"
                        title="Add external link"
                        aria-label="Add external link"
                        onClick={() =>
                          updateEditField('links', [
                            ...editForm.links,
                            { id: newAssetLinkId(), kind: 'url', label: '', value: '' },
                          ])
                        }
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                    {editForm.links.length === 0 ? (
                      <p className="phone-field-hint" style={{ margin: 0 }}>
                        Add a URL, GitHub repo, file, or folder link.
                      </p>
                    ) : null}
                    {editForm.links.map((link, index) => (
                      <div key={link.id} className="phone-link-edit-row">
                        <div className="phone-link-edit-head">
                          <select
                            className="phone-input phone-filter-select"
                            aria-label="Link kind"
                            value={link.kind}
                            onChange={(e) => {
                              const nextKind = e.target.value as ExternalLinkKind;
                              updateEditField(
                                'links',
                                editForm.links.map((item, i) => (i === index ? { ...item, kind: nextKind } : item)),
                              );
                            }}
                          >
                            {EXTERNAL_LINK_KINDS.map((k) => (
                              <option key={k} value={k}>
                                {externalLinkKindLabel(k)}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            className="kf-icon-btn is-danger"
                            title="Remove link"
                            aria-label="Remove link"
                            onClick={() =>
                              updateEditField(
                                'links',
                                editForm.links.filter((item) => item.id !== link.id),
                              )
                            }
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                        <input
                          className="phone-input"
                          placeholder="Label (optional)"
                          aria-label="Link label"
                          value={link.label}
                          onChange={(e) =>
                            updateEditField(
                              'links',
                              editForm.links.map((item, i) => (i === index ? { ...item, label: e.target.value } : item)),
                            )
                          }
                        />
                        <input
                          className="phone-input"
                          type={link.kind === 'url' ? 'url' : 'text'}
                          placeholder={
                            link.kind === 'github_repo'
                              ? 'owner/repo or https://github.com/owner/repo'
                              : link.kind === 'url'
                                ? 'https://…'
                                : 'Path'
                          }
                          aria-label="Link value"
                          value={link.value}
                          onChange={(e) =>
                            updateEditField(
                              'links',
                              editForm.links.map((item, i) => (i === index ? { ...item, value: e.target.value } : item)),
                            )
                          }
                        />
                      </div>
                    ))}
                  </div>
                ) : null}

                <label className="phone-field">
                  <span>Summary / Description (Markdown)</span>
                  <textarea
                    className="phone-input phone-code-area"
                    rows={6}
                    value={editForm.markdown}
                    placeholder="Write markdown description…"
                    onChange={(e) => updateEditField('markdown', e.target.value)}
                  />
                </label>

                <div className="phone-sheet-actions">
                  <button
                    type="button"
                    className="btn primary phone-full-btn"
                    disabled={editSaving}
                    onClick={() => void handleSaveEdit()}
                  >
                    {editSaving ? 'Saving…' : 'Save changes'}
                  </button>
                </div>
              </div>
            </div>
          </ModalBackdrop>
        ) : null}

        {renderCreateSheet()}
      </div>
    );
  }

  const browseFiltersDirty = Boolean(browseAssetType || browseAssetStatus);

  return (
    <div className="phone-screen" data-testid="phone-projects">
      <div className="phone-toolbar-row">
        <div className="phone-search-box">
          <Search size={15} className="phone-muted" aria-hidden />
          <input
            className="phone-search-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter IPs, projects, assets…"
            aria-label="Filter projects and IPs"
          />
          {query ? (
            <button type="button" className="phone-clear-btn" aria-label="Clear" onClick={() => setQuery('')}>
              <X size={14} />
            </button>
          ) : null}
        </div>
        <button
          type="button"
          className="kf-icon-btn is-accent"
          title={`New ${tab === 'ip' ? 'IP class' : tab}`}
          aria-label={`New ${tab === 'ip' ? 'IP class' : tab}`}
          onClick={() => openCreateSheet(tab)}
        >
          <Plus size={15} />
        </button>
        <button type="button" className="kf-icon-btn" title="Refresh" aria-label="Refresh" onClick={() => void load()}>
          <RefreshCw size={15} className={loading ? 'spin' : undefined} />
        </button>
      </div>

      {staleAge ? (
        <p className="phone-muted" style={{ margin: '0 0 8px', fontSize: 12 }}>
          {staleAge} · showing cached catalogue
        </p>
      ) : null}

      <div className="phone-filter-strip" role="tablist">
        {TABS.map((t) => {
          const count = entities.filter((e) => e.entityType === t.id).length;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={`phone-filter-pill${tab === t.id ? ' is-active' : ''}`}
              onClick={() => setTab(t.id)}
            >
              {t.label} ({count})
            </button>
          );
        })}
      </div>

      {tab === 'ip' || tab === 'asset' ? (
        <div className="phone-filter-grid">
          <select
            className="phone-input phone-filter-select"
            aria-label="Filter assets by type"
            value={browseAssetType}
            onChange={(e) => setBrowseAssetType(e.target.value)}
          >
            <option value="">All asset types</option>
            {ASSET_TYPES.map((t) => (
              <option key={t} value={t}>
                {formatLabel(t)}
              </option>
            ))}
          </select>
          <select
            className="phone-input phone-filter-select"
            aria-label="Filter assets by status"
            value={browseAssetStatus}
            onChange={(e) => setBrowseAssetStatus(e.target.value)}
          >
            <option value="">All asset statuses</option>
            {assetStatuses.map((s) => (
              <option key={s} value={s}>
                {formatLabel(s)}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {browseFiltersDirty && (tab === 'ip' || tab === 'asset') ? (
        <button
          type="button"
          className="phone-link-btn"
          style={{ marginBottom: 8 }}
          onClick={() => {
            setBrowseAssetType('');
            setBrowseAssetStatus('');
          }}
        >
          Clear asset filters
        </button>
      ) : null}

      {loading && entities.length === 0 ? (
        <p className="phone-muted" style={{ padding: 12 }}>Loading library…</p>
      ) : filtered.length === 0 ? (
        <div className="phone-empty">
          <Layers size={22} className="phone-muted" />
          <p>No {tab}s found.</p>
        </div>
      ) : tab === 'ip' ? (
        <div className="phone-card-list" data-testid="phone-ip-hierarchy">
          {filtered.map((ip) => {
            const allChildren = assetsByIp.get(ip.id) ?? [];
            const needle = query.trim().toLowerCase();
            const visibleChildren = allChildren.filter((child) => {
              if (browseAssetType && child.assetType !== browseAssetType) return false;
              if (browseAssetStatus && child.status !== browseAssetStatus) return false;
              if (
                needle &&
                !`${ip.title ?? ''} ${ip.classification ?? ''}`.toLowerCase().includes(needle) &&
                !`${child.title ?? ''} ${child.code ?? ''} ${child.assetType ?? ''} ${child.status ?? ''}`
                  .toLowerCase()
                  .includes(needle)
              ) {
                return false;
              }
              return true;
            });
            const isExpanded =
              expandedIps[ip.id] ?? (Boolean(browseAssetType || browseAssetStatus || needle) && visibleChildren.length > 0);
            return (
              <section key={ip.id} className="phone-card phone-ip-tree-card">
                <div className="phone-ip-tree-head">
                  <button
                    type="button"
                    className="phone-ip-tree-toggle"
                    aria-expanded={isExpanded}
                    aria-label={isExpanded ? `Collapse ${ip.title || ip.id}` : `Expand ${ip.title || ip.id}`}
                    title={isExpanded ? 'Collapse assets' : 'Expand assets'}
                    onClick={() => setExpandedIps((prev) => ({ ...prev, [ip.id]: !isExpanded }))}
                  >
                    {isExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                  </button>
                  <button
                    type="button"
                    className="phone-ip-tree-main"
                    onClick={() => setSelectedId(ip.id)}
                  >
                    <span className="phone-tap-row-text">
                      <span className="phone-tap-row-title">{ip.title || ip.id}</span>
                      <span className="phone-tap-row-meta">
                        {[
                          ip.classification,
                          ip.status ? formatLabel(ip.status) : undefined,
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'IP'}
                      </span>
                    </span>
                    <span className="kf-badge" title={`${allChildren.length} assets`}>
                      {allChildren.length}
                    </span>
                  </button>
                </div>
                {isExpanded ? (
                  <div className="phone-ip-tree-children">
                    {visibleChildren.length === 0 ? (
                      <p className="phone-muted" style={{ margin: '2px 0', fontSize: 12 }}>
                        {allChildren.length === 0 ? 'No assets yet.' : 'No assets match current filters.'}
                      </p>
                    ) : (
                      visibleChildren.map((asset) => (
                        <button
                          key={asset.id}
                          type="button"
                          className="phone-tap-row"
                          onClick={() => setSelectedId(asset.id)}
                        >
                          <span className="phone-tap-row-text">
                            <span className="phone-tap-row-title">{asset.title || asset.id}</span>
                            <span className="phone-tap-row-meta">
                              {[
                                asset.code,
                                asset.assetType ? formatLabel(asset.assetType) : undefined,
                                asset.status ? formatLabel(asset.status) : undefined,
                                asset.priority ? formatLabel(asset.priority) : undefined,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          </span>
                          <ChevronRight size={14} className="phone-muted" />
                        </button>
                      ))
                    )}
                  </div>
                ) : null}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="phone-card-list">
          {filtered.map((item) => (
            <button
              key={item.id}
              type="button"
              className="phone-tap-row phone-list-card"
              onClick={() => setSelectedId(item.id)}
            >
              <span className="phone-tap-row-text">
                <span className="phone-tap-row-title">{item.title || item.id}</span>
                <span className="phone-tap-row-meta">
                  {[
                    item.code,
                    item.assetType ? formatLabel(item.assetType) : undefined,
                    item.status ? formatLabel(item.status) : undefined,
                    item.phase ? formatLabel(item.phase) : undefined,
                    item.priority ? formatLabel(item.priority) : undefined,
                  ]
                    .filter(Boolean)
                    .join(' · ') || item.entityType}
                </span>
              </span>
              <ChevronRight size={15} className="phone-muted" />
            </button>
          ))}
        </div>
      )}

      {renderCreateSheet()}
    </div>
  );
}
