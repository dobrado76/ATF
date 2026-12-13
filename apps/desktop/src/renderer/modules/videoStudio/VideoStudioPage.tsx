import { useEffect, useMemo, useRef, useState } from 'react';
import { Clapperboard, Pause, Play, Redo2, Save, Scissors, Undo2, Upload } from 'lucide-react';
import { PageTitle } from '../../components/PageTitle';
import { flashStatus } from '../../state/statusBar';

type Clip = {
  id: string;
  assetId: string;
  startMs: number;
  durationMs: number;
  sourceInMs?: number;
  label?: string;
};

type Track = {
  id: string;
  kind: string;
  name: string;
  clips: Clip[];
  locked?: boolean;
};

type Doc = {
  id: string;
  title: string;
  version: number;
  timeline: {
    width?: number;
    height?: number;
    durationMs?: number;
    tracks: Track[];
  };
  sourceAssetIds: string[];
  renderAssetIds: string[];
};

type MediaAsset = { id: string; title: string; category: string; durationMs?: number };

const PX_PER_SEC = 48;

function msToPx(ms: number) {
  return (ms / 1000) * PX_PER_SEC;
}

function formatTimecode(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function VideoStudioPage() {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [doc, setDoc] = useState<Doc | null>(null);
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [playheadMs, setPlayheadMs] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [honesty, setHonesty] = useState('');
  const [renderReady, setRenderReady] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const selected = useMemo(() => {
    if (!doc || !selectedClipId) return null;
    for (const track of doc.timeline.tracks) {
      const clip = track.clips.find((c) => c.id === selectedClipId);
      if (clip) return { track, clip };
    }
    return null;
  }, [doc, selectedClipId]);

  const previewUrl = selected ? `mmg-media://asset/${encodeURIComponent(selected.clip.assetId)}` : '';

  async function reloadList() {
    const listed = await window.mmg.videoStudio.listProjects({ limit: 40 });
    if (listed.ok) setDocs((listed.documents as Doc[]) ?? []);
  }

  useEffect(() => {
    void (async () => {
      const [caps, media] = await Promise.all([
        window.mmg.videoStudio.capabilities(),
        window.mmg.mediaManager.list({ limit: 100 }),
      ]);
      if (caps.ok) {
        setHonesty(String(caps.honesty ?? ''));
        setRenderReady(Boolean(caps.renderReady));
      }
      if (media.ok) {
        setAssets(((media.assets as MediaAsset[]) ?? []).filter((a) =>
          a.category === 'video' || a.category === 'audio' || a.category === 'image'));
      }
      await reloadList();
    })();
  }, []);

  useEffect(() => {
    if (!playing) return undefined;
    const timer = window.setInterval(() => {
      setPlayheadMs((ms) => {
        const max = doc?.timeline.durationMs ?? 0;
        const next = ms + 100;
        if (next >= max) {
          setPlaying(false);
          return max;
        }
        return next;
      });
    }, 100);
    return () => window.clearInterval(timer);
  }, [playing, doc?.timeline.durationMs]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !selected) return;
    const local = playheadMs - selected.clip.startMs + (selected.clip.sourceInMs ?? 0);
    if (Math.abs(el.currentTime * 1000 - local) > 250) {
      el.currentTime = Math.max(0, local / 1000);
    }
  }, [playheadMs, selected]);

  async function openDoc(id: string) {
    const got = await window.mmg.videoStudio.getProject(id);
    if (!got.ok) {
      flashStatus(String(got.message ?? 'Could not open project.'), 'error');
      return;
    }
    setDoc(got.document as Doc);
    setSelectedClipId(null);
    setPlayheadMs(0);
  }

  async function createProject() {
    setBusy(true);
    try {
      const created = await window.mmg.videoStudio.createProject({
        title: 'Untitled video',
        assetIds: [],
      });
      if (!created.ok) {
        flashStatus(String(created.message ?? 'Create failed.'), 'error');
        return;
      }
      setDoc(created.document as Doc);
      await reloadList();
      flashStatus('Video project created.', 'success');
    } finally {
      setBusy(false);
    }
  }

  async function apply(command: Record<string, unknown>) {
    if (!doc) return;
    setBusy(true);
    try {
      const result = await window.mmg.videoStudio.applyCommand(doc.id, command);
      if (!result.ok) {
        flashStatus(String(result.message ?? 'Edit rejected.'), 'warning');
        return;
      }
      setDoc(result.document as Doc);
    } finally {
      setBusy(false);
    }
  }

  async function addAsset(asset: MediaAsset) {
    if (!doc) return;
    const videoTrack = doc.timeline.tracks.find((t) => t.kind === 'video') ?? doc.timeline.tracks[0];
    if (!videoTrack) return;
    const startMs = doc.timeline.durationMs ?? 0;
    const durationMs = asset.durationMs && asset.durationMs > 0 ? asset.durationMs : 5000;
    await apply({
      type: 'add_clip',
      trackId: videoTrack.id,
      assetId: asset.id,
      startMs,
      durationMs,
      label: asset.title,
    });
  }

  async function trimSelected(deltaMs: number) {
    if (!selected) return;
    await apply({
      type: 'trim_clip',
      trackId: selected.track.id,
      clipId: selected.clip.id,
      durationMs: Math.max(200, selected.clip.durationMs + deltaMs),
    });
  }

  async function splitSelected() {
    if (!selected) return;
    await apply({
      type: 'split_clip',
      trackId: selected.track.id,
      clipId: selected.clip.id,
      atTimelineMs: playheadMs,
    });
  }

  async function moveSelected(deltaMs: number) {
    if (!selected) return;
    await apply({
      type: 'move_clip',
      trackId: selected.track.id,
      clipId: selected.clip.id,
      startMs: Math.max(0, selected.clip.startMs + deltaMs),
    });
  }

  async function undo() {
    if (!doc) return;
    const result = await window.mmg.videoStudio.undo(doc.id);
    if (result.ok) setDoc(result.document as Doc);
    else flashStatus(String(result.message ?? 'Nothing to undo.'), 'warning');
  }

  async function redo() {
    if (!doc) return;
    const result = await window.mmg.videoStudio.redo(doc.id);
    if (result.ok) setDoc(result.document as Doc);
    else flashStatus(String(result.message ?? 'Nothing to redo.'), 'warning');
  }

  async function render() {
    if (!doc) return;
    setBusy(true);
    try {
      const result = await window.mmg.videoStudio.render(doc.id);
      if (!result.ok) {
        flashStatus(String(result.message ?? 'Render failed.'), 'error');
        return;
      }
      setDoc(result.document as Doc);
      flashStatus('Render registered in Media Manager (publication still requires approval).', 'success');
    } finally {
      setBusy(false);
    }
  }

  const durationMs = doc?.timeline.durationMs ?? 0;

  return (
    <div className="video-studio">
      <PageTitle hint="Milestone 1: real multitrack edit, save/reopen, and FFmpeg export when installed. Generation and Shorts pipelines come later.">
        Video Studio
      </PageTitle>
      <div className="video-studio__layout">
        <aside className="video-studio__sidebar">
          <button type="button" className="btn primary" disabled={busy} onClick={() => void createProject()}>
            <Clapperboard size={14} aria-hidden /> New project
          </button>
          <div className="video-studio__nav-label">Projects</div>
          {docs.length === 0 ? <p className="empty">No video projects yet.</p> : null}
          {docs.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`video-studio__nav-btn${doc?.id === item.id ? ' active' : ''}`}
              onClick={() => void openDoc(item.id)}
            >
              {item.title}
              <span>v{item.version}</span>
            </button>
          ))}
          <div className="video-studio__nav-label">Media library</div>
          <div className="video-studio__assets">
            {assets.slice(0, 40).map((asset) => (
              <button
                key={asset.id}
                type="button"
                className="video-studio__asset"
                disabled={!doc || busy}
                onClick={() => void addAsset(asset)}
                title="Add to timeline"
              >
                {asset.title}
                <span>{asset.category}</span>
              </button>
            ))}
          </div>
        </aside>

        <section className="video-studio__main">
          {!doc ? (
            <p className="empty">Create or open a project to edit a real timeline.</p>
          ) : (
            <>
              <div className="video-studio__toolbar">
                <strong>{doc.title}</strong>
                <span>v{doc.version}</span>
                <button type="button" className="btn" disabled={busy} onClick={() => void undo()}><Undo2 size={14} /> Undo</button>
                <button type="button" className="btn" disabled={busy} onClick={() => void redo()}><Redo2 size={14} /> Redo</button>
                <button type="button" className="btn" disabled={busy || !selected} onClick={() => void splitSelected()}><Scissors size={14} /> Split</button>
                <button type="button" className="btn" disabled={busy || !selected} onClick={() => void trimSelected(-500)}>Trim −0.5s</button>
                <button type="button" className="btn" disabled={busy || !selected} onClick={() => void trimSelected(500)}>Trim +0.5s</button>
                <button type="button" className="btn" disabled={busy || !selected} onClick={() => void moveSelected(-500)}>← 0.5s</button>
                <button type="button" className="btn" disabled={busy || !selected} onClick={() => void moveSelected(500)}>0.5s →</button>
                <button type="button" className="btn" disabled={busy} onClick={() => flashStatus('Projects autosave on every edit.', 'success')}>
                  <Save size={14} /> Saved
                </button>
                <button type="button" className="btn primary" disabled={busy || !renderReady} onClick={() => void render()}>
                  <Upload size={14} /> {renderReady ? 'Render MP4' : 'FFmpeg required'}
                </button>
              </div>

              <div className="video-studio__monitor">
                {previewUrl ? (
                  <video
                    ref={videoRef}
                    className="video-studio__preview"
                    src={previewUrl}
                    controls={false}
                    muted={!playing}
                  />
                ) : (
                  <div className="video-studio__preview video-studio__preview--empty">Select a clip</div>
                )}
                <div className="video-studio__transport">
                  <button type="button" className="btn" onClick={() => setPlaying((p) => !p)}>
                    {playing ? <Pause size={14} /> : <Play size={14} />}
                    {playing ? 'Pause' : 'Play'}
                  </button>
                  <span>{formatTimecode(playheadMs)} / {formatTimecode(durationMs)}</span>
                </div>
              </div>

              <div className="video-studio__timeline" role="region" aria-label="Timeline">
                <div
                  className="video-studio__playhead"
                  style={{ left: `${msToPx(playheadMs) + 120}px` }}
                />
                <div className="video-studio__ruler" style={{ width: msToPx(Math.max(durationMs, 10_000)) + 120 }}>
                  {Array.from({ length: Math.ceil(Math.max(durationMs, 10_000) / 1000) + 1 }, (_, i) => (
                    <span key={i} style={{ left: msToPx(i * 1000) + 120 }}>{formatTimecode(i * 1000)}</span>
                  ))}
                </div>
                {doc.timeline.tracks.map((track) => (
                  <div key={track.id} className="video-studio__track">
                    <div className="video-studio__track-label">{track.name}<small>{track.kind}</small></div>
                    <div
                      className="video-studio__track-lane"
                      style={{ width: msToPx(Math.max(durationMs, 10_000)) }}
                      onClick={(event) => {
                        const rect = (event.currentTarget as HTMLDivElement).getBoundingClientRect();
                        const x = event.clientX - rect.left;
                        setPlayheadMs(Math.max(0, Math.round((x / PX_PER_SEC) * 1000)));
                      }}
                    >
                      {track.clips.map((clip) => (
                        <button
                          key={clip.id}
                          type="button"
                          className={`video-studio__clip${selectedClipId === clip.id ? ' active' : ''}`}
                          style={{ left: msToPx(clip.startMs), width: Math.max(8, msToPx(clip.durationMs)) }}
                          onClick={(event) => {
                            event.stopPropagation();
                            setSelectedClipId(clip.id);
                            setPlayheadMs(clip.startMs);
                          }}
                        >
                          {clip.label || clip.assetId}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
