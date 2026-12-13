import { useEffect, useMemo, useState } from 'react';
import { Film, Image as ImageIcon, Music, RefreshCw, Upload, Box, Camera, Mic } from 'lucide-react';
import { PageTitle } from '../../components/PageTitle';
import { flashStatus } from '../../state/statusBar';
import { NotebookLmStudioPanel } from './NotebookLmStudioPanel';

type MediaAsset = {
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

type MediaAction = {
  id: string;
  label: string;
  available: boolean;
  reason?: string;
};

type Collection = {
  id: string;
  title: string;
  systemKey?: string;
  kind: string;
};

const CATEGORIES: Array<{ id: string; label: string; icon: typeof ImageIcon }> = [
  { id: '', label: 'All media', icon: Film },
  { id: 'image', label: 'Images', icon: ImageIcon },
  { id: 'screenshot', label: 'Screenshots', icon: Camera },
  { id: 'video', label: 'Videos', icon: Film },
  { id: 'audio', label: 'Audio', icon: Music },
  { id: 'soundtrack', label: 'Soundtracks', icon: Music },
  { id: 'sound_effect', label: 'Sound effects', icon: Music },
  { id: 'voice', label: 'Voice & recordings', icon: Music },
  { id: 'model_3d', label: '3D assets', icon: Box },
];

export function MediaManagerPage() {
  const [view, setView] = useState<'library' | 'notebooklm'>('library');
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [category, setCategory] = useState('');
  const [collectionId, setCollectionId] = useState('');
  const [q, setQ] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [actions, setActions] = useState<MediaAction[]>([]);
  const [busy, setBusy] = useState(false);

  async function reload() {
    const list = await window.mmg.mediaManager.list({
      q: q || undefined,
      category: category || undefined,
      collectionId: collectionId || undefined,
      limit: 200,
    });
    if (list.ok) {
      setAssets((list.assets as MediaAsset[]) ?? []);
      setCollections((list.collections as Collection[]) ?? []);
    }
  }

  useEffect(() => {
    void reload();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void reload();
    }, 200);
    return () => clearTimeout(timer);
  }, [q, category, collectionId]);

  useEffect(() => {
    if (!selectedId) {
      setPreview(null);
      setActions([]);
      return;
    }
    void (async () => {
      const [detail, img] = await Promise.all([
        window.mmg.mediaManager.get(selectedId),
        window.mmg.mediaManager.readDataUrl(selectedId, false),
      ]);
      if (detail.ok) setActions((detail.actions as MediaAction[]) ?? []);
      if (img.ok && typeof img.dataUrl === 'string' && String(img.mimeType ?? '').startsWith('image/')) {
        setPreview(img.dataUrl);
      } else if (img.ok && typeof img.dataUrl === 'string' && String(img.mimeType ?? '').startsWith('video/')) {
        setPreview(img.dataUrl);
      } else if (img.ok && typeof img.dataUrl === 'string' && String(img.mimeType ?? '').startsWith('audio/')) {
        setPreview(img.dataUrl);
      } else {
        setPreview(null);
      }
    })();
  }, [selectedId]);

  const selected = useMemo(() => assets.find((item) => item.id === selectedId) ?? null, [assets, selectedId]);

  async function importFiles() {
    const paths = await window.mmg.shell.pickFiles({
      title: 'Import media into Media Manager',
      filters: [
        { name: 'Media', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'mp4', 'webm', 'mp3', 'wav', 'ogg', 'glb', 'gltf'] },
      ],
    });
    if (!paths?.length) return;
    setBusy(true);
    try {
      const result = await window.mmg.mediaManager.importFiles(paths);
      if (!result.ok) {
        flashStatus(String(result.message ?? 'Import failed.'), 'error');
        return;
      }
      flashStatus(`Imported ${Array.isArray(result.assets) ? result.assets.length : 0} asset(s).`, 'success');
      await reload();
    } finally {
      setBusy(false);
    }
  }

  async function runAction(actionId: string) {
    if (!selectedId) return;
    setBusy(true);
    try {
      const result = await window.mmg.mediaManager.runAction({ assetId: selectedId, actionId });
      if (!result.ok) {
        flashStatus(String(result.message ?? 'Action failed.'), 'error');
        return;
      }
      flashStatus(String(result.message ?? 'Done.'), 'success');
      await reload();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="media-manager">
      <PageTitle hint="Canonical media hub for imports, screenshots, generated assets and Media Services outputs. Generators stay modular; assets live here.">
        Media Manager
      </PageTitle>

      <div className="media-manager__tabs" role="tablist" aria-label="Media Manager views">
        <button
          type="button"
          role="tab"
          aria-selected={view === 'library'}
          className={`media-manager__tab${view === 'library' ? ' active' : ''}`}
          onClick={() => setView('library')}
        >
          Library
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === 'notebooklm'}
          className={`media-manager__tab${view === 'notebooklm' ? ' active' : ''}`}
          onClick={() => setView('notebooklm')}
        >
          <Mic size={14} aria-hidden /> NotebookLM Studio
        </button>
      </div>

      {view === 'notebooklm' ? <NotebookLmStudioPanel /> : null}

      {view === 'library' ? (
      <div className="media-manager__layout">
        <aside className="media-manager__nav">
          {CATEGORIES.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id || 'all'}
                type="button"
                className={`media-manager__nav-btn${category === item.id && !collectionId ? ' active' : ''}`}
                onClick={() => {
                  setCategory(item.id);
                  setCollectionId('');
                }}
              >
                <Icon size={14} aria-hidden />
                {item.label}
              </button>
            );
          })}
          <div className="media-manager__nav-label">Collections</div>
          {collections.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`media-manager__nav-btn${collectionId === item.id || collectionId === item.systemKey ? ' active' : ''}`}
              onClick={() => {
                setCollectionId(item.systemKey || item.id);
                setCategory('');
              }}
            >
              {item.title}
            </button>
          ))}
        </aside>

        <section className="media-manager__main">
          <div className="toolbar">
            <input
              value={q}
              onChange={(event) => setQ(event.target.value)}
              placeholder="Search titles, tags, prompts…"
              aria-label="Search media"
            />
            <button
              type="button"
              className="kf-icon-btn"
              title="Refresh media library"
              aria-label="Refresh media library"
              onClick={() => void reload()}
            >
              <RefreshCw size={15} aria-hidden />
            </button>
            <button
              type="button"
              className="kf-icon-btn is-accent"
              title="Import media files"
              aria-label="Import media files"
              disabled={busy}
              onClick={() => void importFiles()}
            >
              <Upload size={15} aria-hidden />
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => void window.mmg.mediaManager.rebuild().then(reload)}
            >
              Rebuild index
            </button>
          </div>

          <div className="media-manager__grid" role="list">
            {assets.length === 0 ? (
              <p className="empty">No media yet. Import files, capture screenshots, or generate images from Creative Studio / Media Services.</p>
            ) : (
              assets.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="listitem"
                  className={`media-manager__card${selectedId === item.id ? ' active' : ''}`}
                  onClick={() => setSelectedId(item.id)}
                >
                  <MediaThumb assetId={item.id} title={item.title} category={item.category} />
                  <strong>{item.title}</strong>
                  <span>{item.category} · {item.origin}</span>
                </button>
              ))
            )}
          </div>
        </section>

        <aside className="media-manager__inspector">
          {selected ? (
            <>
              {preview && selected.mimeType.startsWith('image/') ? (
                <img className="media-manager__preview" src={preview} alt={selected.title} />
              ) : null}
              {preview && selected.mimeType.startsWith('video/') ? (
                <video className="media-manager__preview" src={preview} controls />
              ) : null}
              {preview && selected.mimeType.startsWith('audio/') ? (
                <audio className="media-manager__preview-audio" src={preview} controls />
              ) : null}
              {!preview ? <div className="empty">Preview unavailable for this format — use Export or an external tool.</div> : null}
              <h3>{selected.title}</h3>
              <p className="page-sub">{selected.category} · {selected.origin} · {selected.mimeType}</p>
              {selected.width && selected.height ? <p>{selected.width}×{selected.height}</p> : null}
              {selected.generatorTool ? <p>Generator: {selected.generatorTool}</p> : null}
              {selected.prompt ? <p className="media-manager__prompt">{selected.prompt}</p> : null}
              <p>{selected.tags.join(', ') || 'No tags'}</p>
              <div className="media-manager__actions">
                <h4>Actions</h4>
                {actions.length === 0 ? <p className="empty">No actions for this asset.</p> : null}
                {actions.map((action) => (
                  <button
                    key={action.id}
                    type="button"
                    className={`btn${action.available ? '' : ''}`}
                    disabled={busy || !action.available}
                    title={action.reason}
                    onClick={() => void runAction(action.id)}
                  >
                    {action.label}
                    {!action.available ? ' (configure)' : ''}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p className="empty">Select an asset to preview it and run generator actions.</p>
          )}
        </aside>
      </div>
      ) : null}
    </div>
  );
}

function MediaThumb({ assetId, title, category }: { assetId: string; title: string; category: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void window.mmg.mediaManager.readDataUrl(assetId, true).then((result) => {
      if (!cancelled && result.ok && typeof result.dataUrl === 'string' && String(result.mimeType ?? '').startsWith('image/')) {
        setSrc(result.dataUrl);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [assetId]);
  if (src) return <img className="media-manager__thumb" src={src} alt={title} />;
  return <div className="media-manager__thumb media-manager__thumb--empty">{category}</div>;
}
