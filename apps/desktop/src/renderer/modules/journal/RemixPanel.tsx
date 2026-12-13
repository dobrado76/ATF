import { useEffect, useRef, useState } from 'react';
import type { JournalRemix, JournalRemixStatus } from '@mmg/domain/journal/record';
import { mediumStoryFromUrl } from '@mmg/domain/journal/mediumPost';
import { channelTransport } from '@mmg/domain/journal/remixTransport';
import type { IntegrationChannel, JournalMediaItemDto } from '../../../shared/contracts';
import { DEFAULT_JOURNAL_VIEW } from '../../hooks/usePersistedView';
import { flashStatus } from '../../state/statusBar';
import { JournalMarkdownPane } from './JournalMarkdownPane';
import type { MarkdownEditorHandle, MarkdownSelection } from './MarkdownSourceEditor';
import { beginSplitDrag, clampSplit, Splitter } from './journalSplit';

const STATUSES: JournalRemixStatus[] = ['draft', 'rewriting', 'ready', 'queued', 'sent'];

const STATUS_LABEL: Record<JournalRemixStatus, string> = {
  draft: 'Draft',
  rewriting: 'Rewriting',
  ready: 'Ready',
  queued: 'Queued',
  sent: 'Sent',
};

type Parent = {
  title: string;
  description: string;
  markdown: string;
  permalink: string;
  tags: string[];
};

export function RemixPanel({
  parent,
  remixes,
  targets,
  dark,
  editorMode,
  sourcePercent,
  fieldsPercent,
  onEditorMode,
  onSourcePercent,
  onFieldsPercent,
  onChange,
  onSave,
  onOpenPermalink,
  onOpenExternal,
  onUploadImage,
  mediaItems,
  mediaBusy,
  mediaMessage,
  onLoadMedia,
  onSyncMedia,
}: {
  parent: Parent;
  remixes: JournalRemix[];
  targets: IntegrationChannel[];
  dark: boolean;
  editorMode: 'source' | 'split' | 'preview';
  sourcePercent: number;
  fieldsPercent: number;
  onEditorMode(mode: 'source' | 'split' | 'preview'): void;
  onSourcePercent(percent: number): void;
  onFieldsPercent(percent: number): void;
  onChange(next: JournalRemix[]): void;
  onSave(next?: JournalRemix[]): void;
  onOpenPermalink(): void;
  onOpenExternal(url: string): void;
  onUploadImage(file: File): Promise<{ publicUrl: string; fileName: string } | null>;
  mediaItems?: JournalMediaItemDto[];
  mediaBusy?: boolean;
  mediaMessage?: string;
  onLoadMedia?(): void;
  onSyncMedia?(): void;
}) {
  const [targetId, setTargetId] = useState(targets[0]?.id ?? '');
  const [selectedId, setSelectedId] = useState<string | null>(remixes[0]?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [instruction, setInstruction] = useState('');
  const [mediumUrl, setMediumUrl] = useState('');
  const [passage, setPassage] = useState<MarkdownSelection | null>(null);
  const editorRef = useRef<MarkdownEditorHandle>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const fieldsRef = useRef(fieldsPercent);
  const [dragFields, setDragFields] = useState<number | null>(null);
  const shownFields = clampSplit(dragFields ?? fieldsPercent, 16, 46, DEFAULT_JOURNAL_VIEW.fieldsPercent);
  fieldsRef.current = shownFields;
  const selected = remixes.find((remix) => remix.id === selectedId) ?? null;
  const selectedChannel = selected ? targets.find((target) => target.id === selected.target) : undefined;
  const selectedTransport = selectedChannel ? channelTransport(selectedChannel) : null;

  useEffect(() => {
    if (!targetId && targets[0]) setTargetId(targets[0].id);
  }, [targetId, targets]);

  const selectedDeliveryUrl = remixes.find((remix) => remix.id === selectedId)?.delivery?.url ?? '';
  useEffect(() => {
    setPassage(null);
    setMediumUrl(selectedDeliveryUrl);
  }, [selectedId, selectedDeliveryUrl]);

  const openMediumImport = async () => {
    const permalink = parent.permalink.trim();
    if (!/^https:\/\//i.test(permalink)) {
      flashStatus('Publish the website article first. Medium imports that public permalink.', 'warning');
      return;
    }
    let copied = false;
    try {
      await navigator.clipboard.writeText(permalink);
      copied = true;
    } catch {
      copied = false;
    }
    onOpenExternal('https://medium.com/p/import');
    flashStatus(
      copied
        ? 'Website permalink copied. Paste it into Medium’s import page.'
        : 'Medium’s import page is open. Copy the permalink from the article header and paste it there.',
      copied ? 'success' : 'warning',
    );
  };

  const saveMediumUrl = async () => {
    if (!selected || selected.target !== 'medium') return;
    const story = mediumStoryFromUrl(mediumUrl);
    if (!story) {
      flashStatus('Paste the Medium story URL, starting with https://medium.com/.', 'warning');
      return;
    }
    const now = new Date().toISOString();
    const nextRemix: JournalRemix = {
      ...selected,
      status: 'sent',
      updatedAt: now,
      delivery: { channel: 'medium', postId: story.postId, url: story.url, visibility: 'public', at: now },
    };
    const next = remixes.map((item) => (item.id === nextRemix.id ? nextRemix : item));
    onChange(next);
    await onSave(next);
    flashStatus('Medium story recorded.', 'success');
  };

  const sendMedium = async () => {
    if (!selected || selected.target !== 'medium' || !selected.markdown.trim()) return;
    if (!window.confirm('Create a Medium draft from this remix? It stays a draft on Medium until you publish it there.')) return;
    setSending(true);
    setNotice(null);
    try {
      const result = await window.mmg.journal.publishMedium({
        title: selected.title,
        markdown: selected.markdown,
        canonicalUrl: parent.permalink,
        tags: parent.tags,
      });
      if (!result.ok) {
        setNotice(result.message);
        flashStatus(result.message, 'warning');
        return;
      }
      const now = new Date().toISOString();
      const nextRemix: JournalRemix = {
        ...selected,
        status: 'sent',
        updatedAt: now,
        delivery: { channel: 'medium', postId: result.postId, url: result.url, visibility: 'draft', at: now },
      };
      const next = remixes.map((item) => (item.id === nextRemix.id ? nextRemix : item));
      onChange(next);
      await onSave(next);
      flashStatus('Medium draft created.', 'success');
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setNotice(message);
      flashStatus(message, 'error');
    } finally {
      setSending(false);
    }
  };

  const add = () => {
    const target = targets.find((item) => item.id === targetId);
    if (!target) return;
    const now = new Date().toISOString();
    const remix: JournalRemix = {
      id: crypto.randomUUID(),
      target: target.id,
      title: parent.title,
      description: parent.description,
      markdown: parent.markdown,
      status: 'draft',
      createdAt: now,
      updatedAt: now,
    };
    onChange([...remixes, remix]);
    setSelectedId(remix.id);
  };

  const update = (remix: JournalRemix) => {
    onChange(remixes.map((item) => (item.id === remix.id ? { ...remix, updatedAt: new Date().toISOString() } : item)));
  };

  const rewrite = async () => {
    const target = targets.find((item) => item.id === (selected?.target ?? targetId));
    const sourceMarkdown = selected?.markdown.trim() ? selected.markdown : parent.markdown;
    const range = editorRef.current?.selection() ?? null;
    if (!target || !`${parent.markdown}${sourceMarkdown}`.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await window.mmg.journal.rewriteRemix({
        targetId: target.id,
        targetLabel: target.label,
        permalink: parent.permalink,
        notes: selected?.notes,
        instruction: instruction.trim() || undefined,
        selection: range?.text,
        parent: { title: parent.title, description: parent.description, markdown: parent.markdown },
        current: {
          title: selected?.title || parent.title,
          description: selected?.description || parent.description,
          markdown: sourceMarkdown,
        },
      });
      if (!result.ok) {
        setNotice(result.message);
        flashStatus(result.message, 'warning');
        return;
      }
      const spliced = range ? replaceSelection(sourceMarkdown, range, result.markdown) : result.markdown;
      if (spliced == null) {
        setNotice('The selection changed before the rewrite finished.');
        flashStatus('The selection changed before the rewrite finished.', 'warning');
        return;
      }
      const now = new Date().toISOString();
      const next: JournalRemix = selected
        ? {
            ...selected,
            title: range ? selected.title : result.title,
            description: range ? selected.description : result.description,
            markdown: spliced,
            status: 'draft',
            updatedAt: now,
          }
        : {
            id: crypto.randomUUID(),
            target: target.id,
            title: result.title,
            description: result.description,
            markdown: spliced,
            status: 'draft',
            createdAt: now,
            updatedAt: now,
          };
      onChange(selected ? remixes.map((item) => (item.id === next.id ? next : item)) : [...remixes, next]);
      setSelectedId(next.id);
      setPassage(null);
      flashStatus(range ? 'Selection updated. Save the draft to keep it.' : 'Remix updated. Save the draft to keep it.', 'success');
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setNotice(message);
      flashStatus(message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel journal-remix">
      <div className="toolbar journal-remix-toolbar">
        <label>
          Target
          <select value={targetId} onChange={(event) => setTargetId(event.target.value)} aria-label="Remix target">
            {targets.map((target) => <option key={target.id} value={target.id}>{target.label}</option>)}
          </select>
        </label>
        <button type="button" className="btn primary" disabled={!targetId || busy || sending} onClick={add}>Start remix</button>
        <button
          type="button"
          className="btn"
          disabled={busy || sending || !(selected?.markdown.trim() || parent.markdown.trim()) || !(selected || targetId)}
          title="Rewrite with the AI configured in Settings. A selection in the remix is rewritten on its own. Run it again for another pass."
          onClick={() => void rewrite()}
        >
          {busy ? 'Remixing…' : passage ? 'Remix selection' : 'Remix with AI'}
        </button>
        <button type="button" className="btn" onClick={onOpenPermalink} disabled={!parent.permalink || busy || sending} aria-label="Open the website article">
          Link
        </button>
      </div>
      <label className="journal-remix-instruction">
        Instruction
        <textarea
          rows={2}
          value={instruction}
          placeholder="Optional. For example: tighten the second paragraph and keep the example."
          disabled={busy || sending}
          onChange={(event) => setInstruction(event.target.value)}
        />
      </label>
      {passage ? <p className="journal-remix-selection">Selection only · {previewSelection(passage.text)}</p> : null}
      {notice ? <p className="fixture-banner">{notice}</p> : null}
      {remixes.length > 0 ? (
        <div className="journal-remix-switcher" role="tablist" aria-label="Remixes">
          {remixes.map((remix) => (
            <button
              key={remix.id}
              type="button"
              role="tab"
              aria-selected={selectedId === remix.id}
              className={`btn journal-remix-chip${selectedId === remix.id ? ' primary' : ''}`}
              title={remix.title || 'Untitled remix'}
              onClick={() => setSelectedId(remix.id)}
            >
              {labelFor(targets, remix.target)}
              <span className="journal-remix-chip-status">{STATUS_LABEL[remix.status]}</span>
            </button>
          ))}
        </div>
      ) : null}
      {selected ? (
        <div
          ref={workspaceRef}
          className={`journal-workspace journal-remix-workspace${dragFields !== null ? ' is-resizing' : ''}`}
          style={{ gridTemplateColumns: `${shownFields}% 12px minmax(0, 1fr)` }}
        >
          <aside className="panel journal-meta">
            <p className="page-sub">Target {labelFor(targets, selected.target)}</p>
            <label>Title<input value={selected.title} onChange={(event) => update({ ...selected, title: event.target.value })} /></label>
            <label>Description<textarea rows={3} value={selected.description} onChange={(event) => update({ ...selected, description: event.target.value })} /></label>
            <label>Pipeline status
              <select value={selected.status} onChange={(event) => update({ ...selected, status: event.target.value as JournalRemixStatus })}>
                {STATUSES.map((status) => <option key={status} value={status}>{STATUS_LABEL[status]}</option>)}
              </select>
            </label>
            <label>Channel notes<textarea rows={2} value={selected.notes ?? ''} onChange={(event) => update({ ...selected, notes: event.target.value })} /></label>
            <div className="toolbar">
              <button type="button" className="btn" onClick={() => {
                if (window.confirm('Replace this remix title, description, and body with the current parent article?')) {
                  update({ ...selected, title: parent.title, description: parent.description, markdown: parent.markdown });
                }
              }}>Copy parent again</button>
              <button type="button" className="btn" onClick={() => update({
                ...selected,
                markdown: `${selected.markdown}${selected.markdown.endsWith('\n') ? '' : '\n'}\nCanonical: ${parent.permalink}\n`,
              })}>Insert website link</button>
              <button type="button" className="btn" onClick={() => {
                if (!window.confirm(`Remove the ${labelFor(targets, selected.target)} remix?`)) return;
                const next = remixes.filter((remix) => remix.id !== selected.id);
                onChange(next);
                setSelectedId(next[0]?.id ?? null);
              }}>Remove remix</button>
              {selectedChannel?.platform === 'medium' || selected.target === 'medium' ? (
                <>
                  <button type="button" className="btn primary" onClick={() => void openMediumImport()}>Open Medium import</button>
                  <button type="button" className="btn" disabled={busy || sending || !selected.markdown.trim()} onClick={() => void sendMedium()}>
                    {sending ? 'Sending…' : 'Send draft with saved token'}
                  </button>
                </>
              ) : null}
              {selected.delivery?.url ? (
                <button type="button" className="btn" onClick={() => onOpenExternal(selected.delivery!.url)}>Open on Medium</button>
              ) : null}
            </div>
            {selectedChannel?.platform === 'medium' || selected.target === 'medium' ? (
              <>
                <p className="page-sub">Medium no longer issues integration tokens, and Buffer cannot publish there. Publish the website article, then import that permalink. Medium backdates the story and keeps the website as the canonical link. An existing token can still send this remix as a draft.</p>
                <label>
                  Medium story URL
                  <input
                    value={mediumUrl}
                    placeholder="https://medium.com/…"
                    onChange={(event) => setMediumUrl(event.target.value)}
                  />
                </label>
                <button type="button" className="btn" disabled={!mediumUrl.trim()} onClick={() => void saveMediumUrl()}>Save Medium URL</button>
              </>
            ) : null}
            {selectedTransport?.mode === 'buffer' ? (
              <p className="page-sub">{selectedTransport.limitation ?? 'This channel uses the Buffer account chosen in Settings → Integrations.'}</p>
            ) : null}
            {selectedTransport?.mode === 'account' ? (
              <p className="page-sub">This channel publishes through {selectedTransport.providerId}. Live posting is unverified. The remix stays a local copy.</p>
            ) : null}
          </aside>
          <Splitter
            label="Resize fields"
            value={shownFields}
            min={16}
            max={46}
            onPointerDown={(event) => beginSplitDrag(event, workspaceRef.current, (percent) => {
              const next = clampSplit(percent, 16, 46, DEFAULT_JOURNAL_VIEW.fieldsPercent);
              fieldsRef.current = next;
              setDragFields(next);
            }, () => {
              onFieldsPercent(fieldsRef.current);
              setDragFields(null);
            })}
            onStep={(delta) => {
              const next = clampSplit(fieldsRef.current + delta, 16, 46, DEFAULT_JOURNAL_VIEW.fieldsPercent);
              fieldsRef.current = next;
              onFieldsPercent(next);
            }}
          />
          <JournalMarkdownPane
            editorRef={editorRef}
            markdown={selected.markdown}
            dark={dark}
            editorMode={editorMode}
            sourcePercent={sourcePercent}
            onChange={(markdown) => update({ ...selected, markdown })}
            onSave={onSave}
            onEditorMode={onEditorMode}
            onSourcePercent={onSourcePercent}
            onSelectionChange={setPassage}
            onUploadImage={onUploadImage}
            mediaItems={mediaItems}
            mediaBusy={mediaBusy}
            mediaMessage={mediaMessage}
            onLoadMedia={onLoadMedia}
            onSyncMedia={onSyncMedia}
          />
        </div>
      ) : <p className="page-sub">Select a remix to rewrite it, or start one for a channel.</p>}
    </section>
  );
}

function labelFor(targets: IntegrationChannel[], id: string): string {
  return targets.find((target) => target.id === id)?.label ?? id;
}

function previewSelection(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > 80 ? `${flat.slice(0, 80)}…` : flat;
}

function replaceSelection(markdown: string, range: MarkdownSelection, replacement: string): string | null {
  if (markdown.slice(range.from, range.to) === range.text) {
    return markdown.slice(0, range.from) + replacement + markdown.slice(range.to);
  }
  const at = markdown.indexOf(range.text);
  if (at < 0) return null;
  return markdown.slice(0, at) + replacement + markdown.slice(at + range.text.length);
}
