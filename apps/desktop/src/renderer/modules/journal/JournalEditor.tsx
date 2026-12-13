import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  CloudUpload,
  Ellipsis,
  GitCompareArrows,
  Images,
  Pencil,
  Repeat2,
  Save,
  Sparkles,
  X,
} from 'lucide-react';
import { MEANINGFULNESS_BLOG_ID } from '@mmg/domain/journal/blogIds';
import type {
  EntitySummary,
  JournalDetailDto,
  JournalHistoryItemDto,
  JournalMediaItemDto,
  JournalViewState,
} from '../../../shared/contracts';
import { DEFAULT_JOURNAL_TIME_OFFSET, normalizeJournalTimeOffset, normalizeJournalTopics, splitJournalTimestamp, joinJournalTimestamp, formatJournalTimestamp } from '../../../shared/contracts';
import type { IntegrationChannel } from '../../../shared/contracts';
import { loadIntegrationChannels } from '../settings/loadIntegrationChannels';
import type { JournalRemix } from '@mmg/domain/journal/record';
import { draftPromotionFromPublishedArticle } from '@mmg/domain/journal/promotionSeed';
import { BUILTIN_PUBLISHING_PROVIDERS } from '@mmg/domain/marketing/publishingProvider';
import { MARKETING_CHANNELS, labelForMarketingChannel } from '@mmg/schemas';
import { ModalBackdrop } from '../../components/ModalBackdrop';
import { DEFAULT_JOURNAL_VIEW, usePersistedView } from '../../hooks/usePersistedView';
import { flashStatus } from '../../state/statusBar';
import { ArticleDiffDialog, articlesDiffer } from './ArticleDiffDialog';
import { MediaLibrary } from './MediaLibrary';
import { MediaPickerDialog } from './MediaPickerDialog';
import { resolvePreviewImageUrl } from './previewCover';
import { JournalMarkdownPane } from './JournalMarkdownPane';
import type { MarkdownEditorHandle } from './MarkdownSourceEditor';
import { RemixPanel } from './RemixPanel';
import { beginSplitDrag, clampSplit, Splitter } from './journalSplit';

type Article = JournalDetailDto['record']['article'];
type Editorial = JournalDetailDto['record']['editorialStatus'];

const KNOWN = new Set([
  'postId', 'slug', 'title', 'publishedAt', 'description', 'markdown', 'migrated', 'categories', 'tags',
  'featuredImage', 'coverAlt', 'imageSources', 'updatedAt', 'author', 'contentStatus', 'wordCount', 'newsletterEdition',
]);

export function JournalEditor({ blogId, articleId }: { blogId: string; articleId: string }) {
  const id = articleId;
  const navigate = useNavigate();
  const [view, setView, , viewReady] = usePersistedView('journalView', DEFAULT_JOURNAL_VIEW);
  const editForcedFor = useRef('');
  useLayoutEffect(() => {
    if (!viewReady) return;
    const key = `${blogId}/${id}`;
    if (editForcedFor.current === key) return;
    editForcedFor.current = key;
    setView({ panel: 'edit' });
  }, [viewReady, blogId, id]);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const fieldsPercentRef = useRef(DEFAULT_JOURNAL_VIEW.fieldsPercent);
  const [dragFields, setDragFields] = useState<number | null>(null);
  const fieldsPercent = clampSplit(dragFields ?? view.fieldsPercent, 16, 46, DEFAULT_JOURNAL_VIEW.fieldsPercent);
  fieldsPercentRef.current = fieldsPercent;
  const [detail, setDetail] = useState<JournalDetailDto | null>(null);
  const [article, setArticle] = useState<Article | null>(null);
  const [editorial, setEditorial] = useState<Editorial>('draft');
  const [notes, setNotes] = useState('');
  const [links, setLinks] = useState({ ipId: '', assetIds: '', publicationIds: '', campaignIds: '' });
  const [baseline, setBaseline] = useState('');
  const [siteOrigin, setSiteOrigin] = useState('');
  const [publicPathPattern, setPublicPathPattern] = useState('/blog/f/{slug}');
  const [mediaBaseUrl, setMediaBaseUrl] = useState('');
  const [writesEnabled, setWritesEnabled] = useState(false);
  const [topics, setTopics] = useState<string[]>([]);
  const [timeOffset, setTimeOffset] = useState(DEFAULT_JOURNAL_TIME_OFFSET);
  const [uploads, setUploads] = useState<{ publicUrl: string; fileName: string }[]>([]);
  const [libraryRecords, setLibraryRecords] = useState<LibraryRecords>({ ips: [], assets: [], campaigns: [] });
  const [remixTargets, setRemixTargets] = useState<IntegrationChannel[]>([]);
  const [remixes, setRemixes] = useState<JournalRemix[]>([]);
  const [history, setHistory] = useState<JournalHistoryItemDto[]>([]);
  const [media, setMedia] = useState<JournalMediaItemDto[]>([]);
  const [mediaMessage, setMediaMessage] = useState('');
  const mediaSeeded = useRef(false);
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState('');
  const [compareOpen, setCompareOpen] = useState(false);
  const [coverPicker, setCoverPicker] = useState(false);
  const editorRef = useRef<MarkdownEditorHandle>(null);

  const current = useMemo(
    () => (article ? snapshot(article, editorial, notes, links, remixes) : ''),
    [article, editorial, links, notes, remixes],
  );
  const dirty = Boolean(detail && current && current !== baseline);
  const dark = document.documentElement.getAttribute('data-theme') !== 'light';
  const locked = Boolean(detail?.record.identity.slugLocked);

  useEffect(() => {
    void window.mmg.journal.status(blogId).then(async (status) => {
      if (status.siteOrigin) setSiteOrigin(status.siteOrigin);
      if (status.publicPathPattern) setPublicPathPattern(status.publicPathPattern);
      setMediaBaseUrl(status.publicBaseUrl || status.siteOrigin || '');
      setWritesEnabled(status.writesEnabled);
      const settings = await window.mmg.settings.get();
      const topics = status.topics.length
        ? status.topics
        : blogId === MEANINGFULNESS_BLOG_ID
          ? settings.journalTopics
          : [];
      setTopics(normalizeJournalTopics(topics));
      setTimeOffset(normalizeJournalTimeOffset(status.timeOffset || settings.journalTimeOffset));
      const channels = await loadIntegrationChannels();
      if (blogId === MEANINGFULNESS_BLOG_ID) setRemixTargets(channels);
      else if (status.remixTargets.length) {
        const allowed = new Set(status.remixTargets.map((target) => target.id));
        setRemixTargets(channels.filter((channel) => allowed.has(channel.id)));
      } else setRemixTargets([]);
    });
    void Promise.all([
      window.mmg.entities.query({ entityType: 'ip' }),
      window.mmg.entities.query({ entityType: 'asset' }),
      window.mmg.entities.query({ entityType: 'campaign' }),
    ]).then(([ips, assets, campaigns]) => {
      setLibraryRecords({ ips, assets, campaigns });
    }).catch(() => undefined);
  }, [blogId]);

  useEffect(() => {
    const onLeave = (event: BeforeUnloadEvent) => {
      if (!dirty) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, [dirty]);

  useEffect(() => {
    if (!detail || !dirty) return undefined;
    const timer = window.setTimeout(() => {
      void window.mmg.drafts.save({
        id: detail.localId,
        entityId: detail.localId,
        entityType: 'journal_article',
        targetPath: `journal/${detail.localId}.json`,
        record: { article, editorial, notes, links, remixes },
        expectedRevision: detail.revision,
      });
    }, 800);
    return () => window.clearTimeout(timer);
  }, [article, detail, dirty, editorial, links, notes, remixes]);

  useEffect(() => {
    if (!id) return;
    setUploads([]);
    let cancelled = false;
    void window.mmg.journal.open(id, blogId).then(async (opened) => {
      if (cancelled) return;
      if (!opened) {
        flashStatus('That article is not in this blog.', 'error');
        navigate(`/blogs/${blogId}`);
        return;
      }
      applyDetail(opened);
      const draft = await window.mmg.drafts.get(opened.localId);
      if (cancelled) return;
      const recovered = draft?.record as { article?: Article; editorial?: Editorial; notes?: string; links?: typeof links; remixes?: JournalRemix[] } | undefined;
      if (draft && draft.expectedRevision === opened.revision && recovered?.article) {
        setArticle(recovered.article);
        setEditorial(recovered.editorial ?? opened.record.editorialStatus);
        setNotes(recovered.notes ?? opened.record.notes ?? '');
        setLinks(recovered.links ?? linksFrom(opened));
        if (recovered.remixes) setRemixes(recovered.remixes);
        flashStatus('Recovered unsaved journal edits from the last session.', 'warning');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [blogId, id, navigate]);

  const applyDetail = (next: JournalDetailDto) => {
    const nextLinks = linksFrom(next);
    setDetail(next);
    setArticle(structuredClone(next.record.article));
    setEditorial(next.record.editorialStatus);
    setNotes(next.record.notes ?? '');
    setLinks(nextLinks);
    setRemixes(next.record.remixes ?? []);
    setBaseline(snapshot(next.record.article, next.record.editorialStatus, next.record.notes ?? '', nextLinks, next.record.remixes ?? []));
  };

  const save = async (nextRemixes: JournalRemix[] = remixes) => {
    if (!detail || !article) return null;
    setBusy(true);
    try {
      const result = await window.mmg.journal.save({
        blogId,
        localId: detail.localId,
        expectedRevision: detail.revision,
        title: article.title,
        editorialStatus: editorial,
        notes,
        article,
        links: linksPayload(links),
        remixes: nextRemixes,
      });
      if (!result.ok) {
        flashStatus(result.message, 'error');
        if (result.detail) applyDetail(result.detail);
        return null;
      }
      applyDetail(result.detail);
      await window.mmg.drafts.discard(result.detail.localId);
      flashStatus(result.message ?? 'Draft saved locally.', 'success');
      return result.detail;
    } finally {
      setBusy(false);
    }
  };

  const mutate = async (
    action: (localId: string, revision: string) => Promise<{ ok: boolean; message?: string; detail?: JournalDetailDto }>,
    label = 'Working on this article…',
  ) => {
    const saved = dirty ? await save() : detail;
    if (!saved) return;
    setBusy(true);
    setBusyLabel(label);
    try {
      const result = await action(saved.localId, saved.revision);
      if (result.detail) applyDetail(result.detail);
      if (result.ok) await loadMedia();
      const verification = result.detail?.record.sync.verification;
      const pendingOnSite = Boolean(
        result.ok
        && (result.detail?.record.sync.state === 'verification_pending' || verification === 'pending'),
      );
      const tone = !result.ok ? 'error' : pendingOnSite ? 'warning' : 'success';
      const fallback = !result.ok
        ? 'The journal operation failed.'
        : pendingOnSite
          ? 'Saved to R2, but the public website still does not show this article.'
          : 'Journal updated.';
      flashStatus(result.message ?? fallback, tone);
      if (view.panel === 'publishing') {
        const nextHistory = await window.mmg.journal.history(
          result.detail?.localId ?? saved.localId,
          blogId,
        );
        if (nextHistory.ok) setHistory(nextHistory.items);
      }
    } finally {
      setBusy(false);
      setBusyLabel('');
    }
  };

  const loadMedia = async (syncIfEmpty = false) => {
    const page = await window.mmg.journal.listMedia({ blogId });
    if (syncIfEmpty && !mediaSeeded.current && page.ok && page.items.length === 0) {
      mediaSeeded.current = true;
      setBusy(true);
      try {
        const synced = await window.mmg.journal.syncMedia(blogId);
        setMedia(synced.items);
        setMediaMessage(synced.message ?? '');
        if (synced.message) flashStatus(synced.message, synced.ok ? 'success' : 'warning');
      } finally {
        setBusy(false);
      }
      return;
    }
    if (page.items.length > 0) mediaSeeded.current = true;
    setMedia(page.items);
    setMediaMessage(page.message ?? '');
    if (!page.ok && page.message) flashStatus(page.message, 'error');
  };

  const syncMediaLibrary = () => {
    setBusy(true);
    void window.mmg.journal.syncMedia(blogId).then((next) => {
      setMedia(next.items);
      setMediaMessage(next.message ?? '');
      if (next.message) flashStatus(next.message, next.ok ? 'success' : 'warning');
    }).finally(() => setBusy(false));
  };

  const openCoverPicker = () => {
    setCoverPicker(true);
    void loadMedia();
  };

  useEffect(() => {
    if (view.panel !== 'edit' && view.panel !== 'remix') return;
    void loadMedia();
  }, [blogId, view.panel]);

  useEffect(() => {
    if (view.panel !== 'media') return undefined;
    void loadMedia(true);
    const onFocus = () => { void loadMedia(); };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [blogId, view.panel]);

  const uploadFile = async (file: File) => {
    const bytesBase64 = await fileToBase64(file);
    const result = await window.mmg.journal.uploadMedia({ blogId, fileName: file.name, bytesBase64 });
    if (!result.ok) {
      flashStatus(result.message, 'error');
      return null;
    }
    setMedia((currentMedia) => [result.item, ...currentMedia.filter((item) => item.localName !== result.item.localName)]);
    if (result.item.publicUrl) {
      setUploads((currentUploads) => [
        { publicUrl: result.item.publicUrl, fileName: file.name || result.item.fileName },
        ...currentUploads.filter((item) => item.publicUrl !== result.item.publicUrl),
      ]);
    }
    flashStatus(result.message ?? 'Image saved in the media folder.', result.item.publicUrl ? 'success' : 'warning');
    return result.item.publicUrl ? result.item : null;
  };

  const chooseIp = (ids: string[]) => {
    const ipId = ids[0] ?? '';
    const allowed = new Set(libraryRecords.assets.filter((asset) => asset.ipId === ipId).map((asset) => asset.id));
    setLinks((current) => ({
      ...current,
      ipId,
      assetIds: splitList(current.assetIds).filter((id) => allowed.has(id)).join(', '),
    }));
  };

  const back = () => {
    if (dirty && !window.confirm('Leave this article and keep the unsaved edits only in crash recovery?')) return;
    navigate(`/blogs/${blogId}`);
  };

  if (!article || !detail) {
    return <div className="journal-page"><p className="page-sub">Loading article…</p></div>;
  }

  const permalink = articlePermalink(siteOrigin, article.slug, publicPathPattern, detail.record.remote?.publicUrl);
  const showDiff = detail.record.sync.state === 'locally_modified' || articlesDiffer(detail.remoteArticle, article);
  const unknown = Object.entries(article).filter(([key]) => !KNOWN.has(key));
  const articleImages = imageChoices(article.markdown, article.imageSources, uploads);
  const coverPreview = coverThumbnail(article.featuredImage, mediaBaseUrl, media);
  const revealAt = Date.parse(article.publishedAt);
  const scheduled = Number.isFinite(revealAt) && revealAt > Date.now();
  const publishedLocked = locked && !scheduled;

  return (
    <div className="journal-page">
      <header className="journal-editor-head">
        <div className="journal-editor-identity">
          <button type="button" className="btn icon" title="Back to articles" aria-label="Back to articles" onClick={back}>
            <ArrowLeft size={16} strokeWidth={1.75} aria-hidden />
          </button>
          <h1 className="page-title" title={article.title || 'Untitled article'}>{article.title || 'Untitled article'}</h1>
          <div className="toolbar icon-action-group" role="tablist" aria-label="Article sections">
            {([
              { id: 'edit', title: 'Edit', icon: Pencil },
              { id: 'remix', title: 'Remix', icon: Repeat2 },
              { id: 'media', title: 'Media', icon: Images },
              { id: 'publishing', title: 'Publishing', icon: CloudUpload },
            ] as const).map((panel) => {
              const Icon = panel.icon;
              return (
                <button
                  key={panel.id}
                  type="button"
                  role="tab"
                  aria-selected={view.panel === panel.id}
                  title={panel.title}
                  aria-label={panel.title}
                  className={`btn icon${view.panel === panel.id ? ' primary' : ''}`}
                  onClick={() => setView({ ...view, panel: panel.id })}
                >
                  <Icon size={15} strokeWidth={1.75} aria-hidden />
                </button>
              );
            })}
          </div>
        </div>
        {permalink ? (
          <button
            type="button"
            className="journal-permalink journal-permalink-head"
            title={permalink}
            onClick={() => void openPermalink(permalink)}
          >
            {permalink}
          </button>
        ) : <span className="journal-permalink-head is-empty" />}
        <div className="journal-editor-actions">
          <span className={`badge journal-sync-status ${syncBadgeClass(dirty, detail.record.sync.state)}`}>
            {syncStatusLabel(dirty, detail.record.sync.state)}
          </span>
          {showDiff ? (
            <button type="button" className="btn icon" title="Diff" aria-label="Diff" onClick={() => setCompareOpen(true)}>
              <GitCompareArrows size={15} strokeWidth={1.75} aria-hidden />
            </button>
          ) : null}
          <button
            type="button"
            className="btn icon primary"
            title="Save draft"
            aria-label="Save draft"
            disabled={busy || !dirty}
            onClick={() => void save()}
          >
            <Save size={15} strokeWidth={1.75} aria-hidden />
          </button>
        </div>
      </header>
      {view.panel === 'edit' ? (
        <div
          ref={workspaceRef}
          className={`journal-workspace${dragFields !== null ? ' is-resizing' : ''}`}
          style={{ gridTemplateColumns: `${fieldsPercent}% 12px minmax(0, 1fr)` }}
        >
          <aside className="panel journal-meta">
            <label className="journal-field-row"><span>Title</span><input value={article.title} onChange={(event) => setArticle({ ...article, title: event.target.value })} /></label>
            <label className="journal-field-row"><span>Post ID</span><input value={article.postId} readOnly /></label>
            <div className="journal-field-row">
              <span className="journal-field-label">Slug</span>
              <div className="journal-slug-row">
                <input
                  aria-label="Slug"
                  value={article.slug}
                  readOnly={locked}
                  onChange={(event) => setArticle({ ...article, slug: event.target.value })}
                />
                {!locked ? (
                  <button
                    type="button"
                    className="btn journal-slug-suggest"
                    title="Suggest slug from title"
                    aria-label="Suggest slug from title"
                    onClick={() => setArticle({ ...article, slug: suggestSlug(article.title) || article.slug })}
                  >
                    <Sparkles size={14} aria-hidden />
                  </button>
                ) : null}
              </div>
            </div>
            {locked ? <p className="page-sub">The slug is locked. Historical permalinks stay unchanged.</p> : null}
            <label className="journal-field-row"><span>Author</span><input value={article.author ?? ''} onChange={(event) => setArticle({ ...article, author: event.target.value })} /></label>
            <label>Description<textarea value={article.description} rows={3} onChange={(event) => setArticle({ ...article, description: event.target.value })} /></label>
            <fieldset className="journal-topics">
              <legend>Topics</legend>
              {topics.map((topic) => (
                <label key={topic} className="journal-topic-choice">
                  <input
                    type="checkbox"
                    checked={article.categories.includes(topic)}
                    onChange={(event) => setArticle({
                      ...article,
                      categories: event.target.checked
                        ? [...article.categories, topic]
                        : article.categories.filter((item) => item !== topic),
                    })}
                  />
                  {topic}
                </label>
              ))}
              {article.categories.filter((topic) => !topics.includes(topic)).map((topic) => (
                <label key={topic} className="journal-topic-choice">
                  <input
                    type="checkbox"
                    checked
                    onChange={() => setArticle({ ...article, categories: article.categories.filter((item) => item !== topic) })}
                  />
                  {topic}
                  <span className="page-sub">preserved</span>
                </label>
              ))}
            </fieldset>
            <label className="journal-field-row"><span>Tags</span><input value={article.tags.join(', ')} onChange={(event) => setArticle({ ...article, tags: splitList(event.target.value) })} /></label>
            <div className="journal-cover-field">
              {coverPreview ? <img className="journal-cover-preview" src={coverPreview} alt={article.coverAlt || 'Featured image'} /> : null}
              <div className="journal-field-row">
                <span className="journal-field-label">Featured image</span>
                <div className="journal-inline-control">
                  <input
                    aria-label="Featured image"
                    list="journal-article-images"
                    value={article.featuredImage}
                    onChange={(event) => setArticle({ ...article, featuredImage: event.target.value })}
                  />
                  <datalist id="journal-article-images">
                    {articleImages.map((item) => <option key={item.url} value={item.url} label={item.label}>{item.label}</option>)}
                  </datalist>
                  <button
                    type="button"
                    className="btn journal-field-icon-btn"
                    title="Select from Media Library"
                    aria-label="Select from Media Library"
                    onClick={openCoverPicker}
                  >
                    <Ellipsis size={14} aria-hidden />
                  </button>
                </div>
              </div>
            </div>
            <label>Cover alt<input value={article.coverAlt} onChange={(event) => setArticle({ ...article, coverAlt: event.target.value })} /></label>
            <JournalWhen
              label="Publication date"
              value={article.publishedAt}
              readOnly={publishedLocked}
              offset={timeOffset}
              onChange={(publishedAt) => setArticle({ ...article, publishedAt })}
            />
            <p className="journal-reveal-note">
              {publishedLocked
                ? 'This time has passed. The date stays fixed.'
                : locked
                  ? 'Still hidden. You can change this until the reveal time. Update the published article so the website uses the new time.'
                  : 'Set a future date and time to publish ahead. The website stays hidden until then, then reveals the article.'}
            </p>
            {article.updatedAt ? <JournalWhen label="Updated" value={article.updatedAt} readOnly offset={timeOffset} /> : null}
            <label className="journal-field-row">
              <span>Editorial status</span>
              <select value={editorial} onChange={(event) => setEditorial(event.target.value as Editorial)}>
                <option value="draft">Draft</option>
                <option value="in_review">In review</option>
                <option value="ready">Ready</option>
              </select>
            </label>
            {article.newsletterEdition ? <label className="journal-field-row"><span>Newsletter edition</span><input value={article.newsletterEdition} readOnly /></label> : null}
            <label>Private notes<textarea value={notes} rows={3} onChange={(event) => setNotes(event.target.value)} /></label>
            <h3>Library links</h3>
            <LibraryPick
              label="IP"
              emptyLabel="No IP"
              compact
              options={recordOptions(libraryRecords.ips)}
              selected={links.ipId ? [links.ipId] : []}
              onChange={chooseIp}
            />
            <LibraryPick
              label="Assets"
              emptyLabel="Add an asset"
              emptyHint={links.ipId ? 'No assets for this IP' : 'Choose an IP first'}
              multiple
              compact
              disabled={!links.ipId}
              options={recordOptions(libraryRecords.assets.filter((asset) => asset.ipId === links.ipId))}
              selected={splitList(links.assetIds)}
              onChange={(ids) => setLinks((current) => ({ ...current, assetIds: ids.join(', ') }))}
            />
            <LibraryPick
              label="Campaigns"
              emptyLabel="Add a campaign"
              multiple
              compact
              options={recordOptions(libraryRecords.campaigns)}
              selected={splitList(links.campaignIds)}
              onChange={(ids) => setLinks((current) => ({ ...current, campaignIds: ids.join(', ') }))}
            />
            {unknown.length > 0 ? (
              <div>
                <h3>Preserved public fields</h3>
                <pre className="journal-preserved">{JSON.stringify(Object.fromEntries(unknown), null, 2)}</pre>
              </div>
            ) : null}
          </aside>
          <Splitter
            label="Resize fields"
            value={fieldsPercent}
            min={16}
            max={46}
            onPointerDown={(event) => beginSplitDrag(event, workspaceRef.current, (percent) => {
              const next = clampSplit(percent, 16, 46, DEFAULT_JOURNAL_VIEW.fieldsPercent);
              fieldsPercentRef.current = next;
              setDragFields(next);
            }, () => {
              setView({ fieldsPercent: fieldsPercentRef.current });
              setDragFields(null);
            })}
            onStep={(delta) => {
              const next = clampSplit(fieldsPercentRef.current + delta, 16, 46, DEFAULT_JOURNAL_VIEW.fieldsPercent);
              fieldsPercentRef.current = next;
              setView({ fieldsPercent: next });
            }}
          />
          <JournalMarkdownPane
            editorRef={editorRef}
            markdown={article.markdown}
            dark={dark}
            editorMode={view.editorMode}
            sourcePercent={view.sourcePercent}
            onChange={(markdown) => setArticle((currentArticle) => currentArticle ? { ...currentArticle, markdown } : currentArticle)}
            onSave={() => void save()}
            onEditorMode={(editorMode) => setView({ ...view, editorMode })}
            onSourcePercent={(sourcePercent) => setView({ sourcePercent })}
            onUploadImage={async (file) => {
              const item = await uploadFile(file);
              return item ? { publicUrl: item.publicUrl, fileName: file.name || item.fileName } : null;
            }}
            featuredImage={article.featuredImage}
            featuredAlt={article.coverAlt}
            imageBaseUrl={mediaBaseUrl}
            mediaItems={media}
            mediaBusy={busy}
            mediaMessage={mediaMessage}
            onLoadMedia={() => { void loadMedia(); }}
            onSyncMedia={syncMediaLibrary}
          />
        </div>
      ) : null}
      {view.panel === 'media' ? (
        <MediaLibrary
          view={view}
          setView={setView}
          items={media}
          busy={busy}
          message={mediaMessage}
          onRefresh={syncMediaLibrary}
          onUpload={(file) => void uploadFile(file)}
          onImportSource={async (source) => {
            setBusy(true);
            try {
              const result = await window.mmg.journal.importMedia({ blogId, source });
              if (!result.ok) {
                flashStatus(result.message, 'error');
                return false;
              }
              setMedia((currentMedia) => [result.item, ...currentMedia.filter((item) => item.localName !== result.item.localName)]);
              if (result.item.publicUrl) {
                setUploads((currentUploads) => [
                  { publicUrl: result.item.publicUrl, fileName: result.item.fileName },
                  ...currentUploads.filter((item) => item.publicUrl !== result.item.publicUrl),
                ]);
              }
              flashStatus(result.message ?? 'Image saved in the media folder.', result.item.publicUrl ? 'success' : 'warning');
              return true;
            } finally {
              setBusy(false);
            }
          }}
          onPush={(item) => {
            setBusy(true);
            void window.mmg.journal.pushMedia({ blogId, localName: item.localName }).then((next) => {
              setMedia(next.items);
              setMediaMessage(next.message ?? '');
              if (next.message) flashStatus(next.message, next.ok ? 'success' : 'warning');
            }).finally(() => setBusy(false));
          }}
          onPushAll={() => {
            setBusy(true);
            void window.mmg.journal.pushMedia({ blogId }).then((next) => {
              setMedia(next.items);
              setMediaMessage(next.message ?? '');
              if (next.message) flashStatus(next.message, next.ok ? 'success' : 'warning');
            }).finally(() => setBusy(false));
          }}
          onInsert={(item) => {
            editorRef.current?.insert(`\n![image](${item.publicUrl})\n`);
            setArticle((currentArticle) => currentArticle ? { ...currentArticle, markdown: `${currentArticle.markdown}\n![image](${item.publicUrl})\n` } : currentArticle);
            setView({ ...view, panel: 'edit' });
          }}
          onCover={(item) => setArticle({ ...article, featuredImage: item.publicUrl })}
          onDelete={async (item) => {
            const result = await window.mmg.journal.deleteMedia(item.key, blogId, item.localName);
            flashStatus(result.message, result.ok ? 'success' : 'warning');
            if (result.ok) await loadMedia();
          }}
          onDownload={async (item) => {
            const result = await window.mmg.journal.downloadMedia(item.key, blogId, item.localName);
            if (!result.ok) {
              flashStatus(result.message, 'error');
              return;
            }
            const anchor = document.createElement('a');
            anchor.href = `data:${result.contentType};base64,${result.bytesBase64}`;
            anchor.download = result.fileName;
            anchor.click();
          }}
          onOpenFolder={() => void window.mmg.journal.openMediaFolder(blogId).then((result) => {
            if (!result.ok && result.message) flashStatus(result.message, 'error');
          })}
        />
      ) : null}
      {view.panel === 'publishing' ? (
        <section className="panel journal-publishing">
          <p className="page-sub">Save draft stays on this computer. Publish writes the article into R2, then looks at the public page once.</p>
          {scheduled ? (
            <p className="page-sub">
              {locked
                ? `The website stays hidden until ${formatJournalTimestamp(article.publishedAt, timeOffset)}. Update the published article after changing this time.`
                : `Publishing ahead keeps the article off the website until ${formatJournalTimestamp(article.publishedAt, timeOffset)}.`}
            </p>
          ) : null}
          <PublishSiteStatus detail={detail} scheduled={scheduled} revealLabel={formatJournalTimestamp(article.publishedAt, timeOffset)} />
          <div className="toolbar">
            <ActionTip tip={locked
              ? 'Upload these edits as a new revision. The live page changes only after the website accepts that revision.'
              : scheduled
                ? 'Upload this article now and keep it hidden until its publish time.'
                : 'Upload this article, then check whether the public page is serving it.'}
            >
              <button
                type="button"
                className="btn primary"
                disabled={busy || !writesEnabled}
                onClick={() => void mutate(
                  (localId, revision) => window.mmg.journal.publish(localId, revision, blogId),
                  'Publishing…\nWriting this article to R2.',
                )}
              >
                {locked ? 'Update published article' : scheduled ? 'Publish ahead' : 'Publish'}
              </button>
            </ActionTip>
            <ActionTip tip="Hide this article on the website. It stays in the publication history, and its address stays reserved. This does not delete it.">
              <button
                type="button"
                className="btn"
                disabled={busy || !writesEnabled || !locked}
                onClick={() => void mutate(
                  (localId, revision) => window.mmg.journal.unpublish(localId, revision, blogId),
                  'Unpublishing…\nUpdating the publication index.',
                )}
              >
                Unpublish
              </button>
            </ActionTip>
            <ActionTip tip="Make a hidden article public again, using the copy open in the editor.">
              <button
                type="button"
                className="btn"
                disabled={busy || !writesEnabled || !locked}
                onClick={() => void mutate(
                  (localId, revision) => window.mmg.journal.republish(localId, revision, blogId),
                  'Republishing…\nWriting this article to R2.',
                )}
              >
                Republish
              </button>
            </ActionTip>
            <ActionTip tip="Look at the live page again. This does not upload or change the article.">
              <button
                type="button"
                className="btn"
                disabled={busy || !locked}
                onClick={() => void mutate(
                  (localId) => window.mmg.journal.verify(localId, blogId),
                  'Checking the public website…',
                )}
              >
                Verify website
              </button>
            </ActionTip>
            <ActionTip tip="Copy this article’s public address.">
              <button type="button" className="btn" onClick={() => void navigator.clipboard.writeText(permalink).then(() => flashStatus('Public URL copied.', 'success'))}>Copy public URL</button>
            </ActionTip>
            <ActionTip tip="Open this article’s public address in the browser.">
              <button type="button" className="btn" onClick={() => void openPermalink(permalink)}>Open public URL</button>
            </ActionTip>
            <ActionTip tip="Remove this article from the website and from this library. Its address can be used again.">
              <button
                type="button"
                className="btn danger"
                disabled={busy}
                onClick={() => {
                  if (!detail || !article) return;
                  const title = article.title || 'this article';
                  if (!window.confirm(`Delete “${title}”? It is removed from the website and from this library.`)) return;
                  setBusy(true);
                  setBusyLabel('Deleting this article…\nRemoving it from the website, then deleting the local copy.');
                  void window.mmg.journal.deleteArticle(detail.localId, detail.revision, blogId).then((result) => {
                    if (!result.ok) {
                      flashStatus(result.message, 'error');
                      return;
                    }
                    void window.mmg.drafts.discard(detail.localId);
                    navigate(`/blogs/${blogId}`);
                  }).finally(() => {
                    setBusy(false);
                    setBusyLabel('');
                  });
                }}
              >
                Delete article
              </button>
            </ActionTip>
          </div>
          <JournalPromotionSeed detail={detail} permalink={permalink} title={article.title} />
          {!writesEnabled ? <p className="page-sub">Publication writes are disabled. Test the R2 connection in Settings, then enable writes.</p> : null}
          {detail.remoteChanged ? (
            <div className="toolbar">
              <p className="page-sub">The remote article changed after this working copy was based.</p>
              <button type="button" className="btn" onClick={() => setCompareOpen(true)}>Diff</button>
              <button type="button" className="btn" disabled={busy} onClick={() => void mutate((localId, revision) => window.mmg.journal.rebase(localId, revision, blogId), 'Rebasing on the current manifest…')}>Rebase on current manifest</button>
              <button type="button" className="btn" disabled={busy} onClick={() => {
                if (window.confirm('Discard local article changes and reload the remote revision?')) {
                  void mutate((localId, revision) => window.mmg.journal.discardLocal(localId, revision, blogId), 'Discarding local changes…');
                }
              }}>Discard local changes</button>
            </div>
          ) : null}
          <h3>Latest receipt</h3>
          <Receipt detail={detail} />
          <div className="toolbar">
            <button type="button" className="btn" onClick={() => void window.mmg.journal.history(detail.localId, blogId).then((next) => {
              if (!next.ok) flashStatus(next.message ?? 'History is unavailable.', 'error');
              setHistory(next.items);
            })}>Load revision history</button>
          </div>
          <ul className="journal-history">
            {history.map((item) => (
              <li key={`${item.generation}-${item.sha256}`}>
                <span>Generation {item.generation} · {item.visibility} · {formatJournalTimestamp(item.publishedAt, timeOffset)}</span>
                <code>{item.sha256.slice(0, 12)}</code>
                <button type="button" className="btn" disabled={busy || !writesEnabled} onClick={() => void mutate((localId, revision) => window.mmg.journal.restore({
                  blogId,
                  localId, expectedRevision: revision, revisionKey: item.key, sha256: item.sha256,
                }), 'Restoring this revision…')}>Restore this revision</button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {view.panel === 'remix' && article ? (
        <RemixPanel
          parent={{ title: article.title, description: article.description, markdown: article.markdown, permalink, tags: article.tags }}
          remixes={remixes}
          targets={remixTargets}
          dark={dark}
          editorMode={view.editorMode}
          sourcePercent={view.sourcePercent}
          fieldsPercent={fieldsPercent}
          onEditorMode={(editorMode) => setView({ ...view, editorMode })}
          onSourcePercent={(sourcePercent) => setView({ sourcePercent })}
          onFieldsPercent={(next) => setView({ fieldsPercent: next })}
          onChange={setRemixes}
          onSave={(next) => void save(next)}
          onOpenPermalink={() => void openPermalink(permalink)}
          onOpenExternal={(url) => void openPermalink(url)}
          onUploadImage={async (file) => {
            const item = await uploadFile(file);
            return item ? { publicUrl: item.publicUrl, fileName: file.name || item.fileName } : null;
          }}
          mediaItems={media}
          mediaBusy={busy}
          mediaMessage={mediaMessage}
          onLoadMedia={() => { void loadMedia(); }}
          onSyncMedia={syncMediaLibrary}
        />
      ) : null}
      {coverPicker ? (
        <MediaPickerDialog
          items={media}
          busy={busy}
          message={mediaMessage}
          onClose={() => setCoverPicker(false)}
          onRefresh={syncMediaLibrary}
          onSelect={(item) => {
            setArticle({ ...article, featuredImage: item.publicUrl });
            setCoverPicker(false);
          }}
        />
      ) : null}
      {compareOpen ? (
        <ArticleDiffDialog
          title={article.title}
          base={detail.remoteArticle}
          local={article}
          onClose={() => setCompareOpen(false)}
        />
      ) : null}
      {busy && busyLabel ? (
        <ModalBackdrop onClose={() => undefined} allowBackdropDismiss={false}>
          <div className="modal-dialog journal-busy-dialog" role="alertdialog" aria-modal="true" aria-busy="true" onClick={(event) => event.stopPropagation()}>
            <h3>Please wait</h3>
            <p className="journal-busy-copy">{busyLabel}</p>
            <p className="page-sub">Do not close this window until the receipt updates.</p>
          </div>
        </ModalBackdrop>
      ) : null}
    </div>
  );
}

function JournalPromotionSeed({
  detail,
  permalink,
  title,
}: {
  detail: JournalDetailDto;
  permalink: string;
  title: string;
}) {
  const [channel, setChannel] = useState<string>(MARKETING_CHANNELS[0] ?? 'website');
  const [destinationKey, setDestinationKey] = useState('');
  const [providerId, setProviderId] = useState('manual');
  const [busy, setBusy] = useState(false);
  const createDraft = async () => {
    const assetId = detail.record.links?.assetIds?.[0];
    const campaignId = detail.record.links?.campaignIds?.[0];
    const publicUrl = detail.record.remote?.visibility === 'published'
      ? (detail.record.remote.publicUrl || permalink)
      : '';
    const draft = draftPromotionFromPublishedArticle({
      publicUrl,
      title,
      assetId,
      campaignId,
      channel,
      destinationKey,
      providerId,
    });
    if (!draft.ok) {
      flashStatus(draft.message, 'warning');
      return;
    }
    setBusy(true);
    try {
      const result = await window.mmg.entities.create({ entityType: 'promotion', record: draft.record });
      if (!result.ok) {
        flashStatus(result.message ?? 'Draft promotion was not created.', 'error');
        return;
      }
      flashStatus('Draft promotion created. It is not published.', 'success');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="toolbar">
      <span className="page-sub">Seed a draft promotion from this published article. Saving the draft does not publish it.</span>
      <select aria-label="Promotion channel" value={channel} onChange={(event) => setChannel(event.target.value)}>
        {MARKETING_CHANNELS.map((item) => <option key={item} value={item}>{labelForMarketingChannel(item)}</option>)}
      </select>
      <select aria-label="Promotion provider" value={providerId} onChange={(event) => setProviderId(event.target.value)}>
        {BUILTIN_PUBLISHING_PROVIDERS.map((provider) => <option key={provider.id} value={provider.id}>{provider.label}</option>)}
      </select>
      <input aria-label="Promotion destination key" placeholder="destination-key" value={destinationKey} onChange={(event) => setDestinationKey(event.target.value)} />
      <button type="button" className="btn" disabled={busy} onClick={() => void createDraft()}>Create draft promotion</button>
    </div>
  );
}

function ActionTip({ tip, children }: { tip: string; children: ReactNode }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [box, setBox] = useState<{ left: number; top: number; above: boolean } | null>(null);
  const show = () => {
    const rect = anchor.current?.getBoundingClientRect();
    if (!rect) return;
    const above = rect.bottom + 96 > window.innerHeight;
    setBox({
      left: Math.max(8, Math.min(rect.left, window.innerWidth - 296)),
      top: above ? rect.top - 6 : rect.bottom + 6,
      above,
    });
  };
  return (
    <span
      className="action-tip"
      ref={anchor}
      onMouseEnter={show}
      onMouseLeave={() => setBox(null)}
      onFocusCapture={show}
      onBlurCapture={() => setBox(null)}
    >
      {children}
      {box ? (
        <span
          className={`action-tip-bubble${box.above ? ' is-above' : ''}`}
          style={{ left: box.left, top: box.top }}
          role="tooltip"
        >
          {tip}
        </span>
      ) : null}
    </span>
  );
}

function PublishSiteStatus({
  detail,
  scheduled,
  revealLabel,
}: {
  detail: JournalDetailDto;
  scheduled: boolean;
  revealLabel: string;
}) {
  const receipt = detail.record.receipts?.[detail.record.receipts.length - 1];
  const verification = receipt?.verification ?? detail.record.sync.verification ?? '';
  const pending = detail.record.sync.state === 'verification_pending' || verification === 'pending';
  const verified = verification === 'revision_verified' || verification === 'site_visible';
  const hidden = verification === 'hidden' || detail.record.sync.state === 'unpublished';
  if (!detail.record.identity.slugLocked && !receipt) return null;
  if (scheduled && !hidden) {
    return (
      <div className="journal-publish-status is-info" role="status">
        <strong>Scheduled — not public yet</strong>
        <p>R2 can hold this revision, but the website should stay hidden until {revealLabel}.</p>
      </div>
    );
  }
  if (verified) {
    return (
      <div className="journal-publish-status is-success" role="status">
        <strong>Live on the website</strong>
        <p>{receipt?.message || 'The public page is serving this revision.'}</p>
      </div>
    );
  }
  if (hidden) {
    return (
      <div className="journal-publish-status is-info" role="status">
        <strong>Unpublished / hidden</strong>
        <p>{receipt?.message || 'The public website is not listing this article.'}</p>
      </div>
    );
  }
  if (pending || receipt) {
    return (
      <div className="journal-publish-status is-warning" role="status">
        <strong>On R2 — not on the website yet</strong>
        <p>
          Control Centre wrote this revision into the publication store
          {receipt?.manifestGeneration != null ? ` (manifest generation ${receipt.manifestGeneration})` : ''}.
          The public page still does not serve it, so verification stays pending. Refreshing the browser will keep showing “not found” until The Stratum Echo site reads this revision from R2.
        </p>
        {receipt?.message ? <p>{receipt.message}</p> : null}
        <p className="page-sub">
          Verify website only looks at the live page again. It does not upload. The page appears when the website accepts the index already stored in R2.
        </p>
      </div>
    );
  }
  return null;
}

function Receipt({ detail }: { detail: JournalDetailDto }) {
  const receipt = detail.record.receipts?.[detail.record.receipts.length - 1];
  if (!receipt) return <p className="page-sub">No publication receipt yet.</p>;
  return (
    <dl className="journal-receipt">
      <div><dt>Local id</dt><dd>{detail.localId}</dd></div>
      <div><dt>Post id</dt><dd>{receipt.postId}</dd></div>
      <div><dt>Slug</dt><dd>{receipt.slug}</dd></div>
      <div><dt>Public URL</dt><dd>{receipt.publicUrl ?? ''}</dd></div>
      <div><dt>Revision</dt><dd>{receipt.revisionKey ?? ''}</dd></div>
      <div><dt>Content SHA-256</dt><dd>{receipt.sha256 ?? ''}</dd></div>
      <div><dt>Manifest generation</dt><dd>{receipt.manifestGeneration ?? ''}</dd></div>
      <div><dt>Manifest ETag</dt><dd>{receipt.manifestEtag ?? ''}</dd></div>
      <div><dt>When</dt><dd>{receipt.at}</dd></div>
      <div><dt>Verification</dt><dd>{verificationLabel(receipt.verification ?? detail.record.sync.verification)}</dd></div>
      {receipt.message ? <div className="span-2"><dt>Result</dt><dd>{receipt.message}</dd></div> : null}
    </dl>
  );
}

function verificationLabel(value: string | undefined): string {
  switch (value) {
    case 'revision_verified':
      return 'Verified — website matches this revision';
    case 'site_visible':
      return 'Visible — Markdown not matched yet';
    case 'pending':
      return 'Pending — website does not show it yet';
    case 'hidden':
      return 'Hidden on the website';
    case 'not_checked':
      return 'Not checked';
    default:
      return value || '—';
  }
}

type LibraryRecords = {
  ips: EntitySummary[];
  assets: EntitySummary[];
  campaigns: EntitySummary[];
};

function recordOptions(rows: EntitySummary[]): { id: string; title: string }[] {
  return rows
    .filter((row) => row.status !== 'archived')
    .map((row) => ({ id: row.id, title: row.title?.trim() || row.id }))
    .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
}

function LibraryPick({
  label,
  emptyLabel,
  emptyHint,
  options,
  selected,
  multiple = false,
  compact = false,
  disabled = false,
  onChange,
}: {
  label: string;
  emptyLabel: string;
  emptyHint?: string;
  options: { id: string; title: string }[];
  selected: string[];
  multiple?: boolean;
  compact?: boolean;
  disabled?: boolean;
  onChange: (ids: string[]) => void;
}) {
  const known = new Map(options.map((option) => [option.id, option.title]));
  const remaining = options.filter((option) => !selected.includes(option.id));
  const preserved = selected.filter((id) => !known.has(id));
  const titleOf = (id: string) => known.get(id) ?? id;
  const placeholder = options.length === 0
    ? (emptyHint ?? `No ${label.toLowerCase()} in this library`)
    : remaining.length === 0 && multiple
      ? 'All added'
      : emptyLabel;
  const control = multiple ? (
    <select
      aria-label={label}
      value=""
      disabled={disabled}
      onChange={(event) => {
        const id = event.target.value;
        if (id) onChange([...selected, id]);
      }}
    >
      <option value="">{placeholder}</option>
      {remaining.map((option) => <option key={option.id} value={option.id}>{option.title}</option>)}
    </select>
  ) : (
    <select
      aria-label={label}
      value={selected[0] ?? ''}
      onChange={(event) => onChange(event.target.value ? [event.target.value] : [])}
    >
      <option value="">{emptyLabel}</option>
      {options.map((option) => <option key={option.id} value={option.id}>{option.title}</option>)}
      {preserved.map((id) => <option key={id} value={id}>{id}</option>)}
    </select>
  );
  const picks = multiple && selected.length > 0 ? (
    <ul className="journal-link-picks">
      {selected.map((id) => (
        <li key={id}>
          <span title={titleOf(id)}>{titleOf(id)}</span>
          <button
            type="button"
            className="btn journal-field-icon-btn"
            title={`Remove ${titleOf(id)}`}
            aria-label={`Remove ${titleOf(id)}`}
            onClick={() => onChange(selected.filter((item) => item !== id))}
          >
            <X size={14} aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  ) : null;
  if (compact) {
    return (
      <div className="journal-link-field journal-link-field-compact">
        <div className="journal-field-row">
          <span className="journal-field-label">{label}</span>
          {control}
        </div>
        {picks}
      </div>
    );
  }
  return (
    <div className="journal-link-field">
      <span>{label}</span>
      {control}
      {picks}
    </div>
  );
}

function JournalWhen({
  label,
  value,
  readOnly,
  offset,
  onChange,
}: {
  label: string;
  value: string;
  readOnly: boolean;
  offset: string;
  onChange?: (next: string) => void;
}) {
  const parts = splitJournalTimestamp(value, offset);
  const commit = (date: string, time: string, seconds: string) => {
    if (readOnly || !onChange) return;
    const next = joinJournalTimestamp(date, time, offset, seconds);
    if (next) onChange(next);
  };
  return (
    <div className="journal-timestamp">
      <span>{label}</span>
      <div className="journal-timestamp-inputs">
        <input
          type="date"
          aria-label={`${label} date`}
          value={parts.date}
          readOnly={readOnly}
          disabled={readOnly}
          onChange={(event) => commit(event.target.value, parts.time || '00:00', parts.seconds)}
        />
        <input
          type="time"
          aria-label={`${label} time`}
          value={parts.time}
          readOnly={readOnly}
          disabled={readOnly}
          onChange={(event) => commit(parts.date, event.target.value.slice(0, 5), '00')}
        />
      </div>
    </div>
  );
}

function coverThumbnail(stored: string, base: string, items: JournalMediaItemDto[]): string {
  const trimmed = stored.trim();
  if (!trimmed) return '';
  const resolved = resolvePreviewImageUrl(trimmed, base);
  const name = (trimmed.split('/').pop() ?? '').split('?')[0]?.toLowerCase() ?? '';
  const match = items.find((item) => {
    const publicUrl = item.publicUrl.toLowerCase();
    const localName = item.localName.toLowerCase();
    return publicUrl === trimmed.toLowerCase()
      || publicUrl === resolved.toLowerCase()
      || (name.length > 0 && (localName === name || publicUrl.endsWith(`/${name}`)));
  });
  return match?.previewUrl || resolved;
}

function imageChoices(
  markdown: string,
  imageSources: string[] | undefined,
  uploads: { publicUrl: string; fileName: string }[],
): { url: string; label: string }[] {
  const options: { url: string; label: string }[] = [];
  const seen = new Set<string>();
  const add = (url: string, hint?: string) => {
    const trimmed = url.trim();
    if (!trimmed || seen.has(trimmed)) return;
    seen.add(trimmed);
    options.push({ url: trimmed, label: imageChoiceLabel(trimmed, hint) });
  };
  for (const match of markdown.matchAll(/!\[([^\]]*)]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    if (match[2]) add(match[2], match[1]);
  }
  for (const match of markdown.matchAll(/<img\b[^>]*>/gi)) {
    const tag = match[0];
    const src = tag.match(/\bsrc=["']([^"']+)["']/i)?.[1];
    const alt = tag.match(/\balt=["']([^"']*)["']/i)?.[1];
    if (src) add(src, alt);
  }
  for (const source of imageSources ?? []) add(source);
  for (const upload of uploads) add(upload.publicUrl, upload.fileName);
  return options;
}

function imageChoiceLabel(url: string, hint?: string): string {
  const name = shortImageName(url);
  const text = hint?.trim().replace(/\.[a-z0-9]+$/i, '');
  if (text && text !== name) return `${text} · ${name}`;
  return name || url;
}

function shortImageName(url: string): string {
  const tail = (url.split('/').pop() ?? url).split('?')[0] ?? url;
  const hash = tail.match(/^([a-f0-9]{8})[a-f0-9]+(\.[a-z0-9]+)$/i);
  return hash ? `${hash[1]}…${hash[2]}` : tail;
}

function linksFrom(detail: JournalDetailDto) {
  return {
    ipId: detail.record.links?.ipId ?? '',
    assetIds: (detail.record.links?.assetIds ?? []).join(', '),
    publicationIds: (detail.record.links?.publicationIds ?? []).join(', '),
    campaignIds: (detail.record.links?.campaignIds ?? []).join(', '),
  };
}

function linksPayload(links: { ipId: string; assetIds: string; publicationIds: string; campaignIds: string }) {
  return {
    ipId: links.ipId.trim() || undefined,
    assetIds: splitList(links.assetIds),
    publicationIds: splitList(links.publicationIds),
    campaignIds: splitList(links.campaignIds),
  };
}

function syncBadgeClass(dirty: boolean, state: string): string {
  if (dirty) return 'warning';
  if (state === 'synchronized') return 'success';
  if (state === 'conflict' || state === 'failed') return 'danger';
  if (state === 'publishing' || state === 'verification_pending' || state === 'remote_newer') return 'info';
  return '';
}

function syncStatusLabel(dirty: boolean, state: string): string {
  if (dirty) return 'Unsaved';
  return state.replaceAll('_', ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

function snapshot(article: Article, editorial: Editorial, notes: string, links: { ipId: string; assetIds: string; publicationIds: string; campaignIds: string }, remixes: JournalRemix[]) {
  return JSON.stringify({ article, editorial, notes, links, remixes });
}

function splitList(value: string): string[] {
  return value.split(',').map((item) => item.trim()).filter(Boolean);
}

function suggestSlug(title: string): string {
  return title.toLowerCase().replace(/[\s_]+/g, '-').replace(/[/?#]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '');
}

function articlePermalink(siteOrigin: string, slug: string, pattern: string, remoteUrl?: string): string {
  const remote = remoteUrl?.trim();
  if (remote) return remote;
  const origin = siteOrigin.trim().replace(/\/$/, '');
  if (!origin || !slug.trim()) return '';
  const template = pattern.trim() || '/blog/f/{slug}';
  if (!template.includes('{slug}') || !template.startsWith('/') || template.includes('..') || template.includes('://') || template.includes('\\')) {
    return `${origin}/blog/f/${encodeURIComponent(slug)}`;
  }
  return `${origin}${template.replaceAll('{slug}', encodeURIComponent(slug))}`;
}

async function openPermalink(url: string): Promise<void> {
  if (window.location.port === '5199') {
    const opened = window.open(url, '_blank', 'noopener,noreferrer');
    if (!opened) flashStatus('The browser blocked the public page.', 'warning');
    return;
  }
  const result = await window.mmg.shell.openExternalUrl(url);
  if (!result.ok) flashStatus(result.message ?? 'Could not open the public URL.', 'error');
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? '');
      resolve(text.slice(text.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
