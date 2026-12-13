import { useEffect, useState } from 'react';
import { Camera, ImagePlus, Send, X } from 'lucide-react';
import { flashStatus } from '../../state/statusBar';

type AttachmentRow = {
  assetId: string;
  order: number;
  label?: string;
  asset: { id: string; title: string } | null;
};

export function ScreenshotComposerPage() {
  const [prompt, setPrompt] = useState('');
  const [attachments, setAttachments] = useState<AttachmentRow[]>([]);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<'region' | 'window' | 'screen' | 'all_monitors'>('region');

  async function reload() {
    const result = await window.mmg.screenshots.getDraft();
    if (!result.ok) return;
    const draft = result.draft as { prompt?: string } | null;
    const assets = (result.assets as AttachmentRow[] | undefined) ?? [];
    setPrompt(draft?.prompt ?? '');
    setAttachments(assets);
    const next: Record<string, string> = {};
    await Promise.all(assets.map(async (item) => {
      const img = await window.mmg.screenshots.readDataUrl(item.assetId, true);
      if (img.ok && typeof img.dataUrl === 'string') next[item.assetId] = img.dataUrl;
    }));
    setThumbs(next);
  }

  useEffect(() => {
    void reload();
    return window.mmg.screenshots.onDraftChanged(() => {
      void reload();
    });
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void window.mmg.screenshots.updatePrompt(prompt);
    }, 250);
    return () => clearTimeout(timer);
  }, [prompt]);

  async function send() {
    setBusy(true);
    try {
      const result = await window.mmg.screenshots.send();
      if (!result.ok) {
        flashStatus(String(result.message ?? 'Send failed.'), 'error');
        return;
      }
      flashStatus(String(result.message ?? 'Sent to Cosner.'), 'success');
      window.close();
    } finally {
      setBusy(false);
    }
  }

  async function dismiss() {
    await window.mmg.screenshots.dismiss();
    window.close();
  }

  async function discard() {
    if (!window.confirm('Discard this screenshot draft? Screenshots stay in the library.')) return;
    await window.mmg.screenshots.discard();
    window.close();
  }

  return (
    <div className="screenshot-composer">
      <header className="screenshot-composer__header">
        <div className="screenshot-composer__title">
          <Camera size={16} aria-hidden />
          <strong>Screenshot → Cosner</strong>
          <span className="screenshot-composer__pill">Compose message</span>
        </div>
        <div className="screenshot-composer__count">
          <ImagePlus size={14} aria-hidden />
          {attachments.length} screenshot{attachments.length === 1 ? '' : 's'}
        </div>
      </header>

      <div className="screenshot-composer__modes" role="group" aria-label="Capture mode">
        {([
          ['region', 'Region'],
          ['window', 'Window'],
          ['screen', 'Screen'],
          ['all_monitors', 'All monitors'],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`btn${mode === id ? ' primary' : ''}`}
            onClick={() => setMode(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="screenshot-composer__shots">
        {attachments.map((item, index) => (
          <div key={item.assetId} className="screenshot-composer__shot">
            {thumbs[item.assetId] ? (
              <img src={thumbs[item.assetId]} alt={item.asset?.title ?? `Shot ${index + 1}`} />
            ) : (
              <div className="screenshot-composer__shot-fallback">Shot {index + 1}</div>
            )}
            <div className="screenshot-composer__shot-meta">
              <span>{item.label || item.asset?.title || `Shot ${index + 1}`}</span>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Remove shot ${index + 1}`}
                onClick={() => void window.mmg.screenshots.removeAttachment(item.assetId).then(reload)}
              >
                <X size={14} />
              </button>
            </div>
          </div>
        ))}
        <button
          type="button"
          className="screenshot-composer__add"
          disabled={busy}
          onClick={() => void window.mmg.screenshots.capture(mode).then(reload)}
        >
          <span>+</span>
          Add capture
        </button>
      </div>

      <textarea
        className="screenshot-composer__prompt"
        value={prompt}
        onChange={(event) => setPrompt(event.target.value)}
        placeholder="Review these screens and identify what needs fixing."
        rows={5}
        onKeyDown={(event) => {
          if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
            event.preventDefault();
            void send();
          }
          if (event.key === 'Escape') {
            event.preventDefault();
            void dismiss();
          }
        }}
      />

      <footer className="screenshot-composer__footer">
        <p className="screenshot-composer__hint">Closing preserves the draft.</p>
        <div className="screenshot-composer__actions">
          <button type="button" className="btn" onClick={() => void discard()} disabled={busy}>Discard draft</button>
          <button type="button" className="btn" onClick={() => void dismiss()} disabled={busy}>Dismiss</button>
          <button type="button" className="btn primary" onClick={() => void send()} disabled={busy}>
            <Send size={14} aria-hidden />
            Send to Cosner
          </button>
        </div>
      </footer>
    </div>
  );
}
