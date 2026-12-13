import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MEANINGFULNESS_BLOG_ID } from '@mmg/domain/journal/blogIds';
import type { EntitySummary, JournalConnectionStatusDto } from '../../../shared/contracts';
import { PageTitle } from '../../components/PageTitle';
import { flashStatus } from '../../state/statusBar';

const EMPTY: JournalConnectionStatusDto = {
  blogId: '',
  blogTitle: '',
  blogStatus: 'disabled',
  description: '',
  configured: false,
  encryptionAvailable: false,
  endpoint: '',
  publicationBucket: '',
  mediaBucket: '',
  prefix: '',
  mediaPrefix: '',
  publicBaseUrl: '',
  siteOrigin: '',
  publicPathPattern: '/blog/f/{slug}',
  articleApiPattern: '/api/journal/article/{slug}',
  topics: [],
  remixTargets: [],
  timeOffset: '',
  guidanceDocumentId: '',
  defaultIpId: '',
  defaultAssetIds: [],
  writesEnabled: false,
  lastTestAt: null,
  lastTestResult: 'untested',
  lastTestMessage: null,
};

export function JournalConnectionPanel({
  blogId,
  creating = false,
  page = false,
  backendMissing = false,
}: {
  blogId: string;
  creating?: boolean;
  page?: boolean;
  backendMissing?: boolean;
}) {
  const navigate = useNavigate();
  const [status, setStatus] = useState<JournalConnectionStatusDto>(EMPTY);
  const [title, setTitle] = useState('');
  const [endpoint, setEndpoint] = useState('');
  const [publicationBucket, setPublicationBucket] = useState('');
  const [mediaBucket, setMediaBucket] = useState('');
  const [prefix, setPrefix] = useState('');
  const [mediaPrefix, setMediaPrefix] = useState('');
  const [publicBaseUrl, setPublicBaseUrl] = useState('');
  const [siteOrigin, setSiteOrigin] = useState('');
  const [publicPathPattern, setPublicPathPattern] = useState('/blog/f/{slug}');
  const [articleApiPattern, setArticleApiPattern] = useState('/api/journal/article/{slug}');
  const [topics, setTopics] = useState('');
  const [timeOffset, setTimeOffset] = useState('');
  const [guidanceDocumentId, setGuidanceDocumentId] = useState('');
  const [defaultIpId, setDefaultIpId] = useState('');
  const [defaultAssetIds, setDefaultAssetIds] = useState<string[]>([]);
  const [blogStatus, setBlogStatus] = useState<'enabled' | 'disabled' | 'unavailable'>(creating ? 'disabled' : 'enabled');
  const [accessKeyId, setAccessKeyId] = useState('');
  const [secretAccessKey, setSecretAccessKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [ips, setIps] = useState<EntitySummary[]>([]);
  const [assets, setAssets] = useState<EntitySummary[]>([]);

  const load = async () => {
    const next = await window.mmg.journal.status(blogId);
    setStatus(next);
    setTitle(next.blogTitle);
    setEndpoint(next.endpoint);
    setPublicationBucket(next.publicationBucket);
    setMediaBucket(next.mediaBucket);
    setPrefix(next.prefix);
    setMediaPrefix(next.mediaPrefix);
    setPublicBaseUrl(next.publicBaseUrl);
    setSiteOrigin(next.siteOrigin);
    setPublicPathPattern(next.publicPathPattern);
    setArticleApiPattern(next.articleApiPattern);
    setTopics(next.topics.join('\n'));
    setTimeOffset(next.timeOffset);
    setGuidanceDocumentId(next.guidanceDocumentId);
    setDefaultIpId(next.defaultIpId);
    setDefaultAssetIds(next.defaultAssetIds);
    setBlogStatus(next.blogStatus);
    setDirty(false);
  };

  useEffect(() => {
    if (!backendMissing && blogId && !creating) void load();
  }, [backendMissing, blogId, creating]);

  useEffect(() => {
    if (backendMissing) return;
    void Promise.all([
      window.mmg.entities.query({ entityType: 'ip' }),
      window.mmg.entities.query({ entityType: 'asset' }),
    ]).then(([nextIps, nextAssets]) => {
      setIps(nextIps);
      setAssets(nextAssets);
    }).catch(() => undefined);
  }, [backendMissing]);

  const topicList = () => topics.split(/\n|,/).map((topic) => topic.trim()).filter(Boolean);

  const fields = () => ({
    title: title.trim(),
    endpoint,
    publicationBucket,
    mediaBucket,
    prefix,
    mediaPrefix,
    publicBaseUrl,
    siteOrigin,
    publicPathPattern,
    articleApiPattern,
    topics: topicList(),
    timeOffset,
    guidanceDocumentId,
    defaultIpId,
    defaultAssetIds,
    status: blogStatus,
  });

  const mark = <T,>(apply: (value: T) => void) => (value: T) => {
    apply(value);
    setDirty(true);
  };

  const leave = () => {
    if (dirty && !window.confirm('Leave this page and discard the unsaved configuration?')) return;
    navigate(creating ? `/blogs/${MEANINGFULNESS_BLOG_ID}` : `/blogs/${blogId}`);
  };

  const ensureBlog = async (): Promise<string | null> => {
    const name = title.trim();
    if (!name) {
      flashStatus('Enter a name for the blog.', 'warning');
      return null;
    }
    if (!creating && blogId) return blogId;
    const created = await window.mmg.journal.createBlog({ title: name });
    if (!created.ok) {
      flashStatus(created.message, 'error');
      return null;
    }
    return created.blog.id;
  };

  const save = async () => {
    setBusy(true);
    try {
      const id = await ensureBlog();
      if (!id) return;
      const saved = await window.mmg.journal.saveBlog({ id, ...fields() });
      if (!saved.ok) {
        flashStatus(saved.message, 'error');
        if (creating) navigate(`/blogs/${id}/configure`, { replace: true });
        return;
      }
      const replacingCredentials = Boolean(accessKeyId.trim() || secretAccessKey.trim());
      if (replacingCredentials) {
        const result = await window.mmg.journal.connect({
          blogId: id,
          ...fields(),
          blogStatus,
          accessKeyId,
          secretAccessKey,
        });
        setStatus(result.status);
        flashStatus(result.message, result.ok ? 'success' : 'error');
        if (result.ok) {
          setAccessKeyId('');
          setSecretAccessKey('');
          setDirty(false);
        }
        if (creating) navigate(`/blogs/${id}/configure`, { replace: true });
        return;
      }
      flashStatus(saved.message, 'success');
      setDirty(false);
      if (creating) navigate(`/blogs/${id}/configure`, { replace: true });
      else setStatus(await window.mmg.journal.status(id));
    } finally {
      setBusy(false);
    }
  };

  const run = async (action: () => Promise<{ ok: boolean; message: string; status: JournalConnectionStatusDto }>) => {
    setBusy(true);
    try {
      const result = await action();
      setStatus(result.status);
      flashStatus(result.message, result.ok ? 'success' : 'error');
    } finally {
      setBusy(false);
    }
  };

  const ipOptions = ips
    .filter((row) => row.status !== 'archived')
    .map((row) => ({ id: row.id, title: row.title?.trim() || row.id }))
    .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
  const assetOptions = assets
    .filter((row) => row.status !== 'archived' && (!defaultIpId || row.ipId === defaultIpId))
    .map((row) => ({ id: row.id, title: row.title?.trim() || row.id }))
    .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
  const remainingAssets = assetOptions.filter((option) => !defaultAssetIds.includes(option.id));
  const assetTitle = (id: string) => assetOptions.find((option) => option.id === id)?.title ?? id;

  const form = (
    <section className="panel panel-titled">
      <div className="panel-titled-body journal-settings">
        <div className="journal-settings-grid">
          <label className="span-2">Name
            <input value={title} disabled={backendMissing} onChange={(event) => mark(setTitle)(event.target.value)} />
          </label>
          <label>S3 endpoint<input value={endpoint} placeholder="https://<accountid>.r2.cloudflarestorage.com" disabled={backendMissing} onChange={(event) => mark(setEndpoint)(event.target.value)} /></label>
          <label>Publication bucket<input value={publicationBucket} placeholder="your-publications" disabled={backendMissing} onChange={(event) => mark(setPublicationBucket)(event.target.value)} /></label>
          <label>Media bucket<input value={mediaBucket} placeholder="your-journal-media" disabled={backendMissing} onChange={(event) => mark(setMediaBucket)(event.target.value)} /></label>
          <label>Article prefix<input value={prefix} placeholder="journal" disabled={backendMissing} onChange={(event) => mark(setPrefix)(event.target.value)} /></label>
          <label>Media prefix<input value={mediaPrefix} placeholder="journal/media" disabled={backendMissing} onChange={(event) => mark(setMediaPrefix)(event.target.value)} /></label>
          <label>Public media base URL<input value={publicBaseUrl} placeholder="https://example.com" disabled={backendMissing} onChange={(event) => mark(setPublicBaseUrl)(event.target.value)} /></label>
          <label>Website origin<input value={siteOrigin} placeholder="https://example.com" disabled={backendMissing} onChange={(event) => mark(setSiteOrigin)(event.target.value)} /></label>
          <label>Public article path<input value={publicPathPattern} placeholder="/blog/f/{slug}" disabled={backendMissing} onChange={(event) => mark(setPublicPathPattern)(event.target.value)} /></label>
          <label>Article API path<input value={articleApiPattern} placeholder="/api/journal/article/{slug}" disabled={backendMissing} onChange={(event) => mark(setArticleApiPattern)(event.target.value)} /></label>
          <label>Time offset<input value={timeOffset} placeholder="+11:00" disabled={backendMissing} onChange={(event) => mark(setTimeOffset)(event.target.value)} /></label>
          <label>Guidance document<input value={guidanceDocumentId} placeholder="Document id" disabled={backendMissing} onChange={(event) => mark(setGuidanceDocumentId)(event.target.value)} /></label>
          <label>Status
            <select value={blogStatus} disabled={backendMissing} onChange={(event) => mark(setBlogStatus)(event.target.value as 'enabled' | 'disabled' | 'unavailable')}>
              <option value="enabled">Enabled</option>
              <option value="disabled">Disabled</option>
              <option value="unavailable">Unavailable</option>
            </select>
          </label>
          <label>Default IP
            <select
              value={defaultIpId}
              disabled={backendMissing}
              onChange={(event) => {
                const nextIp = event.target.value;
                mark(setDefaultIpId)(nextIp);
                const allowed = new Set(assets.filter((asset) => asset.ipId === nextIp).map((asset) => asset.id));
                setDefaultAssetIds((current) => current.filter((id) => allowed.has(id)));
              }}
            >
              <option value="">No default IP</option>
              {ipOptions.map((option) => <option key={option.id} value={option.id}>{option.title}</option>)}
            </select>
          </label>
          <div className="journal-link-field">
            <span>Default assets</span>
            <select
              aria-label="Default assets"
              value=""
              disabled={backendMissing || !defaultIpId}
              onChange={(event) => {
                const id = event.target.value;
                if (!id) return;
                mark(setDefaultAssetIds)([...defaultAssetIds, id]);
              }}
            >
              <option value="">{!defaultIpId ? 'Choose a default IP first' : remainingAssets.length === 0 ? 'All added' : 'Add a default asset'}</option>
              {remainingAssets.map((option) => <option key={option.id} value={option.id}>{option.title}</option>)}
            </select>
            {defaultAssetIds.length > 0 ? (
              <ul className="journal-link-picks">
                {defaultAssetIds.map((id) => (
                  <li key={id}>
                    <span title={assetTitle(id)}>{assetTitle(id)}</span>
                    <button type="button" className="btn" onClick={() => mark(setDefaultAssetIds)(defaultAssetIds.filter((item) => item !== id))}>Remove</button>
                  </li>
                ))}
              </ul>
            ) : null}
            <p className="page-sub">New articles in this blog start with these library links.</p>
          </div>
          <label className="span-2">Topics<textarea rows={4} value={topics} placeholder="One topic per line" disabled={backendMissing} onChange={(event) => mark(setTopics)(event.target.value)} /></label>
          <label>Access key ID<input value={accessKeyId} autoComplete="off" disabled={backendMissing} onChange={(event) => mark(setAccessKeyId)(event.target.value)} placeholder={status.configured ? 'Saved — enter a new key to replace it' : ''} /></label>
          <label>Secret access key<input type="password" value={secretAccessKey} autoComplete="off" disabled={backendMissing} onChange={(event) => mark(setSecretAccessKey)(event.target.value)} placeholder={status.configured ? 'Saved' : ''} /></label>
        </div>
        <div className="toolbar">
          <button type="button" className="btn primary" disabled={busy || backendMissing} onClick={() => void save()}>Save</button>
          <button type="button" className="btn" disabled={busy || backendMissing || creating || !status.configured} onClick={() => void run(() => window.mmg.journal.test(blogId))}>Test connection</button>
          <button type="button" className="btn" disabled={busy || backendMissing || creating || !status.configured} onClick={() => void run(() => window.mmg.journal.setWritesEnabled(!status.writesEnabled, blogId))}>
            {status.writesEnabled ? 'Disable publication writes' : 'Enable publication writes'}
          </button>
          <button type="button" className="btn" disabled={busy || backendMissing || creating || !status.configured} onClick={() => {
            if (window.confirm('Disconnect R2 for this blog and remove its encrypted credentials?')) void run(() => window.mmg.journal.disconnect(blogId));
          }}>Disconnect</button>
        </div>
        <p className="page-sub">
          {creating
            ? 'Save the blog before testing the connection. Writes stay off until a connection test succeeds and you enable them.'
            : <>
              {status.configured ? 'Credentials stored.' : 'Not connected.'}
              {' '}Encryption {status.encryptionAvailable ? 'available' : 'unavailable'}.
              {' '}Writes {status.writesEnabled ? 'enabled' : 'disabled'}.
              {' '}Last test: {status.lastTestResult}{status.lastTestMessage ? ` — ${status.lastTestMessage}` : ''}.
            </>}
        </p>
      </div>
    </section>
  );

  if (!page) return form;

  return (
    <div className="journal-page">
      <header className="journal-editor-head">
        <div className="journal-editor-identity">
          <button type="button" className="btn" onClick={leave}>Back to articles</button>
          <PageTitle hint="Credentials stay in operating-system secure storage. Publication writes stay off until a connection test succeeds and you enable them. A disabled blog can still be read locally.">
            {creating ? 'Add blog' : 'Edit blog configuration'}
          </PageTitle>
        </div>
      </header>
      <div className="journal-settings-page">
        {form}
      </div>
    </div>
  );
}
