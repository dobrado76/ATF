import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Calendar, ChevronLeft, ChevronRight, Edit3, Eye, FileText, Plus, RefreshCw, Save, Search, X } from 'lucide-react';
import type { SearchHitDto } from '../../shared/contracts';
import { ModalBackdrop } from '../components/ModalBackdrop';
import { ProgressiveMarkdownView } from '../components/ProgressiveMarkdownView';
import { formatEntityType, formatLabel } from '../lib/formatLabel';
import { useAssigneeDirectory } from '../lib/taskAssignee';
import { flashStatus } from '../state/statusBar';
import {
  formatPhoneCacheAge,
  PHONE_CACHE_CALENDAR,
  PHONE_CACHE_TASKS,
  readPhoneCachePayload,
  readPhoneCacheSavedAt,
  writePhoneCache,
} from './phoneCache';
import { getPhoneHomeLinkState, subscribePhoneHomeLink } from './phoneHomeLink';
import { PHONE_HOME_RECOVERED_EVENT } from './phoneHomeRestartPopup';
import {
  enqueuePhoneOutbox,
  flushPhoneOutboxToHome,
  isPhoneEntityQueued,
  newPhoneLocalEntityId,
  newPhoneOutboxId,
  phoneOutboxQueuedCount,
} from './phoneOutbox';

type BlogRow = { id: string; name?: string; title?: string };
type ArticleRow = {
  id: string;
  localId?: string | null;
  postId?: string;
  slug?: string;
  title: string;
  status?: string;
  publishedAt?: string;
  updatedAt?: string | null;
  body?: string;
  markdown?: string;
  revision?: string | null;
  rawDetail?: import('../../shared/contracts').JournalDetailDto | null;
};

export function PhoneBlogs() {
  const [blogs, setBlogs] = useState<BlogRow[]>([]);
  const [blogId, setBlogId] = useState('');
  const [articles, setArticles] = useState<ArticleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<ArticleRow | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);

  const loadArticles = useCallback(async (targetBlogId: string) => {
    setLoading(true);
    try {
      const res = await window.mmg?.journal?.list?.(targetBlogId);
      const raw = Array.isArray(res) ? res : (res?.articles ?? []);
      setArticles(
        raw.map((a) => ({
          id: a.localId || a.postId || a.slug,
          localId: a.localId,
          postId: a.postId,
          slug: a.slug,
          title: a.title,
          status: a.editorialStatus || a.publicationState,
          publishedAt: a.publishedAt,
          updatedAt: a.updatedAt,
          revision: a.revision,
        })),
      );
    } catch {
      setArticles([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      setLoading(true);
      try {
        const res = await window.mmg?.journal?.listBlogs?.() as unknown as { blogs?: BlogRow[] } | BlogRow[] | null;
        const list = Array.isArray(res) ? res : (res?.blogs ?? []);
        setBlogs(list);
        const firstId = list[0]?.id ?? '';
        setBlogId(firstId);
        if (firstId) await loadArticles(firstId);
      } finally {
        setLoading(false);
      }
    })();
  }, [loadArticles]);

  const openArticle = async (row: ArticleRow) => {
    try {
      const res = await window.mmg?.journal?.open?.(row.localId || row.postId || row.id, blogId);
      const detail = res && typeof res === 'object' && 'detail' in res ? (res as { detail?: import('../../shared/contracts').JournalDetailDto }).detail : (res as unknown as import('../../shared/contracts').JournalDetailDto | null);
      const markdown =
        detail?.record?.article?.markdown ??
        detail?.remoteArticle?.markdown ??
        row.markdown ??
        row.body ??
        '';
      const full: ArticleRow = {
        ...row,
        localId: detail?.localId ?? row.localId,
        revision: detail?.revision ?? row.revision,
        markdown,
        body: markdown,
        rawDetail: detail ?? null,
      };
      setSelected(full);
      setDraft(markdown);
      setEditing(false);
    } catch {
      setSelected(row);
      setDraft(row.markdown || row.body || '');
      setEditing(false);
    }
  };

  const saveDraft = async () => {
    if (!selected || !selected.rawDetail) {
      flashStatus('Open a local draft to save edits.', 'warning');
      return;
    }
    setSaving(true);
    try {
      const detail = selected.rawDetail;
      const res = await window.mmg?.journal?.save?.({
        blogId,
        localId: detail.localId,
        expectedRevision: detail.revision,
        title: detail.record.title || selected.title,
        editorialStatus: detail.record.editorialStatus || 'draft',
        notes: detail.record.notes,
        article: {
          ...detail.record.article,
          markdown: draft,
        },
        links: detail.record.links,
        remixes: detail.record.remixes,
      });
      flashStatus(res?.message || (res?.ok === false ? 'Could not save draft.' : 'Draft saved.'), res?.ok === false ? 'warning' : 'success');
      if (res?.ok) {
        setSelected({ ...selected, body: draft, markdown: draft, rawDetail: res.detail, revision: res.detail.revision });
        setEditing(false);
      }
    } finally {
      setSaving(false);
    }
  };

  if (selected) {
    return (
      <div className="phone-screen" data-testid="phone-blog-article">
        <div className="phone-detail-bar">
          <button type="button" className="phone-back-btn" onClick={() => { setSelected(null); setEditing(false); }}>
            <ArrowLeft size={16} />
            <span>Blogs</span>
          </button>
          <button
            type="button"
            className={`kf-icon-btn${editing ? ' is-accent' : ''}`}
            title={editing ? 'Preview' : 'Edit draft'}
            aria-label={editing ? 'Preview' : 'Edit draft'}
            onClick={() => setEditing((v) => !v)}
          >
            {editing ? <Eye size={15} /> : <Edit3 size={15} />}
          </button>
        </div>
        <div className="phone-card">
          <h3 style={{ margin: '0 0 6px' }}>{selected.title}</h3>
          <div className="phone-tap-row-meta" style={{ marginBottom: 10 }}>
            {[selected.status, (selected.publishedAt || selected.updatedAt)?.slice(0, 10)].filter(Boolean).join(' · ')}
          </div>
          {editing ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <textarea className="phone-input phone-code-area" rows={16} value={draft} onChange={(e) => setDraft(e.target.value)} />
              <button type="button" className="btn primary phone-full-btn" disabled={saving} onClick={() => void saveDraft()}>
                <Save size={15} /> <span>{saving ? 'Saving…' : 'Save draft'}</span>
              </button>
            </div>
          ) : (
            <div className="phone-markdown">
              <ProgressiveMarkdownView markdown={selected.markdown || selected.body || '_No draft text yet._'} />
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="phone-screen" data-testid="phone-blogs">
      <div className="phone-toolbar-row">
        <div className="phone-card-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <FileText size={16} className="phone-accent-icon" />
          <span>Blogs &amp; Drafts</span>
        </div>
        <button type="button" className="kf-icon-btn" style={{ marginLeft: 'auto' }} title="Refresh" aria-label="Refresh" onClick={() => blogId && void loadArticles(blogId)}>
          <RefreshCw size={15} className={loading ? 'spin' : undefined} />
        </button>
      </div>

      {blogs.length > 1 ? (
        <div className="phone-filter-strip">
          {blogs.map((b) => (
            <button
              key={b.id}
              type="button"
              className={`phone-filter-pill${blogId === b.id ? ' is-active' : ''}`}
              onClick={() => { setBlogId(b.id); void loadArticles(b.id); }}
            >
              {b.name || b.title || b.id}
            </button>
          ))}
        </div>
      ) : null}

      {loading && articles.length === 0 ? (
        <p className="phone-muted" style={{ padding: 12 }}>Loading articles…</p>
      ) : articles.length === 0 ? (
        <div className="phone-empty"><p>No articles in this blog yet.</p></div>
      ) : (
        <div className="phone-card-list">
          {articles.map((art) => (
            <button key={art.id} type="button" className="phone-tap-row phone-list-card" onClick={() => void openArticle(art)}>
              <span className="phone-tap-row-text">
                <span className="phone-tap-row-title">{art.title}</span>
                <span className="phone-tap-row-meta">{[art.status, (art.publishedAt || art.updatedAt)?.slice(0, 10)].filter(Boolean).join(' · ')}</span>
              </span>
              <ChevronRight size={15} className="phone-muted" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

type AgendaItem = {
  id: string;
  title: string;
  kind: string;
  date: string;
  status?: string;
  assignee?: string;
  route: string;
  notes?: string;
  sprintId?: string;
  projectId?: string;
};

const QUEUED_FLASH = 'Not saved — home unreachable. Retry when home is up.';

function agendaRoute(entityType: string, entityId?: string): string {
  if (entityType === 'task') {
    return entityId ? `/phone/tasks?taskId=${encodeURIComponent(entityId)}` : '/phone/tasks';
  }
  if (entityType === 'journal_article') return '/phone/blogs';
  return '/phone/projects';
}

function buildAgendaFromEntities(entities: Array<{
  id: string;
  entityType: string;
  title?: string;
  status?: string;
  assignee?: string;
  scheduledStart?: string;
  dueAt?: string;
  completedAt?: string;
  scheduledAt?: string;
  publishedAt?: string;
  description?: string;
  sprintId?: string;
  projectId?: string;
}>): AgendaItem[] {
  const rows: AgendaItem[] = [];
  for (const e of entities) {
    const dt = e.scheduledStart || e.dueAt || e.completedAt || e.scheduledAt || e.publishedAt;
    if (!dt) continue;
    rows.push({
      id: e.id,
      title: e.title || e.id,
      kind: e.entityType,
      date: dt.slice(0, 10),
      status: e.status,
      ...(typeof e.assignee === 'string' && e.assignee ? { assignee: e.assignee } : {}),
      route: agendaRoute(e.entityType, e.id),
      ...(typeof e.description === 'string' && e.description ? { notes: e.description } : {}),
      ...(typeof e.sprintId === 'string' && e.sprintId ? { sprintId: e.sprintId } : {}),
      ...(typeof e.projectId === 'string' && e.projectId ? { projectId: e.projectId } : {}),
    });
  }
  rows.sort((a, b) => a.date.localeCompare(b.date));
  return rows;
}

/** When the full entities query fails, fall back to dated tasks from the tasks cache. */
function agendaFromTasksCache(): AgendaItem[] {
  const tasks = readPhoneCachePayload<Array<{
    id?: string;
    title?: string;
    status?: string;
    dueAt?: string;
    description?: string;
  }>>(PHONE_CACHE_TASKS) ?? [];
  return buildAgendaFromEntities(
    tasks
      .filter((t) => t && typeof t === 'object' && t.id && t.dueAt)
      .map((t) => ({
        id: String(t.id),
        entityType: 'task',
        title: t.title,
        status: t.status,
        dueAt: t.dueAt,
        description: t.description,
      })),
  );
}

function phoneWritesOffline(): boolean {
  return getPhoneHomeLinkState().status === 'offline';
}

export function PhoneCalendar() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const assignees = useAssigneeDirectory();
  const focusDateRaw = (searchParams.get('date') ?? '').trim();
  const focusDate = /^\d{4}-\d{2}-\d{2}$/.test(focusDateRaw) ? focusDateRaw : '';
  const sprintFilter = (searchParams.get('sprintId') ?? '').trim();
  const projectFilter = (searchParams.get('projectId') ?? '').trim();
  const [calendarView, setCalendarView] = useState<'agenda' | 'month'>(() =>
    focusDate && focusDate < new Date().toISOString().slice(0, 10) ? 'month' : 'agenda',
  );
  const [monthCursor, setMonthCursor] = useState(() => {
    if (focusDate) {
      const [y, m] = focusDate.split('-').map(Number);
      return new Date(Date.UTC(y!, m! - 1, 1));
    }
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  });

  const [items, setItems] = useState<AgendaItem[]>(() =>
    readPhoneCachePayload<AgendaItem[]>(PHONE_CACHE_CALENDAR) ?? agendaFromTasksCache(),
  );
  const [loading, setLoading] = useState(true);
  const [staleAge, setStaleAge] = useState(() => formatPhoneCacheAge(readPhoneCacheSavedAt(PHONE_CACHE_CALENDAR)));
  const [queuedCount, setQueuedCount] = useState(() => phoneOutboxQueuedCount());
  const [createOpen, setCreateOpen] = useState(false);
  const [editItem, setEditItem] = useState<AgendaItem | null>(null);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [noteDate, setNoteDate] = useState(
    () => focusDate || new Date().toISOString().slice(0, 10),
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (focusDate) setNoteDate(focusDate);
  }, [focusDate]);

  const refreshQueued = useCallback(() => {
    setQueuedCount(phoneOutboxQueuedCount());
  }, []);

  const adoptAgenda = useCallback((rows: AgendaItem[]) => {
    setItems(rows);
    writePhoneCache(PHONE_CACHE_CALENDAR, rows);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (phoneWritesOffline()) {
        const cached = readPhoneCachePayload<AgendaItem[]>(PHONE_CACHE_CALENDAR);
        if (cached?.length) adoptAgenda(cached);
        else adoptAgenda(agendaFromTasksCache());
        setStaleAge(formatPhoneCacheAge(readPhoneCacheSavedAt(PHONE_CACHE_CALENDAR) || readPhoneCacheSavedAt(PHONE_CACHE_TASKS)));
        return;
      }
      const [entitiesRaw, taskListed] = await Promise.all([
        window.mmg?.entities?.query?.({}).catch(() => null),
        window.mmg?.tasks?.list?.().catch(() => null),
      ]);
      const entities = entitiesRaw as Array<{
        id: string;
        entityType: string;
        title?: string;
        status?: string;
        dueAt?: string;
        scheduledAt?: string;
        publishedAt?: string;
        description?: string;
        sprintId?: string;
        projectId?: string;
      }> | null;

      const taskMetaById = new Map<string, {
        sprintId?: string;
        projectId?: string;
        scheduledStart?: string;
        dueAt?: string;
        completedAt?: string;
        assignee?: string;
        status?: string;
      }>();
      if (Array.isArray(taskListed)) {
        for (const row of taskListed as Array<{ id?: string; record?: Record<string, unknown> }>) {
          if (!row?.id) continue;
          const rec = row.record ?? {};
          const assignment = rec.assignment && typeof rec.assignment === 'object'
            ? (rec.assignment as Record<string, unknown>)
            : undefined;
          const assignee =
            (typeof rec.assignee === 'string' && rec.assignee.trim()) ||
            (typeof assignment?.assigneeEmployeeId === 'string' && assignment.assigneeEmployeeId.trim()) ||
            undefined;
          taskMetaById.set(row.id, {
            sprintId: typeof rec.sprintId === 'string' ? rec.sprintId : undefined,
            projectId: typeof rec.projectId === 'string' ? rec.projectId : undefined,
            scheduledStart: typeof rec.scheduledStart === 'string' ? rec.scheduledStart : undefined,
            dueAt: typeof rec.dueAt === 'string' ? rec.dueAt : undefined,
            completedAt: typeof rec.completedAt === 'string' ? rec.completedAt : undefined,
            assignee,
            status: typeof rec.status === 'string' ? rec.status : undefined,
          });
        }
      }

      if (!Array.isArray(entities)) {
        const cached = readPhoneCachePayload<AgendaItem[]>(PHONE_CACHE_CALENDAR);
        if (cached?.length) {
          adoptAgenda(
            cached.map((row) => {
              const meta = taskMetaById.get(row.id);
              return meta
                ? {
                    ...row,
                    ...(meta.sprintId ? { sprintId: meta.sprintId } : {}),
                    ...(meta.projectId ? { projectId: meta.projectId } : {}),
                    ...(meta.assignee ? { assignee: meta.assignee } : {}),
                  }
                : row;
            }),
          );
        } else {
          adoptAgenda(agendaFromTasksCache());
        }
        setStaleAge(formatPhoneCacheAge(readPhoneCacheSavedAt(PHONE_CACHE_CALENDAR) || readPhoneCacheSavedAt(PHONE_CACHE_TASKS)));
        return;
      }

      const enriched = entities.map((entity) => {
        if (entity.entityType !== 'task') return entity;
        const meta = taskMetaById.get(entity.id);
        return {
          ...entity,
          sprintId: entity.sprintId || meta?.sprintId,
          projectId: entity.projectId || meta?.projectId,
          scheduledStart: meta?.scheduledStart,
          dueAt: entity.dueAt || meta?.dueAt,
          completedAt: meta?.completedAt,
          assignee: meta?.assignee,
          status: entity.status || meta?.status,
        };
      });
      const rows = buildAgendaFromEntities(enriched);
      const cached = readPhoneCachePayload<AgendaItem[]>(PHONE_CACHE_CALENDAR) ?? [];
      const localPending = cached.filter((row) => row.id.startsWith('local_') && isPhoneEntityQueued(row.id));
      const merged = [
        ...localPending.filter((local) => !rows.some((n) => n.id === local.id)),
        ...rows,
      ].sort((a, b) => a.date.localeCompare(b.date));
      adoptAgenda(merged);
      setStaleAge('');
    } finally {
      setLoading(false);
      refreshQueued();
    }
  }, [adoptAgenda, refreshQueued]);

  const flushQueued = useCallback(async () => {
    if (getPhoneHomeLinkState().status !== 'ok') return;
    if (!phoneOutboxQueuedCount()) return;
    const result = await flushPhoneOutboxToHome();
    refreshQueued();
    if (result.sent) {
      flashStatus(
        result.remaining
          ? `Sent ${result.sent} queued · ${result.remaining} left.`
          : `Sent ${result.sent} queued change(s).`,
        'success',
      );
      await load();
    }
  }, [load, refreshQueued]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const unsub = subscribePhoneHomeLink((next) => {
      if (next.status === 'ok') void flushQueued();
    });
    const onRecovered = () => { void flushQueued(); void load(); };
    window.addEventListener(PHONE_HOME_RECOVERED_EVENT, onRecovered);
    void flushQueued();
    return () => {
      unsub();
      window.removeEventListener(PHONE_HOME_RECOVERED_EVENT, onRecovered);
    };
  }, [flushQueued, load]);

  const today = new Date().toISOString().slice(0, 10);
  const scopedItems = useMemo(() => {
    let rows = items;
    if (sprintFilter) {
      rows = rows.filter((item) => item.kind !== 'task' || item.sprintId === sprintFilter);
    }
    if (projectFilter) {
      rows = rows.filter((item) => item.kind !== 'task' || item.projectId === projectFilter);
    }
    return rows;
  }, [items, projectFilter, sprintFilter]);

  const groups = useMemo(() => {
    const onDay: AgendaItem[] = [];
    const overdue: AgendaItem[] = [];
    const upcoming: AgendaItem[] = [];
    for (const item of scopedItems) {
      if (focusDate && item.date === focusDate) {
        onDay.push(item);
        continue;
      }
      if (item.date < today && item.status !== 'done' && item.status !== 'completed' && item.kind === 'task') {
        overdue.push(item);
      } else if (item.date >= today) {
        upcoming.push(item);
      }
    }
    return { onDay, overdue, upcoming: upcoming.slice(0, 40) };
  }, [focusDate, scopedItems, today]);

  const openCreate = () => {
    setEditItem(null);
    setNoteTitle('');
    setNoteBody('');
    setNoteDate(new Date().toISOString().slice(0, 10));
    setCreateOpen(true);
  };

  const openEdit = (item: AgendaItem) => {
    if (item.kind !== 'task') {
      navigate(item.route);
      return;
    }
    setEditItem(item);
    setNoteTitle(item.title);
    setNoteBody(item.notes ?? '');
    setNoteDate(item.date);
    setCreateOpen(true);
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim() || !noteDate) return;
    setSaving(true);
    try {
      const dueAt = `${noteDate}T12:00:00.000Z`;
      if (editItem) {
        if (phoneWritesOffline() || editItem.id.startsWith('local_')) {
          if (editItem.id.startsWith('local_')) {
            enqueuePhoneOutbox({
              id: newPhoneOutboxId(),
              kind: 'calendarNote',
              payload: {
                localId: editItem.id,
                title: noteTitle.trim(),
                ...(noteBody.trim() ? { notes: noteBody.trim() } : {}),
                dueAt,
              },
            });
          } else {
            enqueuePhoneOutbox({
              id: newPhoneOutboxId(),
              kind: 'taskSave',
              payload: {
                id: editItem.id,
                title: noteTitle.trim(),
                description: noteBody,
                dueAt,
              },
            });
          }
          adoptAgenda(
            items.map((row) => (
              row.id === editItem.id
                ? {
                    ...row,
                    title: noteTitle.trim(),
                    date: noteDate,
                    notes: noteBody.trim() || undefined,
                  }
                : row
            )).sort((a, b) => a.date.localeCompare(b.date)),
          );
          refreshQueued();
          setCreateOpen(false);
          flashStatus(QUEUED_FLASH, 'warning', 8_000);
          return;
        }
        const got = await window.mmg?.entities?.get?.(editItem.id);
        const record = (got && typeof got === 'object' && 'record' in got
          ? (got as { record: Record<string, unknown> }).record
          : { title: noteTitle.trim() }) as Record<string, unknown>;
        const expectedRevision =
          got && typeof got === 'object' && 'revision' in got && typeof (got as { revision?: unknown }).revision === 'string'
            ? (got as { revision: string }).revision
            : '';
        const res = await window.mmg?.entities?.save?.({
          id: editItem.id,
          expectedRevision,
          record: {
            ...record,
            title: noteTitle.trim(),
            description: noteBody,
            dueAt,
          },
        });
        if (res && typeof res === 'object' && 'ok' in res && !(res as { ok: boolean }).ok) {
          flashStatus(String((res as { message?: string }).message ?? 'Save failed.'), 'warning');
          return;
        }
        flashStatus('Agenda item saved.', 'success');
        setCreateOpen(false);
        await load();
        return;
      }

      if (phoneWritesOffline()) {
        const localId = newPhoneLocalEntityId('local');
        enqueuePhoneOutbox({
          id: newPhoneOutboxId(),
          kind: 'calendarNote',
          payload: {
            localId,
            title: noteTitle.trim(),
            ...(noteBody.trim() ? { notes: noteBody.trim() } : {}),
            dueAt,
          },
        });
        adoptAgenda(
          [
            {
              id: localId,
              title: noteTitle.trim(),
              kind: 'task',
              date: noteDate,
              status: 'inbox',
              route: '/phone/tasks',
              ...(noteBody.trim() ? { notes: noteBody.trim() } : {}),
            },
            ...items,
          ].sort((a, b) => a.date.localeCompare(b.date)),
        );
        refreshQueued();
        setCreateOpen(false);
        flashStatus(QUEUED_FLASH, 'warning', 8_000);
        return;
      }

      const res = await window.mmg?.entities?.create?.({
        entityType: 'task',
        record: {
          title: noteTitle.trim(),
          ...(noteBody.trim() ? { description: noteBody.trim() } : {}),
          status: 'inbox',
          priority: 'medium',
          urgency: 'normal',
          dueAt,
          tags: ['calendar-note'],
        },
      });
      if (res && typeof res === 'object' && 'ok' in res && !(res as { ok: boolean }).ok) {
        flashStatus(String((res as { message?: string }).message ?? 'Could not create note.'), 'warning');
        return;
      }
      flashStatus('Agenda note added.', 'success');
      setCreateOpen(false);
      await load();
    } catch (err) {
      if (getPhoneHomeLinkState().status === 'offline') {
        const dueAt = `${noteDate}T12:00:00.000Z`;
        if (editItem && !editItem.id.startsWith('local_')) {
          enqueuePhoneOutbox({
            id: newPhoneOutboxId(),
            kind: 'taskSave',
            payload: {
              id: editItem.id,
              title: noteTitle.trim(),
              description: noteBody,
              dueAt,
            },
          });
          adoptAgenda(
            items.map((row) => (
              row.id === editItem.id
                ? { ...row, title: noteTitle.trim(), date: noteDate, notes: noteBody.trim() || undefined }
                : row
            )).sort((a, b) => a.date.localeCompare(b.date)),
          );
        } else {
          const localId = editItem?.id.startsWith('local_') ? editItem.id : newPhoneLocalEntityId('local');
          enqueuePhoneOutbox({
            id: newPhoneOutboxId(),
            kind: 'calendarNote',
            payload: {
              localId,
              title: noteTitle.trim(),
              ...(noteBody.trim() ? { notes: noteBody.trim() } : {}),
              dueAt,
            },
          });
          if (editItem) {
            adoptAgenda(
              items.map((row) => (
                row.id === editItem.id
                  ? { ...row, title: noteTitle.trim(), date: noteDate, notes: noteBody.trim() || undefined }
                  : row
              )).sort((a, b) => a.date.localeCompare(b.date)),
            );
          } else {
            adoptAgenda(
              [
                {
                  id: localId,
                  title: noteTitle.trim(),
                  kind: 'task',
                  date: noteDate,
                  status: 'inbox',
                  route: '/phone/tasks',
                  ...(noteBody.trim() ? { notes: noteBody.trim() } : {}),
                },
                ...items,
              ].sort((a, b) => a.date.localeCompare(b.date)),
            );
          }
        }
        refreshQueued();
        setCreateOpen(false);
        flashStatus(QUEUED_FLASH, 'warning', 8_000);
        return;
      }
      flashStatus(err instanceof Error ? err.message : 'Could not save agenda item.', 'warning');
    } finally {
      setSaving(false);
    }
  };

  const formDirty = noteTitle.trim().length > 0 || noteBody.trim().length > 0;

  const browseYear = monthCursor.getUTCFullYear();
  const browseMonth = monthCursor.getUTCMonth();
  const browseMonthKey = `${browseYear}-${String(browseMonth + 1).padStart(2, '0')}`;
  const browseMonthLabel = monthCursor.toLocaleString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

  const monthItems = useMemo(
    () =>
      scopedItems
        .filter((item) => item.date.startsWith(browseMonthKey))
        .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title)),
    [browseMonthKey, scopedItems],
  );

  const renderRow = (item: AgendaItem) => {
    const queued = isPhoneEntityQueued(item.id);
    const who = item.assignee ? assignees.label(item.assignee) || item.assignee : '';
    const isDone = item.status === 'completed' || item.status === 'done';
    return (
      <button
        key={item.id}
        type="button"
        className={`phone-tap-row${isDone ? ' is-completed' : ''}`}
        data-testid={`phone-calendar-row-${item.id}`}
        onClick={() => openEdit(item)}
      >
        <span className="phone-tap-row-text">
          <span className="phone-tap-row-title">
            {isDone ? '✓ ' : ''}
            {item.title}
          </span>
          <span className="phone-tap-row-meta">
            {item.date} · {item.kind}
            {who ? ` · ${who}` : ''}
            {item.status ? ` · ${item.status.replace('_', ' ')}` : ''}
            {queued ? ' · Queued' : ''}
          </span>
        </span>
        {queued ? <span className="kf-badge is-warn">Queued</span> : <ChevronRight size={15} className="phone-muted" />}
      </button>
    );
  };

  return (
    <div className="phone-screen" data-testid="phone-calendar">
      <div className="phone-toolbar-row">
        <div className="phone-card-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Calendar size={16} className="phone-accent-icon" />
          <span>Agenda &amp; Schedule</span>
        </div>
        {queuedCount > 0 ? (
          <span className="kf-badge is-warn" title="Not saved — home unreachable" data-testid="phone-calendar-outbox-badge">
            {queuedCount} queued
          </span>
        ) : null}
        <button
          type="button"
          className="kf-icon-btn is-accent"
          style={{ marginLeft: 'auto' }}
          title="Add dated note"
          aria-label="Add dated note"
          onClick={openCreate}
        >
          <Plus size={16} />
        </button>
        <button type="button" className="kf-icon-btn" title="Refresh" aria-label="Refresh" onClick={() => void load()}>
          <RefreshCw size={15} className={loading ? 'spin' : undefined} />
        </button>
      </div>

      {staleAge ? (
        <p className="phone-item-sub" style={{ margin: '0 0 6px' }} data-testid="phone-calendar-stale">
          {staleAge} · showing cached agenda
        </p>
      ) : null}

      {(focusDate || sprintFilter || projectFilter) && (
        <div className="kf-meta-strip" style={{ marginBottom: 8 }} data-testid="phone-calendar-scope">
          {focusDate ? (
            <span className="kf-badge is-accent" data-testid="phone-calendar-focus-date">
              Day: {focusDate}
            </span>
          ) : null}
          {sprintFilter ? (
            <span className="kf-badge is-accent" data-testid="phone-calendar-sprint-filter">
              Sprint: {sprintFilter}
            </span>
          ) : null}
          {projectFilter ? (
            <span className="kf-badge" data-testid="phone-calendar-project-filter">
              Project: {projectFilter}
            </span>
          ) : null}
        </div>
      )}

      <div className="phone-toolbar-row" style={{ marginBottom: 8, gap: 6 }}>
        <button
          type="button"
          className={`btn${calendarView === 'agenda' ? ' primary' : ''}`}
          onClick={() => setCalendarView('agenda')}
        >
          Agenda
        </button>
        <button
          type="button"
          className={`btn${calendarView === 'month' ? ' primary' : ''}`}
          data-testid="phone-calendar-month-tab"
          onClick={() => setCalendarView('month')}
        >
          Month history
        </button>
      </div>

      {calendarView === 'month' ? (
        <section className="phone-card" data-testid="phone-calendar-month-section">
          <div className="phone-toolbar-row" style={{ marginBottom: 10, gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="kf-icon-btn"
              title="Previous month"
              aria-label="Previous month"
              onClick={() => setMonthCursor(new Date(Date.UTC(browseYear, browseMonth - 1, 1)))}
            >
              <ChevronLeft size={16} />
            </button>
            <strong style={{ fontSize: 14 }}>{browseMonthLabel}</strong>
            <button
              type="button"
              className="kf-icon-btn"
              title="Next month"
              aria-label="Next month"
              onClick={() => setMonthCursor(new Date(Date.UTC(browseYear, browseMonth + 1, 1)))}
            >
              <ChevronRight size={16} />
            </button>
            <input
              type="month"
              className="kf-input calendar-month-jump"
              aria-label="Jump to month and year"
              value={browseMonthKey}
              onChange={(e) => {
                const parts = e.currentTarget.value.split('-').map(Number);
                if (parts.length === 2 && parts[0] && parts[1]) {
                  setMonthCursor(new Date(Date.UTC(parts[0], parts[1] - 1, 1)));
                }
              }}
            />
          </div>
          {monthItems.length === 0 ? (
            <p className="phone-muted">No scheduled or completed items in {browseMonthLabel}.</p>
          ) : (
            <div className="phone-list">{monthItems.map(renderRow)}</div>
          )}
        </section>
      ) : null}

      {calendarView === 'agenda' && focusDate ? (
        <section className="phone-card" data-testid="phone-calendar-day-section">
          <div className="phone-card-head">
            <div className="phone-card-title">On {focusDate}</div>
            <span className="kf-badge">{groups.onDay.length}</span>
          </div>
          {groups.onDay.length === 0 ? (
            <p className="phone-muted">No agenda items on this day{sprintFilter ? ' for this sprint' : ''}.</p>
          ) : (
            <div className="phone-list">{groups.onDay.map(renderRow)}</div>
          )}
        </section>
      ) : null}

      {calendarView === 'agenda' && groups.overdue.length > 0 ? (
        <section className="phone-card">
          <div className="phone-card-head">
            <div className="phone-card-title" style={{ color: '#f87171' }}>Overdue</div>
            <span className="kf-badge">{groups.overdue.length}</span>
          </div>
          <div className="phone-list">
            {groups.overdue.map(renderRow)}
          </div>
        </section>
      ) : null}

      {calendarView === 'agenda' ? (
      <section className="phone-card">
        <div className="phone-card-head">
          <div className="phone-card-title">{focusDate ? 'Other upcoming' : 'Upcoming'}</div>
          <span className="kf-badge">{groups.upcoming.length}</span>
        </div>
        {loading && scopedItems.length === 0 ? (
          <p className="phone-muted">Loading schedule…</p>
        ) : groups.upcoming.length === 0 ? (
          <p className="phone-muted">
            {scopedItems.length === 0 && staleAge
              ? 'No cached agenda yet. Open Agenda while home is online once to warm the cache.'
              : sprintFilter || projectFilter
                ? 'No upcoming items match these filters.'
                : 'No upcoming scheduled dates.'}
          </p>
        ) : (
          <div className="phone-list">
            {groups.upcoming.map(renderRow)}
          </div>
        )}
      </section>
      ) : null}

      {createOpen ? (
        <ModalBackdrop
          onClose={() => setCreateOpen(false)}
          allowBackdropDismiss={!formDirty}
          onBlockedDismiss={() => flashStatus('Clear fields or tap Cancel.', 'warning')}
        >
          <form className="modal-dialog phone-modal" onClick={(e) => e.stopPropagation()} onSubmit={(e) => void handleSaveNote(e)}>
            <div className="phone-card-head">
              <h3 style={{ margin: 0 }}>{editItem ? 'Edit agenda item' : 'Dated note'}</h3>
              <button type="button" className="kf-icon-btn" aria-label="Close" onClick={() => setCreateOpen(false)}>
                <X size={15} />
              </button>
            </div>
            <label className="form-field">
              <span>Title</span>
              <input className="phone-input" value={noteTitle} autoFocus onChange={(e) => setNoteTitle(e.target.value)} required />
            </label>
            <label className="form-field">
              <span>Date</span>
              <input className="phone-input" type="date" value={noteDate} onChange={(e) => setNoteDate(e.target.value)} required />
            </label>
            <label className="form-field">
              <span>Notes</span>
              <textarea className="phone-input" rows={4} value={noteBody} onChange={(e) => setNoteBody(e.target.value)} />
            </label>
            <div className="phone-modal-actions">
              <button type="button" className="btn" onClick={() => setCreateOpen(false)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
            </div>
          </form>
        </ModalBackdrop>
      ) : null}
    </div>
  );
}

type PhoneSearchFilter = 'all' | 'ip' | 'wiki' | 'blogs' | 'tasks' | 'projects';

const PHONE_SEARCH_FILTERS: ReadonlyArray<{ id: PhoneSearchFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'ip', label: 'IP' },
  { id: 'wiki', label: 'Wiki' },
  { id: 'blogs', label: 'Blogs' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'projects', label: 'Projects' },
];

const PHONE_SEARCH_DEBOUNCE_MS = 250;

function phoneSearchHitRoute(hit: SearchHitDto): string {
  if (hit.entityType === 'wiki_page') {
    return `/phone/wiki?path=${encodeURIComponent(hit.path)}`;
  }
  if (hit.entityType === 'blog' || hit.entityType === 'journal_article') {
    return '/phone/blogs';
  }
  if (hit.entityType === 'task') {
    return `/phone/tasks?taskId=${encodeURIComponent(hit.entityId)}`;
  }
  if (hit.entityType === 'sprint') return '/phone/sprints';
  if (hit.entityType === 'campaign') return '/phone/campaigns';
  if (hit.entityType === 'deliverable') return '/phone/deliverables';
  if (hit.entityType === 'job') return '/phone/jobs';
  if (hit.entityType === 'report') return '/phone/reports';
  if (hit.entityType === 'metric') return '/phone/metrics';
  return '/phone/projects';
}

function phoneSearchHitMatchesFilter(hit: SearchHitDto, filter: PhoneSearchFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'ip') return hit.entityType === 'ip' || hit.entityType === 'asset';
  if (filter === 'wiki') return hit.entityType === 'wiki_page';
  if (filter === 'blogs') return hit.entityType === 'blog' || hit.entityType === 'journal_article';
  if (filter === 'tasks') return hit.entityType === 'task' || hit.entityType === 'sprint';
  if (filter === 'projects') return hit.entityType === 'project';
  return true;
}

export function PhoneSearch() {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<PhoneSearchFilter>('all');
  const [hits, setHits] = useState<SearchHitDto[]>([]);
  const [busy, setBusy] = useState(false);
  const requestSeqRef = useRef(0);

  const executeSearch = useCallback(async (q: string, activeFilter: PhoneSearchFilter) => {
    const trimmed = q.trim();
    if (!trimmed) {
      setHits([]);
      setBusy(false);
      return;
    }
    const seq = ++requestSeqRef.current;
    setBusy(true);
    try {
      const facetEntityType =
        activeFilter === 'wiki'
          ? 'wiki_page'
          : activeFilter === 'projects'
            ? 'project'
            : undefined;
      const result = await window.mmg?.search?.query?.({
        q: trimmed,
        includeMarkdown: true,
        limit: 60,
        ...(facetEntityType ? { facets: { entityType: facetEntityType } } : {}),
      });
      if (seq !== requestSeqRef.current) return;
      const rawHits = Array.isArray(result?.hits) ? result.hits : [];
      setHits(rawHits);
    } catch {
      if (seq === requestSeqRef.current) setHits([]);
    } finally {
      if (seq === requestSeqRef.current) setBusy(false);
    }
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      requestSeqRef.current += 1;
      setHits([]);
      setBusy(false);
      return;
    }
    setBusy(true);
    const handle = window.setTimeout(() => {
      void executeSearch(trimmed, filter);
    }, PHONE_SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(handle);
  }, [query, filter, executeSearch]);

  const visibleHits = useMemo(
    () => hits.filter((hit) => phoneSearchHitMatchesFilter(hit, filter)),
    [hits, filter],
  );

  return (
    <div className="phone-screen" data-testid="phone-search">
      <form
        className="phone-toolbar-row"
        onSubmit={(e) => {
          e.preventDefault();
          void executeSearch(query, filter);
        }}
      >
        <div className="phone-search-box">
          <Search size={15} className="phone-muted" aria-hidden />
          <input
            className="phone-search-input"
            value={query}
            autoFocus
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tasks, IPs, projects, wiki, blogs…"
            aria-label="Global search"
          />
          {query ? (
            <button
              type="button"
              className="phone-clear-btn"
              aria-label="Clear"
              onClick={() => {
                setQuery('');
                setHits([]);
              }}
            >
              <X size={14} />
            </button>
          ) : null}
        </div>
      </form>

      <div className="phone-filter-strip" role="tablist" aria-label="Filter search by section">
        {PHONE_SEARCH_FILTERS.map((chip) => (
          <button
            key={chip.id}
            type="button"
            role="tab"
            aria-selected={filter === chip.id}
            className={`phone-filter-pill${filter === chip.id ? ' is-active' : ''}`}
            onClick={() => setFilter(chip.id)}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {busy ? (
        <p className="phone-muted" style={{ padding: 12 }}>Searching…</p>
      ) : !query.trim() ? (
        <div className="phone-empty">
          <Search size={24} className="phone-muted" />
          <p>Search across IPs, projects, assets, tasks, wiki notes, and blog articles.</p>
        </div>
      ) : visibleHits.length === 0 ? (
        <div className="phone-empty"><p>No matches for "{query}".</p></div>
      ) : (
        <div className="phone-card-list">
          {visibleHits.map((hit) => (
            <button
              key={`${hit.kind}-${hit.entityType}-${hit.entityId}-${hit.provenance ?? hit.path}`}
              type="button"
              className="phone-tap-row phone-list-card"
              onClick={() => navigate(phoneSearchHitRoute(hit))}
            >
              <span className="phone-tap-row-text">
                <span className="phone-tap-row-title">{hit.title || hit.entityId}</span>
                <span className="phone-tap-row-meta">
                  {formatEntityType(hit.entityType)} · {formatLabel(hit.kind)}
                  {hit.provenance || hit.path ? ` · ${hit.provenance ?? hit.path}` : ''}
                </span>
                {hit.excerpt ? (
                  <span className="phone-tap-row-meta" style={{ marginTop: 2 }}>
                    {hit.excerpt}
                  </span>
                ) : null}
              </span>
              <ChevronRight size={15} className="phone-muted" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
