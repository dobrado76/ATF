import { useEffect, useMemo, useState } from 'react';
import { Film, Image as ImageIcon, Maximize2, Music, Sparkles, X } from 'lucide-react';
import { ModalBackdrop } from './ModalBackdrop';

export type StructuredMediaAssetRef = {
  mediaManagerAssetId?: string;
  assetId?: string;
  id?: string;
  relativePath?: string;
  title?: string;
  model?: string;
  size?: string;
};

export type ExtractedMediaRef = {
  /** Key passed to window.mmg.mediaManager.get / readDataUrl */
  lookupKey: string;
  kind: 'id' | 'path';
  raw: string;
  title?: string;
  model?: string;
  size?: string;
  relativePath?: string;
};

export type MediaAssetSummary = {
  id: string;
  title: string;
  category?: string;
  origin?: string;
  mimeType: string;
  relativePath: string;
  width?: number;
  height?: number;
  durationMs?: number;
  generatorTool?: string;
  prompt?: string;
  tags?: string[];
};

const MEDIA_ASSET_PREFIX_RE = /\bmedia-asset:([A-Za-z0-9_-]+)\b/gi;
const MMA_ID_RE = /\b(MMA_[A-Za-z0-9_-]+)\b/g;
const MASSET_ID_RE = /\b(MASSET_[A-Za-z0-9_-]+)\b/g;
const MEDIA_PATH_RE = /\b(media\/[A-Za-z0-9_./-]+\.(?:png|jpe?g|webp|gif|mp4|webm|mov|mp3|wav|ogg|m4a))\b/gi;

function canonicalAliasKeys(value: string): string[] {
  const clean = value.trim().replaceAll('\\', '/');
  if (!clean) return [];
  const keys = new Set<string>([clean.toLowerCase()]);
  const stripped = clean.replace(/^media-asset:/i, '');
  keys.add(stripped.toLowerCase());
  if (/^MMA_MASSET_/i.test(stripped)) {
    keys.add(stripped.slice(4).toLowerCase());
  } else if (/^MASSET_/i.test(stripped)) {
    keys.add(`mma_${stripped}`.toLowerCase());
  }
  return [...keys];
}

function parseDetailMediaAssets(detail?: string): StructuredMediaAssetRef[] {
  if (!detail) return [];
  try {
    const parsed = JSON.parse(detail) as { mediaAssets?: unknown };
    if (!Array.isArray(parsed?.mediaAssets)) return [];
    return parsed.mediaAssets.filter((item): item is StructuredMediaAssetRef => Boolean(item && typeof item === 'object'));
  } catch {
    return [];
  }
}

function extractFromString(rawText: string): ExtractedMediaRef[] {
  const normalized = rawText.replaceAll('\\', '/');
  const found: ExtractedMediaRef[] = [];

  for (const match of normalized.matchAll(MMA_ID_RE)) {
    const id = match[1];
    if (id) found.push({ lookupKey: id, kind: 'id', raw: id });
  }
  for (const match of normalized.matchAll(MEDIA_ASSET_PREFIX_RE)) {
    const id = match[1];
    if (id) found.push({ lookupKey: id, kind: 'id', raw: match[0] });
  }
  for (const match of normalized.matchAll(MASSET_ID_RE)) {
    const id = match[1];
    if (id) found.push({ lookupKey: id, kind: 'id', raw: id });
  }
  for (const match of normalized.matchAll(MEDIA_PATH_RE)) {
    const rel = match[1];
    if (rel) found.push({ lookupKey: rel, kind: 'path', raw: rel, relativePath: rel });
  }
  return found;
}

/**
 * Pure helper that detects Media Manager asset references (`MMA_*`, `MASSET_*`,
 * `media-asset:<id>`, or `media/.../*.png|jpg|jpeg|webp|gif|mp4|webm|mov|mp3|wav|ogg|m4a`)
 * from task `outputRefs`, `evidence`, assistant message text, or structured `detail` JSON.
 */
export function extractMediaAssetRefs(input: {
  outputRefs?: readonly string[];
  evidence?: ReadonlyArray<{ kind?: string; ref?: string; note?: string }>;
  text?: string;
  detail?: string;
  mediaAssets?: ReadonlyArray<StructuredMediaAssetRef>;
}): ExtractedMediaRef[] {
  const results: ExtractedMediaRef[] = [];
  const seenAliases = new Set<string>();

  const registerAliases = (values: Array<string | undefined>) => {
    for (const val of values) {
      if (!val) continue;
      for (const alias of canonicalAliasKeys(val)) {
        seenAliases.add(alias);
      }
    }
  };

  const isSeen = (value: string): boolean => canonicalAliasKeys(value).some((alias) => seenAliases.has(alias));

  const structured: StructuredMediaAssetRef[] = [
    ...(input.mediaAssets ?? []),
    ...parseDetailMediaAssets(input.detail),
  ];

  for (const item of structured) {
    const primary = (item.mediaManagerAssetId || item.assetId || item.id || item.relativePath || '').trim();
    if (!primary) continue;
    const rel = item.relativePath?.trim().replaceAll('\\', '/');
    if (isSeen(primary) || (rel && isSeen(rel))) continue;
    const kind: 'id' | 'path' = primary.includes('/') ? 'path' : 'id';
    results.push({
      lookupKey: primary,
      kind,
      raw: primary,
      ...(item.title ? { title: item.title } : {}),
      ...(item.model ? { model: item.model } : {}),
      ...(item.size ? { size: item.size } : {}),
      ...(rel ? { relativePath: rel } : {}),
    });
    registerAliases([item.mediaManagerAssetId, item.assetId, item.id, rel]);
  }

  const textSources: string[] = [];
  if (input.outputRefs?.length) textSources.push(...input.outputRefs);
  if (input.evidence?.length) {
    for (const ev of input.evidence) {
      if (ev.ref) textSources.push(ev.ref);
      if (ev.note) textSources.push(ev.note);
    }
  }
  if (input.text) textSources.push(input.text);

  // Collect ID refs first so MMA_/MASSET_ take precedence over bare paths when deduplicating.
  const allCandidates = textSources.flatMap((src) => extractFromString(src));
  const idCandidates = allCandidates.filter((c) => c.kind === 'id');
  const pathCandidates = allCandidates.filter((c) => c.kind === 'path');

  for (const candidate of [...idCandidates, ...pathCandidates]) {
    if (isSeen(candidate.lookupKey)) continue;
    results.push(candidate);
    registerAliases([candidate.lookupKey, candidate.raw, candidate.relativePath]);
  }

  return results;
}

type ResolvedGalleryItem = {
  key: string;
  assetId: string;
  title: string;
  mimeType: string;
  relativePath?: string;
  width?: number;
  height?: number;
  origin?: string;
  model?: string;
  thumbUrl: string;
};

function mediaKindFor(mimeType: string, pathHint?: string): 'image' | 'video' | 'audio' | 'other' {
  const mime = mimeType.toLowerCase();
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  const ext = (pathHint ?? '').toLowerCase();
  if (/\.(png|jpe?g|webp|gif)$/.test(ext)) return 'image';
  if (/\.(mp4|webm|mov)$/.test(ext)) return 'video';
  if (/\.(mp3|wav|ogg|m4a)$/.test(ext)) return 'audio';
  return 'other';
}

export function InlineMediaAssetGallery({
  outputRefs,
  evidence,
  text,
  detail,
  mediaAssets,
  compact = false,
  heading,
  testId = 'inline-media-gallery',
}: {
  outputRefs?: readonly string[];
  evidence?: ReadonlyArray<{ kind?: string; ref?: string; note?: string }>;
  text?: string;
  detail?: string;
  mediaAssets?: ReadonlyArray<StructuredMediaAssetRef>;
  compact?: boolean;
  heading?: string;
  testId?: string;
}) {
  const refs = useMemo(
    () => extractMediaAssetRefs({ outputRefs, evidence, text, detail, mediaAssets }),
    [outputRefs, evidence, text, detail, mediaAssets],
  );
  const refsSignature = useMemo(
    () => refs.map((r) => `${r.lookupKey}|${r.relativePath ?? ''}`).join(';;'),
    [refs],
  );

  const [items, setItems] = useState<ResolvedGalleryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [lightboxItem, setLightboxItem] = useState<ResolvedGalleryItem | null>(null);
  const [fullDataUrl, setFullDataUrl] = useState<string | null>(null);
  const [loadingFull, setLoadingFull] = useState(false);

  useEffect(() => {
    if (!refs.length) {
      setItems([]);
      return;
    }
    const mm = window.mmg?.mediaManager;
    if (!mm?.readDataUrl) return;
    let cancelled = false;
    setLoading(true);
    void (async () => {
      const resolved: ResolvedGalleryItem[] = [];
      const seenCanonicalIds = new Set<string>();
      for (const ref of refs) {
        try {
          const metaRes = mm.get ? await mm.get(ref.lookupKey) : { ok: false };
          const asset = metaRes?.ok ? (metaRes.asset as MediaAssetSummary | undefined) : undefined;
          const canonicalId = asset?.id ?? ref.lookupKey;
          if (seenCanonicalIds.has(canonicalId)) continue;
          const mimeHint = asset?.mimeType ?? '';
          const kind = mediaKindFor(mimeHint, asset?.relativePath ?? ref.relativePath ?? ref.lookupKey);
          const wantThumb = kind === 'image';
          const dataRes = await mm.readDataUrl(canonicalId, wantThumb);
          if (!dataRes?.ok || typeof dataRes.dataUrl !== 'string') continue;
          const resolvedMime = typeof dataRes.mimeType === 'string' && dataRes.mimeType
            ? dataRes.mimeType
            : (mimeHint || 'application/octet-stream');
          seenCanonicalIds.add(canonicalId);
          resolved.push({
            key: canonicalId,
            assetId: canonicalId,
            title: asset?.title || ref.title || (asset?.relativePath ?? ref.relativePath ?? ref.lookupKey).split('/').pop() || canonicalId,
            mimeType: resolvedMime,
            relativePath: asset?.relativePath ?? ref.relativePath,
            width: asset?.width,
            height: asset?.height,
            origin: asset?.origin,
            model: asset?.generatorTool || ref.model,
            thumbUrl: dataRes.dataUrl,
          });
        } catch {
          // Skip unresolvable references silently.
        }
      }
      if (!cancelled) {
        setItems(resolved);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refsSignature]);

  useEffect(() => {
    if (!lightboxItem) {
      setFullDataUrl(null);
      setLoadingFull(false);
      return;
    }
    const mm = window.mmg?.mediaManager;
    if (!mm?.readDataUrl) {
      setFullDataUrl(lightboxItem.thumbUrl);
      return;
    }
    let cancelled = false;
    setLoadingFull(true);
    setFullDataUrl(null);
    void mm.readDataUrl(lightboxItem.assetId, false)
      .then((res) => {
        if (cancelled) return;
        if (res?.ok && typeof res.dataUrl === 'string') {
          setFullDataUrl(res.dataUrl);
        } else {
          setFullDataUrl(lightboxItem.thumbUrl);
        }
      })
      .catch(() => {
        if (!cancelled) setFullDataUrl(lightboxItem.thumbUrl);
      })
      .finally(() => {
        if (!cancelled) setLoadingFull(false);
      });
    return () => {
      cancelled = true;
    };
  }, [lightboxItem]);

  if (!refs.length || (!loading && !items.length)) return null;

  return (
    <div
      className={`inline-media-gallery${compact ? ' is-compact' : ''}`}
      data-testid={testId}
    >
      {heading ? (
        <div className="inline-media-gallery-head">
          <Sparkles size={13} aria-hidden />
          <span>{heading}</span>
        </div>
      ) : null}

      {loading && !items.length ? (
        <div className="inline-media-loading">Loading media preview…</div>
      ) : (
        <div className="inline-media-grid">
          {items.map((item) => {
            const kind = mediaKindFor(item.mimeType, item.relativePath);
            if (kind === 'video') {
              return (
                <div key={item.key} className="inline-media-card is-av" data-testid="inline-media-card">
                  <video className="inline-media-video" controls preload="metadata" src={item.thumbUrl} />
                  <div className="inline-media-meta">
                    <span className="inline-media-title" title={item.title}>
                      <Film size={12} aria-hidden /> {item.title}
                    </span>
                    {item.model || item.origin ? (
                      <span className="kf-badge">{item.model || item.origin}</span>
                    ) : null}
                  </div>
                </div>
              );
            }
            if (kind === 'audio') {
              return (
                <div key={item.key} className="inline-media-card is-av" data-testid="inline-media-card">
                  <div className="inline-media-audio-wrap">
                    <Music size={16} aria-hidden />
                    <audio className="inline-media-audio" controls src={item.thumbUrl} />
                  </div>
                  <div className="inline-media-meta">
                    <span className="inline-media-title" title={item.title}>{item.title}</span>
                    {item.model || item.origin ? (
                      <span className="kf-badge">{item.model || item.origin}</span>
                    ) : null}
                  </div>
                </div>
              );
            }
            return (
              <button
                key={item.key}
                type="button"
                className="inline-media-card is-image"
                data-testid="inline-media-card"
                title={`Inspect ${item.title} at full resolution`}
                onClick={() => setLightboxItem(item)}
              >
                <div className="inline-media-thumb-wrap">
                  <img
                    className="inline-media-thumb"
                    src={item.thumbUrl}
                    alt={item.title}
                    loading="lazy"
                  />
                  <span className="inline-media-zoom-hint" aria-hidden>
                    <Maximize2 size={12} />
                  </span>
                </div>
                <div className="inline-media-meta">
                  <span className="inline-media-title" title={item.title}>
                    <ImageIcon size={12} aria-hidden /> {item.title}
                  </span>
                  <span className="inline-media-badges">
                    {item.width && item.height ? (
                      <span className="kf-badge">{item.width}×{item.height}</span>
                    ) : null}
                    {item.model || item.origin ? (
                      <span className="kf-badge is-ok">{item.model || item.origin}</span>
                    ) : null}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {lightboxItem ? (
        <ModalBackdrop
          onClose={() => setLightboxItem(null)}
          ignoreDismissMs={220}
        >
          <div
            className="modal-dialog inline-media-lightbox"
            role="dialog"
            aria-modal="true"
            aria-label={lightboxItem.title}
            data-testid="inline-media-lightbox"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="inline-media-lightbox-head">
              <div className="inline-media-lightbox-title-wrap">
                <h3 className="inline-media-lightbox-title">{lightboxItem.title}</h3>
                <div className="kf-meta-strip">
                  {lightboxItem.width && lightboxItem.height ? (
                    <span className="kf-badge">{lightboxItem.width}×{lightboxItem.height}</span>
                  ) : null}
                  {lightboxItem.model ? (
                    <span className="kf-badge is-ok">{lightboxItem.model}</span>
                  ) : null}
                  {lightboxItem.origin ? (
                    <span className="kf-badge">{lightboxItem.origin}</span>
                  ) : null}
                </div>
              </div>
              <button
                type="button"
                className="kf-icon-btn"
                title="Close preview"
                aria-label="Close preview"
                data-testid="inline-media-lightbox-close"
                onClick={() => setLightboxItem(null)}
              >
                <X size={16} />
              </button>
            </header>

            <div className="inline-media-lightbox-stage">
              {loadingFull && !fullDataUrl ? (
                <div className="inline-media-loading">Loading full-resolution image…</div>
              ) : (
                <img
                  className="inline-media-lightbox-img"
                  src={fullDataUrl || lightboxItem.thumbUrl}
                  alt={lightboxItem.title}
                />
              )}
            </div>

            {lightboxItem.relativePath ? (
              <footer className="inline-media-lightbox-foot">
                <code className="inline-media-path">{lightboxItem.relativePath}</code>
              </footer>
            ) : null}
          </div>
        </ModalBackdrop>
      ) : null}
    </div>
  );
}
