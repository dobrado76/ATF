import { useRef, useState, type RefObject } from 'react';
import { Code2, Columns2, Eye } from 'lucide-react';
import type { JournalMediaItemDto } from '../../../shared/contracts';
import { MarkdownSourceToolbar } from '../../components/MarkdownSourceToolbar';
import { ModalBackdrop, blockedDismissMessage } from '../../components/ModalBackdrop';
import { DEFAULT_JOURNAL_VIEW } from '../../hooks/usePersistedView';
import { flashStatus } from '../../state/statusBar';
import { ArticlePreview } from './ArticlePreview';
import { MediaPickerDialog } from './MediaPickerDialog';
import { MarkdownSourceEditor, type MarkdownEditorHandle, type MarkdownSelection } from './MarkdownSourceEditor';
import { beginSplitDrag, clampSplit, Splitter } from './journalSplit';

type EditorMode = 'source' | 'split' | 'preview';

type UploadResult = { publicUrl: string; fileName: string };

const MODE_META: Record<EditorMode, { title: string; icon: typeof Code2 }> = {
  source: { title: 'Source', icon: Code2 },
  split: { title: 'Split', icon: Columns2 },
  preview: { title: 'Preview', icon: Eye },
};

export function JournalMarkdownPane({
  editorRef,
  markdown,
  dark,
  editorMode,
  sourcePercent,
  onChange,
  onSave,
  onEditorMode,
  onSourcePercent,
  onSelectionChange,
  onUploadImage,
  featuredImage,
  featuredAlt,
  imageBaseUrl,
  mediaItems,
  mediaBusy,
  mediaMessage,
  onLoadMedia,
  onSyncMedia,
}: {
  editorRef: RefObject<MarkdownEditorHandle | null>;
  markdown: string;
  dark: boolean;
  editorMode: EditorMode;
  sourcePercent: number;
  onChange(markdown: string): void;
  onSave(): void;
  onEditorMode(mode: EditorMode): void;
  onSourcePercent(percent: number): void;
  onSelectionChange?(selection: MarkdownSelection | null): void;
  onUploadImage?(file: File): Promise<UploadResult | null>;
  featuredImage?: string;
  featuredAlt?: string;
  imageBaseUrl?: string;
  mediaItems?: JournalMediaItemDto[];
  mediaBusy?: boolean;
  mediaMessage?: string;
  onLoadMedia?(): void;
  onSyncMedia?(): void;
}) {
  const splitRef = useRef<HTMLDivElement>(null);
  const percentRef = useRef(sourcePercent);
  const [dragPercent, setDragPercent] = useState<number | null>(null);
  const [formatSlot, setFormatSlot] = useState<HTMLDivElement | null>(null);
  const [imageOpen, setImageOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [imageAlt, setImageAlt] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const percent = clampSplit(dragPercent ?? sourcePercent, 25, 75, DEFAULT_JOURNAL_VIEW.sourcePercent);
  percentRef.current = percent;
  const words = markdown.trim() ? markdown.trim().split(/\s+/).length : 0;
  const showFormat = editorMode !== 'preview';

  const insertUploaded = (file: File) => {
    if (!onUploadImage) return;
    void onUploadImage(file).then((item) => {
      if (item) editorRef.current?.insert(`\n![${file.name || item.fileName}](${item.publicUrl})\n`);
    });
  };

  return (
    <section className={`panel journal-editor-pane${dragPercent !== null ? ' is-resizing' : ''}`}>
      <div className="toolbar journal-editor-toolbar">
        <div className="documents-view-toggle" role="group" aria-label="Editor mode">
          {(['source', 'split', 'preview'] as const).map((mode) => {
            const meta = MODE_META[mode];
            const Icon = meta.icon;
            return (
              <button
                key={mode}
                type="button"
                className={`documents-view-toggle-btn${editorMode === mode ? ' is-active' : ''}`}
                aria-pressed={editorMode === mode}
                title={meta.title}
                aria-label={meta.title}
                onClick={() => onEditorMode(mode)}
              >
                <Icon size={15} strokeWidth={1.75} aria-hidden />
              </button>
            );
          })}
        </div>
        <div className="journal-editor-format-slot" ref={setFormatSlot} hidden={!showFormat} />
        <span className="journal-word-count">{words} words</span>
      </div>
      {showFormat && formatSlot ? (
        <MarkdownSourceToolbar
          slot={formatSlot}
          editorRef={editorRef}
          onImage={onLoadMedia ? () => { setImageAlt(''); setImageUrl(''); setLibraryOpen(false); setImageOpen(true); } : undefined}
        />
      ) : null}
      <div
        ref={splitRef}
        className={`journal-editor-split mode-${editorMode}`}
        style={editorMode === 'split' ? { gridTemplateColumns: `${percent}% 12px minmax(0, 1fr)` } : undefined}
      >
        {editorMode !== 'preview' ? (
          <div
            className="journal-source"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              const file = event.dataTransfer.files?.[0];
              if (!file) return;
              event.preventDefault();
              insertUploaded(file);
            }}
            onPaste={(event) => {
              const file = [...event.clipboardData.files][0];
              if (!file || !file.type.startsWith('image/')) return;
              event.preventDefault();
              insertUploaded(file);
            }}
          >
            <MarkdownSourceEditor
              ref={editorRef}
              value={markdown}
              dark={dark}
              onChange={onChange}
              onSave={onSave}
              onSelectionChange={onSelectionChange}
            />
          </div>
        ) : null}
        {editorMode === 'split' ? (
          <Splitter
            label="Resize editor and preview"
            value={percent}
            min={25}
            max={75}
            onPointerDown={(event) => beginSplitDrag(event, splitRef.current, (nextPercent) => {
              const next = clampSplit(nextPercent, 25, 75, DEFAULT_JOURNAL_VIEW.sourcePercent);
              percentRef.current = next;
              setDragPercent(next);
            }, () => {
              onSourcePercent(percentRef.current);
              setDragPercent(null);
            })}
            onStep={(delta) => {
              const next = clampSplit(percentRef.current + delta, 25, 75, DEFAULT_JOURNAL_VIEW.sourcePercent);
              percentRef.current = next;
              onSourcePercent(next);
            }}
          />
        ) : null}
        {editorMode !== 'source' ? <ArticlePreview markdown={markdown} featuredImage={featuredImage} featuredAlt={featuredAlt} imageBaseUrl={imageBaseUrl} /> : null}
      </div>
      {imageOpen ? (
        <ModalBackdrop onClose={() => { setLibraryOpen(false); setImageOpen(false); }} allowBackdropDismiss={!imageAlt && !imageUrl} onBlockedDismiss={() => flashStatus(blockedDismissMessage(), 'warning')}>
          <div className="modal-dialog" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
            <h3>Insert image</h3>
            <label>Alt text<input value={imageAlt} onChange={(event) => setImageAlt(event.target.value)} /></label>
            <label>Image URL<input value={imageUrl} onChange={(event) => setImageUrl(event.target.value)} /></label>
            {onLoadMedia ? (
              <button type="button" className="btn" onClick={() => { onLoadMedia(); setLibraryOpen(true); }}>Select from Media Library</button>
            ) : null}
            <div className="toolbar">
              <button type="button" className="btn primary" onClick={() => {
                editorRef.current?.insert(`![${imageAlt}](${imageUrl})`);
                setLibraryOpen(false);
                setImageOpen(false);
              }}>Insert</button>
              <button type="button" className="btn" onClick={() => { setLibraryOpen(false); setImageOpen(false); }}>Cancel</button>
            </div>
          </div>
        </ModalBackdrop>
      ) : null}
      {libraryOpen && onLoadMedia ? (
        <MediaPickerDialog
          items={mediaItems ?? []}
          busy={mediaBusy}
          message={mediaMessage}
          onClose={() => setLibraryOpen(false)}
          onRefresh={onSyncMedia}
          onSelect={(item) => {
            setImageUrl(item.publicUrl);
            setLibraryOpen(false);
          }}
        />
      ) : null}
    </section>
  );
}
