import { useCallback, useEffect, useState } from 'react';
import {
  Box,
  Camera,
  Film,
  Image as ImageIcon,
  Music,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { ModalBackdrop } from '../components/ModalBackdrop';

export type PhoneMediaAsset = {
  id: string;
  title: string;
  category: string;
  origin: string;
  mimeType: string;
  createdAt: string;
  tags: string[];
  prompt?: string;
  generatorTool?: string;
  relativePath: string;
  favourite?: boolean;
  width?: number;
  height?: number;
  durationMs?: number;
};

export type PhoneMediaCollection = {
  id: string;
  title: string;
  systemKey?: string;
  kind: string;
};

export type PhoneMediaFilterId = 'all' | 'generated' | 'screenshot' | 'image' | 'video' | 'audio';

export const PHONE_MEDIA_FILTERS: ReadonlyArray<{ id: PhoneMediaFilterId; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'generated', label: 'Generated' },
  { id: 'screenshot', label: 'Screenshots' },
  { id: 'image', label: 'Images' },
  { id: 'video', label: 'Video' },
  { id: 'audio', label: 'Audio' },
];

export function buildMediaListQuery(input: {
  filter: PhoneMediaFilterId;
  collectionId: string;
  q: string;
}): Record<string, unknown> {
  return {
    q: input.q.trim() || undefined,
    collectionId: input.collectionId || undefined,
    origin: input.filter === 'generated' ? 'generated' : undefined,
    category: input.filter !== 'all' && input.filter !== 'generated' ? input.filter : undefined,
    limit: 200,
  };
}

function isImageAsset(asset: PhoneMediaAsset): boolean {
  return asset.mimeType.startsWith('image/')
    || asset.category === 'image'
    || asset.category === 'screenshot'
    || /\.(png|jpe?g|webp|gif)$/i.test(asset.relativePath);
}

function isVideoAsset(asset: PhoneMediaAsset): boolean {
  return asset.mimeType.startsWith('video/')
    || asset.category === 'video'
    || /\.(mp4|webm|mov)$/i.test(asset.relativePath);
}

function isAudioAsset(asset: PhoneMediaAsset): boolean {
  return asset.mimeType.startsWith('audio/')
    || ['audio', 'soundtrack', 'sound_effect', 'voice'].includes(asset.category)
    || /\.(mp3|wav|ogg|m4a)$/i.test(asset.relativePath);
}

function MediaPlaceholderIcon({ asset }: { asset: PhoneMediaAsset }) {
  if (isVideoAsset(asset)) return <Film size={24} aria-hidden />;
  if (isAudioAsset(asset)) return <Music size={24} aria-hidden />;
  if (asset.category === 'screenshot') return <Camera size={24} aria-hidden />;
  if (asset.category === 'model_3d') return <Box size={24} aria-hidden />;
  return <ImageIcon size={24} aria-hidden />;
}

export function PhoneMediaManager() {
  const [assets, setAssets] = useState<PhoneMediaAsset[]>([]);
  const [collections, setCollections] = useState<PhoneMediaCollection[]>([]);
  const [filter, setFilter] = useState<PhoneMediaFilterId>('all');
  const [collectionId, setCollectionId] = useState('');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<PhoneMediaAsset | null>(null);
  const [fullPreview, setFullPreview] = useState<string | null>(null);
  const [loadingFull, setLoadingFull] = useState(false);

  const loadAssets = useCallback(async () => {
    const mm = window.mmg?.mediaManager;
    if (!mm?.list) {
      setError('Media Manager is not available on this connection.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await mm.list(buildMediaListQuery({ filter, collectionId, q }));
      if (res?.ok) {
        setAssets((res.assets as PhoneMediaAsset[]) ?? []);
        setCollections((res.collections as PhoneMediaCollection[]) ?? []);
      } else {
        setError(typeof res?.message === 'string' ? res.message : 'Could not load media.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load media.');
    } finally {
      setLoading(false);
    }
  }, [filter, collectionId, q]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadAssets();
    }, q ? 180 : 0);
    return () => clearTimeout(timer);
  }, [loadAssets, q]);

  useEffect(() => {
    const mm = window.mmg?.mediaManager;
    if (!mm?.readDataUrl || !assets.length) return;
    let cancelled = false;
    const imageAssets = assets.filter((asset) => isImageAsset(asset) && !thumbs[asset.id]);
    if (!imageAssets.length) return;
    void (async () => {
      for (const asset of imageAssets.slice(0, 60)) {
        if (cancelled) break;
        try {
          const res = await mm.readDataUrl(asset.id, true);
          if (!cancelled && res?.ok && typeof res.dataUrl === 'string') {
            setThumbs((prev) => (prev[asset.id] ? prev : { ...prev, [asset.id]: res.dataUrl as string }));
          }
        } catch {
          // ignore individual thumbnail errors
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [assets]);

  useEffect(() => {
    if (!selected) {
      setFullPreview(null);
      setLoadingFull(false);
      return;
    }
    const mm = window.mmg?.mediaManager;
    if (!mm?.readDataUrl) return;
    let cancelled = false;
    setLoadingFull(true);
    setFullPreview(null);
    void mm.readDataUrl(selected.id, false)
      .then((res) => {
        if (!cancelled && res?.ok && typeof res.dataUrl === 'string') {
          setFullPreview(res.dataUrl);
        }
      })
      .catch(() => {
        /* ignore */
      })
      .finally(() => {
        if (!cancelled) setLoadingFull(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selected]);

  return (
    <div className="phone-screen phone-media-screen" data-testid="phone-media-manager">
      <div className="phone-media-toolbar">
        <div className="phone-media-search-wrap">
          <Search size={14} className="phone-media-search-icon" aria-hidden />
          <input
            type="search"
            className="phone-input phone-media-search-input"
            placeholder="Search media, prompts, tags…"
            aria-label="Search media"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <button
          type="button"
          className="kf-icon-btn"
          title="Refresh media library"
          aria-label="Refresh media library"
          data-testid="phone-media-refresh"
          onClick={() => void loadAssets()}
        >
          <RefreshCw size={15} className={loading ? 'spin' : undefined} />
        </button>
      </div>

      <div className="phone-filter-strip" role="tablist" aria-label="Media category filters">
        {PHONE_MEDIA_FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={filter === item.id}
            data-testid={`phone-media-filter-${item.id}`}
            className={`phone-filter-pill${filter === item.id ? ' is-active' : ''}`}
            onClick={() => setFilter(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {collections.length > 0 ? (
        <div className="phone-media-collection-row">
          <select
            className="phone-input phone-filter-select"
            aria-label="Collection"
            data-testid="phone-media-collection-select"
            value={collectionId}
            onChange={(e) => setCollectionId(e.target.value)}
          >
            <option value="">All collections</option>
            {collections.map((col) => (
              <option key={col.id} value={col.id}>{col.title}</option>
            ))}
          </select>
        </div>
      ) : null}

      {error ? (
        <div className="phone-card" role="alert">
          <p className="phone-muted">{error}</p>
        </div>
      ) : null}

      {loading && assets.length === 0 ? (
        <p className="phone-muted" style={{ padding: '12px 4px' }}>Loading media…</p>
      ) : assets.length === 0 ? (
        <div className="phone-card" data-testid="phone-media-empty">
          <p className="phone-muted">No media assets match this filter yet.</p>
        </div>
      ) : (
        <div className="phone-media-grid" data-testid="phone-media-grid">
          {assets.map((asset) => {
            const thumb = thumbs[asset.id];
            return (
              <button
                key={asset.id}
                type="button"
                className="phone-media-card"
                data-testid="phone-media-card"
                onClick={() => setSelected(asset)}
              >
                <div className="phone-media-thumb-box">
                  {thumb ? (
                    <img
                      className="phone-media-thumb-img"
                      src={thumb}
                      alt={asset.title}
                      loading="lazy"
                    />
                  ) : (
                    <div className="phone-media-thumb-fallback">
                      <MediaPlaceholderIcon asset={asset} />
                    </div>
                  )}
                  {asset.origin === 'generated' ? (
                    <span className="phone-media-origin-dot" title="Generated media">
                      <Sparkles size={11} aria-hidden />
                    </span>
                  ) : null}
                </div>
                <div className="phone-media-card-meta">
                  <span className="phone-media-card-title">{asset.title}</span>
                  <span className="phone-media-card-sub">
                    {asset.generatorTool || asset.origin || asset.category}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {selected ? (
        <ModalBackdrop
          onClose={() => setSelected(null)}
          ignoreDismissMs={220}
        >
          <div
            className="modal-dialog phone-media-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={selected.title}
            data-testid="phone-media-detail-sheet"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="phone-media-sheet-head">
              <div className="phone-media-sheet-title-wrap">
                <h3 className="phone-media-sheet-title">{selected.title}</h3>
                <div className="kf-meta-strip">
                  <span className="kf-badge">{selected.category}</span>
                  {selected.origin ? <span className="kf-badge is-ok">{selected.origin}</span> : null}
                  {selected.generatorTool ? <span className="kf-badge">{selected.generatorTool}</span> : null}
                  {selected.width && selected.height ? (
                    <span className="kf-badge">{selected.width}×{selected.height}</span>
                  ) : null}
                </div>
              </div>
              <button
                type="button"
                className="kf-icon-btn"
                title="Close"
                aria-label="Close"
                data-testid="phone-media-detail-close"
                onClick={() => setSelected(null)}
              >
                <X size={16} />
              </button>
            </header>

            <div className="phone-media-sheet-stage">
              {loadingFull && !fullPreview && !thumbs[selected.id] ? (
                <p className="phone-muted">Loading full-resolution preview…</p>
              ) : isVideoAsset(selected) && fullPreview ? (
                <video className="phone-media-sheet-video" controls src={fullPreview} />
              ) : isAudioAsset(selected) && fullPreview ? (
                <audio className="phone-media-sheet-audio" controls src={fullPreview} />
              ) : isImageAsset(selected) && (fullPreview || thumbs[selected.id]) ? (
                <img
                  className="phone-media-sheet-img"
                  src={fullPreview || thumbs[selected.id]}
                  alt={selected.title}
                />
              ) : (
                <div className="phone-media-thumb-fallback">
                  <MediaPlaceholderIcon asset={selected} />
                </div>
              )}
            </div>

            <div className="phone-media-sheet-details">
              {selected.prompt ? (
                <p className="phone-media-sheet-prompt">{selected.prompt}</p>
              ) : null}
              {selected.tags.length > 0 ? (
                <div className="kf-rel-chips">
                  {selected.tags.map((tag) => (
                    <span key={tag} className="kf-rel-chip">{tag}</span>
                  ))}
                </div>
              ) : null}
              <code className="inline-media-path">{selected.relativePath}</code>
            </div>
          </div>
        </ModalBackdrop>
      ) : null}
    </div>
  );
}
