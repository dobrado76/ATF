import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookPlus, CloudDownload, ExternalLink, FilePlus, Images, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import type { BlogSummaryDto, JournalArticleRowDto, JournalDetailDto, JournalListResultDto, JournalListSortKey } from '../../../shared/contracts';
import { DEFAULT_JOURNAL_TIME_OFFSET, formatJournalTimestamp, normalizeJournalTimeOffset, normalizeJournalTopics } from '../../../shared/contracts';
import { MEANINGFULNESS_BLOG_ID } from '@mmg/domain/journal/blogIds';
import { ArticleDiffDialog } from './ArticleDiffDialog';
import { PageTitle } from '../../components/PageTitle';
import { SortableTh } from '../../components/SortableTh';
import { DEFAULT_JOURNAL_VIEW, usePersistedView } from '../../hooks/usePersistedView';
import { flashStatus } from '../../state/statusBar';

type SortKey = JournalListSortKey;

const SORT_KEYS = new Set<SortKey>(['title', 'slug', 'publishedAt', 'updatedAt', 'category', 'editorial', 'visibility', 'sync']);
const PAGE_SIZES = [10, 25, 50, 100] as const;

const EMPTY: JournalListResultDto = {
  ok: true,
  articles: [],
  manifestEtag: null,
  manifestGeneration: null,
};

export function JournalList({ blogId }: { blogId: string }) {
  const navigate = useNavigate();
  const [blogs, setBlogs] = useState<BlogSummaryDto[]>([]);
  const [blogTitle, setBlogTitle] = useState('Blogs');
  const [result, setResult] = useState<JournalListResultDto>(EMPTY);
  const [view, updateView, , viewReady] = usePersistedView('journalView', DEFAULT_JOURNAL_VIEW);
  const [query, setQuery] = useState('');
  const [configuredTopics, setConfiguredTopics] = useState<string[]>([]);
  const [timeOffset, setTimeOffset] = useState(DEFAULT_JOURNAL_TIME_OFFSET);
  const [busy, setBusy] = useState(false);
  const sortKey: SortKey = SORT_KEYS.has(view.sortKey) ? view.sortKey : 'updatedAt';
  const sortDir = view.sortDir === 'asc' ? 'asc' : 'desc';
  const topic = view.topic;
  const editorial = view.editorial;
  const visibility = view.visibility;
  const pageSize = PAGE_SIZES.includes(view.pageSize) ? view.pageSize : 25;
  const [page, setPage] = useState(1);
  const [diff, setDiff] = useState<{ title: string; base: JournalDetailDto['remoteArticle']; local: JournalDetailDto['record']['article'] } | null>(null);

  const load = async (refresh = false) => {
    setBusy(true);
    try {
      const listed = await window.mmg.journal.listBlogs();
      setBlogs(listed.blogs);
      const active = listed.blogs.find((blog) => blog.id === blogId);
      setBlogTitle(active?.title || 'Blogs');
      if (active?.topics.length) setConfiguredTopics(normalizeJournalTopics(active.topics));
      else if (blogId === MEANINGFULNESS_BLOG_ID) {
        const settings = await window.mmg.settings.get();
        setConfiguredTopics(normalizeJournalTopics(settings.journalTopics));
        setTimeOffset(normalizeJournalTimeOffset(active?.timeOffset || settings.journalTimeOffset));
      } else {
        setConfiguredTopics([]);
      }
      if (active?.timeOffset) setTimeOffset(normalizeJournalTimeOffset(active.timeOffset));
      const next = refresh ? await window.mmg.journal.refresh(blogId) : await window.mmg.journal.list(blogId);
      setResult(next);
      if (!next.ok) flashStatus(next.message ?? 'The blog inventory could not be loaded.', 'error');
      else if (refresh) flashStatus(next.message ?? 'Remote inventory refreshed.', 'success');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void load(false);
  }, [blogId]);

  useEffect(() => {
    if (!viewReady || view.blogId === blogId) return;
    updateView({ blogId });
  }, [blogId, updateView, view.blogId, viewReady]);

  useEffect(() => {
    if (blogs.length === 0 || blogs.some((blog) => blog.id === blogId)) return;
    navigate(`/blogs/${MEANINGFULNESS_BLOG_ID}`, { replace: true });
  }, [blogId, blogs, navigate]);

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = result.articles.filter((row) => {
      if (editorial && row.editorialStatus !== editorial) return false;
      if (topic && !row.categories.includes(topic)) return false;
      if (visibility && row.publicationState !== visibility) return false;
      if (!needle) return true;
      const haystack = [row.title, row.slug, row.postId, row.localId ?? '', ...row.tags, ...row.categories].join(' ').toLowerCase();
      return haystack.includes(needle);
    });
    const direction = sortDir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => direction * compareRows(a, b, sortKey));
  }, [editorial, query, result.articles, sortDir, sortKey, topic, visibility]);

  useEffect(() => {
    setPage(1);
  }, [blogId, editorial, pageSize, query, sortDir, sortKey, topic, visibility]);

  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageStart = rows.length === 0 ? 0 : (currentPage - 1) * pageSize;
  const pageRows = rows.slice(pageStart, pageStart + pageSize);

  const topicOptions = useMemo(() => {
    const extras = result.articles.flatMap((row) => row.categories).filter((name) => !configuredTopics.includes(name));
    const options = [...configuredTopics, ...normalizeJournalTopics(extras).filter((name) => !configuredTopics.includes(name))];
    if (topic && !options.includes(topic)) options.unshift(topic);
    return options;
  }, [configuredTopics, result.articles, topic]);

  const toggleSort = (column: string) => {
    if (!SORT_KEYS.has(column as SortKey)) return;
    const key = column as SortKey;
    if (sortKey === key) updateView({ sortDir: sortDir === 'asc' ? 'desc' : 'asc' });
    else updateView({ sortKey: key, sortDir: key === 'title' || key === 'slug' ? 'asc' : 'desc' });
  };

  const remoteOnly = result.articles.some((row) => row.syncState === 'remote_only');
  const filtersDirty = Boolean(query.trim() || topic || editorial || visibility) || sortKey !== 'updatedAt' || sortDir !== 'desc';

  const clearFilters = () => {
    setQuery('');
    updateView({ topic: '', editorial: '', visibility: '', sortKey: 'updatedAt', sortDir: 'desc' });
  };

  return (
    <div className="journal-page">
      <div className="page-head">
        <div className="journal-list-titlebar">
          <PageTitle hint="Local drafts for this blog. Saving a draft does not change the public website.">
            {blogTitle}
          </PageTitle>
          <div className="journal-title-actions">
            <button
              type="button"
              className="btn icon primary"
              title="New article"
              aria-label="New article"
              disabled={busy}
              onClick={() => void createArticle(blogId, navigate, setBusy)}
            >
              <FilePlus size={15} strokeWidth={1.75} aria-hidden />
            </button>
            <button
              type="button"
              className={`btn icon${busy ? ' is-busy' : ''}`}
              title="Refresh remote inventory"
              aria-label="Refresh remote inventory"
              disabled={busy}
              onClick={() => void load(true)}
            >
              <RefreshCw size={15} strokeWidth={1.75} aria-hidden />
            </button>
            <button
              type="button"
              className="btn icon"
              title={remoteOnly ? 'Sync remote articles into the library' : 'Every remote article is already in the library'}
              aria-label="Sync remote articles into the library"
              disabled={busy || !remoteOnly}
              onClick={() => void syncLibrary(blogId, setResult, setBusy)}
            >
              <CloudDownload size={15} strokeWidth={1.75} aria-hidden />
            </button>
          </div>
          <label className="journal-blog-picker">
            Blog
            <select aria-label="Blog" value={blogId} onChange={(event) => {
              updateView({ blogId: event.target.value });
              navigate(`/blogs/${event.target.value}`);
            }}>
              {blogs.map((blog) => <option key={blog.id} value={blog.id}>{blog.title}</option>)}
            </select>
          </label>
          <div className="journal-blog-actions">
            <button
              type="button"
              className="btn icon"
              title="Media library"
              aria-label="Media library"
              disabled={busy}
              onClick={() => navigate(`/blogs/${blogId}/media`)}
            >
              <Images size={15} strokeWidth={1.75} aria-hidden />
            </button>
            <button
              type="button"
              className="btn icon"
              title="Add blog"
              aria-label="Add blog"
              disabled={busy}
              onClick={() => navigate('/blogs/new')}
            >
              <BookPlus size={15} strokeWidth={1.75} aria-hidden />
            </button>
            <button
              type="button"
              className="btn icon"
              title="Edit blog"
              aria-label="Edit blog"
              disabled={busy}
              onClick={() => navigate(`/blogs/${blogId}/configure`)}
            >
              <Pencil size={15} strokeWidth={1.75} aria-hidden />
            </button>
            <button
              type="button"
              className="btn icon danger"
              title="Delete blog"
              aria-label="Delete blog"
              disabled={busy}
              onClick={() => void removeBlog(blogId, blogTitle, result.articles.length, navigate, setBusy)}
            >
              <Trash2 size={15} strokeWidth={1.75} aria-hidden />
            </button>
          </div>
        </div>
      </div>
      {result.message ? <p className="page-sub">{result.message}</p> : null}
      <section className="panel journal-list-panel">
        <div className="toolbar" style={{ marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>Articles</h3>
          <span className="badge info">{rows.length} shown</span>
        </div>
        <div className="filters">
          <input type="search" value={query} placeholder="Filter title, slug, id, or tags" aria-label="Filter articles" onChange={(event) => setQuery(event.target.value)} />
          <select value={topic} onChange={(event) => updateView({ topic: event.target.value })} aria-label="Topic">
            <option value="">All topics</option>
            {topicOptions.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
          <select value={editorial} onChange={(event) => updateView({ editorial: event.target.value })} aria-label="Editorial status">
            <option value="">All editorial states</option>
            <option value="draft">Draft</option>
            <option value="in_review">In review</option>
            <option value="ready">Ready</option>
          </select>
          <select value={visibility} onChange={(event) => updateView({ visibility: event.target.value })} aria-label="Publication visibility">
            <option value="">All visibility</option>
            <option value="local_only">Local only</option>
            <option value="unpublished">Unpublished</option>
            <option value="scheduled">Scheduled</option>
            <option value="published">Published</option>
          </select>
          <button type="button" className="btn" disabled={!filtersDirty} onClick={clearFilters} title="Reset filters and sort">Reset</button>
        </div>
        {rows.length === 0 ? (
          <div className="empty">No articles match this view.</div>
        ) : (
          <div className="table-wrap">
            <table className="table journal-table">
              <thead>
                <tr>
                  <th className="journal-cover-col" aria-label="Featured image" />
                  <SortableTh label="Title" column="title" activeColumn={sortKey} direction={sortDir} onSort={toggleSort} />
                  <SortableTh label="Slug" column="slug" activeColumn={sortKey} direction={sortDir} onSort={toggleSort} />
                  <SortableTh label="Published" column="publishedAt" activeColumn={sortKey} direction={sortDir} onSort={toggleSort} />
                  <SortableTh label="Updated" column="updatedAt" activeColumn={sortKey} direction={sortDir} onSort={toggleSort} />
                  <SortableTh label="Topics" column="category" activeColumn={sortKey} direction={sortDir} onSort={toggleSort} />
                  <th>Remixes</th>
                  <th>Tags</th>
                  <SortableTh label="Editorial" column="editorial" activeColumn={sortKey} direction={sortDir} onSort={toggleSort} />
                  <SortableTh label="Visibility" column="visibility" activeColumn={sortKey} direction={sortDir} onSort={toggleSort} />
                  <SortableTh label="Sync" column="sync" activeColumn={sortKey} direction={sortDir} onSort={toggleSort} />
                  <th />
                </tr>
              </thead>
              <tbody>
                {pageRows.map((row) => (
                  <tr
                    key={row.localId ?? row.postId}
                    className="journal-article-row"
                    tabIndex={0}
                    aria-label={`Open ${row.title || row.slug}`}
                    onClick={() => void openRow(blogId, row, navigate)}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter' && event.key !== ' ') return;
                      event.preventDefault();
                      void openRow(blogId, row, navigate);
                    }}
                  >
                    <td className="journal-cover-col">
                      {row.coverUrl ? <CoverIcon src={row.coverUrl} /> : <span className="journal-cover is-empty" aria-hidden />}
                    </td>
                    <td>{row.title || '—'}</td>
                    <td><code>{row.slug}</code></td>
                    <td>{formatJournalTimestamp(row.publishedAt, timeOffset) || '—'}</td>
                    <td>{formatJournalTimestamp(row.updatedAt, timeOffset) || '—'}</td>
                    <td>{row.categories.join(', ') || '—'}</td>
                    <td>{row.remixCount || '—'}</td>
                    <td>{row.tags.join(', ') || '—'}</td>
                    <td>{row.editorialStatus ? <span className="badge info">{labelOf(row.editorialStatus)}</span> : '—'}</td>
                    <td>{row.publicationState ? <span className="badge">{labelOf(row.publicationState)}</span> : '—'}</td>
                    <td>{labelOf(row.syncState) || '—'}</td>
                    <td
                      className="journal-row-actions"
                      onClick={(event) => event.stopPropagation()}
                      onKeyDown={(event) => event.stopPropagation()}
                    >
                      {row.localId && row.syncState === 'locally_modified' ? (
                        <button
                          type="button"
                          className="btn"
                          title="Diff against the published article"
                          onClick={() => void openDiff(blogId, row.localId!, setDiff)}
                        >
                          Diff
                        </button>
                      ) : null}
                      {row.publicUrl ? (
                        <button
                          type="button"
                          className="btn icon"
                          title={row.publicUrl}
                          aria-label={`Open ${row.publicUrl}`}
                          onClick={() => void window.mmg.shell.openExternalUrl(row.publicUrl)}
                        >
                          <ExternalLink size={15} strokeWidth={1.75} aria-hidden />
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {rows.length > 0 ? (
          <div className="journal-pagination">
            <span className="journal-page-range">
              {pageStart + 1}–{pageStart + pageRows.length} of {rows.length}
            </span>
            <div className="journal-page-buttons">
              <button type="button" className="btn" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>
                Previous
              </button>
              {pageWindow(currentPage, pageCount).map((item, index) => item === 'gap' ? (
                <span key={`gap-${index}`} className="journal-page-gap" aria-hidden>…</span>
              ) : (
                <button
                  key={item}
                  type="button"
                  className={`btn${item === currentPage ? ' primary' : ''}`}
                  aria-current={item === currentPage ? 'page' : undefined}
                  onClick={() => setPage(item)}
                >
                  {item}
                </button>
              ))}
              <button type="button" className="btn" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}>
                Next
              </button>
            </div>
            <label className="journal-page-size">
              <select
                aria-label="Articles per page"
                value={pageSize}
                onChange={(event) => updateView({ pageSize: pageSizeOf(Number(event.target.value)) })}
              >
                {PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
              </select>
              per page
            </label>
          </div>
        ) : null}
      </section>
      {diff ? (
        <ArticleDiffDialog
          title={diff.title}
          base={diff.base}
          local={diff.local}
          onClose={() => setDiff(null)}
        />
      ) : null}
    </div>
  );
}

function pageSizeOf(value: number): (typeof PAGE_SIZES)[number] {
  return PAGE_SIZES.includes(value as (typeof PAGE_SIZES)[number]) ? value as (typeof PAGE_SIZES)[number] : 25;
}

function pageWindow(current: number, count: number): Array<number | 'gap'> {
  if (count <= 7) return Array.from({ length: count }, (_, index) => index + 1);
  const wanted = [1, count, current - 1, current, current + 1].filter((page) => page >= 1 && page <= count);
  const pages = [...new Set(wanted)].sort((a, b) => a - b);
  const window: Array<number | 'gap'> = [];
  for (const page of pages) {
    const previous = window[window.length - 1];
    if (typeof previous === 'number' && page - previous > 1) window.push('gap');
    window.push(page);
  }
  return window;
}

async function removeBlog(
  blogId: string,
  title: string,
  articleCount: number,
  navigate: (path: string) => void,
  setBusy: (busy: boolean) => void,
) {
  if (blogId === MEANINGFULNESS_BLOG_ID) {
    flashStatus('Meaningfulness stays in the library. Disable it from its configuration page.', 'warning');
    return;
  }
  if (articleCount > 0) {
    flashStatus(`This blog still has ${articleCount} article${articleCount === 1 ? '' : 's'}. Remove those articles before deleting the blog.`, 'warning');
    return;
  }
  if (!window.confirm(`Delete ${title}? Its connection is removed from this library.`)) return;
  setBusy(true);
  try {
    const result = await window.mmg.journal.deleteBlog(blogId);
    flashStatus(result.message, result.ok ? 'success' : 'error');
    if (result.ok) navigate(`/blogs/${MEANINGFULNESS_BLOG_ID}`);
  } finally {
    setBusy(false);
  }
}

function CoverIcon({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <span className="journal-cover is-empty" aria-hidden />;
  return (
    <span className="journal-cover-wrap">
      <img className="journal-cover" src={src} alt="" width={32} height={32} onError={() => setFailed(true)} />
      <img className="journal-cover-pop" src={src} alt="" aria-hidden onError={() => setFailed(true)} />
    </span>
  );
}

async function createArticle(blogId: string, navigate: (path: string) => void, setBusy: (busy: boolean) => void) {
  setBusy(true);
  try {
    const result = await window.mmg.journal.create({ title: 'Untitled article', blogId });
    if (!result.ok) {
      flashStatus(result.message, 'error');
      return;
    }
    navigate(`/blogs/${blogId}/${result.detail.localId}`);
  } finally {
    setBusy(false);
  }
}
async function syncLibrary(
  blogId: string,
  setResult: (result: JournalListResultDto) => void,
  setBusy: (busy: boolean) => void,
) {
  setBusy(true);
  try {
    const next = await window.mmg.journal.syncRemote(blogId);
    setResult(next);
    const tone = !next.ok ? 'error' : next.message?.includes('could not') ? 'warning' : 'success';
    flashStatus(next.message ?? 'Remote articles could not be saved into the library.', tone);
  } catch (error) {
    flashStatus(error instanceof Error ? error.message : 'Remote articles could not be saved into the library.', 'error');
  } finally {
    setBusy(false);
  }
}

async function openDiff(
  blogId: string,
  localId: string,
  setDiff: (diff: { title: string; base: JournalDetailDto['remoteArticle']; local: JournalDetailDto['record']['article'] } | null) => void,
) {
  try {
    const opened = await window.mmg.journal.open(localId, blogId);
    if (!opened) {
      flashStatus('That article is not in this blog.', 'error');
      return;
    }
    setDiff({ title: opened.record.title, base: opened.remoteArticle, local: opened.record.article });
  } catch (error) {
    flashStatus(error instanceof Error ? error.message : 'The article diff could not be opened.', 'error');
  }
}

async function openRow(blogId: string, row: JournalArticleRowDto, navigate: (path: string) => void) {
  try {
    if (row.localId) {
      navigate(`/blogs/${blogId}/${row.localId}`);
      return;
    }
    const result = await window.mmg.journal.openRemote(row.postId, blogId);
    if (!result.ok) {
      flashStatus(result.message, 'error');
      return;
    }
    navigate(`/blogs/${blogId}/${result.detail.localId}`);
  } catch (error) {
    flashStatus(error instanceof Error ? error.message : 'The article could not be opened.', 'error');
  }
}

function compareRows(a: JournalArticleRowDto, b: JournalArticleRowDto, key: SortKey): number {
  const left = valueOf(a, key);
  const right = valueOf(b, key);
  return left.localeCompare(right);
}

function valueOf(row: JournalArticleRowDto, key: SortKey): string {
  if (key === 'title') return row.title;
  if (key === 'slug') return row.slug;
  if (key === 'publishedAt') return row.publishedAt;
  if (key === 'updatedAt') return row.updatedAt ?? '';
  if (key === 'category') return row.categories.join(', ');
  if (key === 'editorial') return row.editorialStatus ?? '';
  if (key === 'visibility') return row.publicationState;
  return row.syncState;
}

function labelOf(value: string | null): string {
  return (value ?? '').replaceAll('_', ' ');
}
