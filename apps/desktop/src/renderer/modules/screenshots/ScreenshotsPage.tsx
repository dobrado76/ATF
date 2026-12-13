import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera, Copy, ExternalLink, MessageSquare, RefreshCw, Send } from 'lucide-react';
import { PageTitle } from '../../components/PageTitle';
import { flashStatus } from '../../state/statusBar';

type SourceFilter = 'all' | 'capture' | 'chat_attachment';

type ShotRow = {
  id: string;
  source?: 'capture' | 'chat_attachment';
  title: string;
  createdAt: string;
  captureMode: string;
  width: number;
  height: number;
  draftId?: string;
  conversationId?: string;
  messageEventId?: string;
  notes?: string;
  tags: string[];
  employeeId?: string;
  employeeName?: string;
  caption?: string;
  taskId?: string;
  eventId?: string;
};

const SOURCE_FILTERS: Array<{ id: SourceFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'capture', label: 'Captures' },
  { id: 'chat_attachment', label: 'Chat attachments' },
];

function sourceBadgeLabel(item: ShotRow): string {
  if (item.source === 'chat_attachment') {
    return item.employeeName ? `Chat · ${item.employeeName}` : 'Chat attachment';
  }
  return 'Capture';
}

export function ScreenshotsPage() {
  const [assets, setAssets] = useState<ShotRow[]>([]);
  const [q, setQ] = useState('');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [draftPending, setDraftPending] = useState(false);

  async function reload(nextQ = q, nextSource = sourceFilter) {
    const [list, draft] = await Promise.all([
      window.mmg.screenshots.list({ q: nextQ, source: nextSource }),
      window.mmg.screenshots.getDraft(),
    ]);
    if (list.ok && Array.isArray(list.assets)) setAssets(list.assets as ShotRow[]);
    setDraftPending(Boolean(draft.ok && draft.draft && (draft.draft as { state?: string }).state !== 'empty' && (draft.draft as { state?: string }).state !== 'sent' && (draft.draft as { state?: string }).state !== 'discarded'));
  }

  useEffect(() => {
    void reload(q, sourceFilter);
    return window.mmg.screenshots.onDraftChanged(() => {
      void reload(q, sourceFilter);
    });
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void reload(q, sourceFilter);
    }, 200);
    return () => clearTimeout(timer);
  }, [q, sourceFilter]);

  useEffect(() => {
    if (!selectedId) {
      setPreview(null);
      return;
    }
    void window.mmg.screenshots.readDataUrl(selectedId, false).then((result) => {
      setPreview(result.ok && typeof result.dataUrl === 'string' ? result.dataUrl : null);
    });
  }, [selectedId]);

  const selected = assets.find((item) => item.id === selectedId) ?? null;

  return (
    <div className="screenshots-page">
      <PageTitle hint="Specialised capture workflow and read-only view of image attachments sent in Workforce chat. Closing the composer keeps the draft.">
        Screenshots
      </PageTitle>
      <p className="page-sub">
        Browse captures under <a href="#/media">Media Manager → Screenshots</a>, alongside image attachments sent in Workforce chat (read-only, single copy on disk).
      </p>

      <div className="kf-subnav screenshots-source-tabs" role="tablist" aria-label="Screenshot source filter">
        {SOURCE_FILTERS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={sourceFilter === tab.id}
            className={`kf-subnav-btn${sourceFilter === tab.id ? ' active' : ''}`}
            onClick={() => setSourceFilter(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="toolbar">
        <input
          value={q}
          onChange={(event) => setQ(event.target.value)}
          placeholder="Search screenshots or chat attachments"
          aria-label="Search screenshots"
        />
        <button
          type="button"
          className="kf-icon-btn"
          title="Refresh screenshots"
          aria-label="Refresh screenshots"
          onClick={() => void reload(q, sourceFilter)}
        >
          <RefreshCw size={15} aria-hidden />
        </button>
        <button
          type="button"
          className="kf-icon-btn"
          title="Capture region (Ctrl+Shift+S)"
          aria-label="Capture region"
          onClick={() => void window.mmg.screenshots.capture('region')}
        >
          <Camera size={15} aria-hidden />
        </button>
        {draftPending ? (
          <button
            type="button"
            className="btn primary"
            onClick={() => void window.mmg.screenshots.openComposer()}
          >
            <Send size={14} aria-hidden /> Open draft
          </button>
        ) : null}
      </div>

      <div className="screenshots-layout">
        <div className="screenshots-grid" role="list">
          {assets.length === 0 ? (
            <p className="empty">
              {sourceFilter === 'chat_attachment'
                ? 'No chat image attachments found yet.'
                : 'No screenshots yet. Press Ctrl+Shift+S anywhere on Windows while MCC is running.'}
            </p>
          ) : (
            assets.map((item) => {
              const isChat = item.source === 'chat_attachment';
              return (
                <button
                  key={item.id}
                  type="button"
                  role="listitem"
                  className={`screenshots-card${selectedId === item.id ? ' active' : ''}`}
                  onClick={() => setSelectedId(item.id)}
                >
                  <ScreenshotThumb assetId={item.id} title={item.title} />
                  <div className="screenshots-card-body">
                    <span className={`kf-badge screenshots-source-badge${isChat ? ' screenshots-source-badge--chat' : ''}`}>
                      {isChat ? <MessageSquare size={11} aria-hidden /> : <Camera size={11} aria-hidden />}
                      {sourceBadgeLabel(item)}
                    </span>
                    <strong>{item.title}</strong>
                    <span>{new Date(item.createdAt).toLocaleString()}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>
        <aside className="screenshots-detail">
          {selected ? (
            <>
              {preview ? <img className="screenshots-preview" src={preview} alt={selected.title} /> : <div className="empty">Loading preview…</div>}
              <div className="screenshots-detail-head">
                <span className={`kf-badge screenshots-source-badge${selected.source === 'chat_attachment' ? ' screenshots-source-badge--chat' : ''}`}>
                  {selected.source === 'chat_attachment' ? <MessageSquare size={11} aria-hidden /> : <Camera size={11} aria-hidden />}
                  {sourceBadgeLabel(selected)}
                </span>
                <h3>{selected.title}</h3>
              </div>
              <p className="screenshots-detail-meta">
                {new Date(selected.createdAt).toLocaleString()}
                {selected.width > 0 && selected.height > 0 ? ` · ${selected.width}×${selected.height}` : ''}
                {selected.source !== 'chat_attachment' ? ` · ${selected.captureMode}` : ''}
              </p>
              {selected.source === 'chat_attachment' ? (
                <div className="screenshots-chat-meta">
                  {selected.employeeName ? (
                    <p><strong>Employee:</strong> {selected.employeeName}</p>
                  ) : null}
                  {selected.caption ? (
                    <p><strong>Message:</strong> {selected.caption}</p>
                  ) : null}
                  <div className="screenshots-quick-links">
                    {selected.employeeId ? (
                      <Link
                        className="btn"
                        to={`/workforce?employee=${encodeURIComponent(selected.employeeId)}`}
                      >
                        <ExternalLink size={13} aria-hidden /> Open {selected.employeeName || 'employee'}
                      </Link>
                    ) : null}
                    {selected.taskId ? (
                      <Link
                        className="btn"
                        to={`/workforce?work=${encodeURIComponent(selected.taskId)}`}
                      >
                        <ExternalLink size={13} aria-hidden /> Open Work Log entry
                      </Link>
                    ) : null}
                  </div>
                </div>
              ) : (
                selected.messageEventId
                  ? <p>Linked Cosner message: {selected.messageEventId}</p>
                  : <p>Not yet sent in a Cosner message.</p>
              )}
              <div className="toolbar">
                <button
                  type="button"
                  className="kf-icon-btn"
                  title="Copy image to clipboard"
                  aria-label="Copy image to clipboard"
                  onClick={async () => {
                    const img = await window.mmg.screenshots.readDataUrl(selected.id, false);
                    if (!img.ok || typeof img.dataUrl !== 'string') {
                      flashStatus('Could not copy image.', 'error');
                      return;
                    }
                    const blob = await (await fetch(img.dataUrl)).blob();
                    await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
                    flashStatus('Copied to clipboard.', 'success');
                  }}
                >
                  <Copy size={15} aria-hidden />
                </button>
                {selected.source !== 'chat_attachment' ? (
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => void window.mmg.screenshots.openComposer()}
                  >
                    Open composer
                  </button>
                ) : null}
              </div>
            </>
          ) : (
            <p className="empty">Select a screenshot to inspect it.</p>
          )}
        </aside>
      </div>
    </div>
  );
}

function ScreenshotThumb({ assetId, title }: { assetId: string; title: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void window.mmg.screenshots.readDataUrl(assetId, true).then((result) => {
      if (!cancelled && result.ok && typeof result.dataUrl === 'string') setSrc(result.dataUrl);
    });
    return () => {
      cancelled = true;
    };
  }, [assetId]);
  if (!src) return <div className="screenshots-thumb screenshots-thumb--empty" aria-hidden />;
  return <img className="screenshots-thumb" src={src} alt={title} />;
}
