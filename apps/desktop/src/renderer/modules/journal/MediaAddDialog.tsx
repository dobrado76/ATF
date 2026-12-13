import { useEffect, useRef, useState } from 'react';
import { ModalBackdrop, blockedDismissMessage } from '../../components/ModalBackdrop';
import { flashStatus } from '../../state/statusBar';

export function MediaAddDialog({
  busy,
  onClose,
  onUploadFile,
  onImportSource,
}: {
  busy?: boolean;
  onClose(): void;
  onUploadFile(file: File): Promise<boolean> | boolean;
  onImportSource(source: string): Promise<boolean> | boolean;
}) {
  const [source, setSource] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [working, setWorking] = useState(false);
  const dropRef = useRef<HTMLDivElement>(null);
  const dirty = source.trim().length > 0;
  const blocked = busy || working;

  useEffect(() => {
    dropRef.current?.focus();
  }, []);

  const finish = async (action: () => Promise<boolean> | boolean) => {
    setWorking(true);
    try {
      if (await action()) onClose();
    } finally {
      setWorking(false);
    }
  };

  const takeFile = (file: File | undefined | null) => {
    if (!file || !file.type.startsWith('image/')) {
      flashStatus('Drop or paste an image file.', 'warning');
      return;
    }
    void finish(() => onUploadFile(file));
  };

  const takeSource = (value = source) => {
    const trimmed = value.trim();
    if (!trimmed) {
      flashStatus('Paste a local image path or an image URL.', 'warning');
      return;
    }
    void finish(() => onImportSource(trimmed));
  };

  const browse = () => {
    void window.mmg.shell.pickFiles({
      title: 'Add image to media library',
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif'] }],
    }).then((picked) => {
      const filePath = picked[0];
      if (filePath) void finish(() => onImportSource(filePath));
    });
  };

  return (
    <ModalBackdrop
      onClose={onClose}
      allowBackdropDismiss={!dirty && !blocked}
      onBlockedDismiss={() => flashStatus(blockedDismissMessage(), 'warning')}
    >
      <div
        className="modal-dialog journal-media-add"
        role="dialog"
        aria-modal="true"
        aria-label="Add image"
        onClick={(event) => event.stopPropagation()}
        onPaste={(event) => {
          const file = imageFromClipboard(event.clipboardData);
          if (file) {
            event.preventDefault();
            takeFile(file);
            return;
          }
          const text = event.clipboardData.getData('text')?.trim();
          if (text && looksLikeMediaSource(text)) {
            event.preventDefault();
            setSource(text);
            takeSource(text);
          }
        }}
      >
        <h3>Add image</h3>
        <p className="page-sub">Copy a local file into this blog’s media folder, or download an image URL. You can also drop a file or paste from the clipboard.</p>
        <div
          ref={dropRef}
          className={`journal-media-drop${dragOver ? ' is-drag-over' : ''}`}
          tabIndex={0}
          role="button"
          aria-label="Drop or paste an image"
          onDragEnter={(event) => {
            event.preventDefault();
            setDragOver(true);
          }}
          onDragOver={(event) => {
            event.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={(event) => {
            if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
            setDragOver(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            setDragOver(false);
            takeFile(event.dataTransfer.files?.[0]);
          }}
        >
          <strong>Drop an image here</strong>
          <span>or paste with Ctrl+V / ⌘V</span>
        </div>
        <label className="journal-media-source-field">
          Local path or image URL
          <div className="toolbar">
            <input
              value={source}
              disabled={blocked}
              placeholder="C:\Photos\cover.png or https://example.com/image.webp"
              onChange={(event) => setSource(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  takeSource();
                }
              }}
            />
            <button type="button" className="btn" disabled={blocked} onClick={browse}>Browse</button>
            <button type="button" className="btn primary" disabled={blocked || !source.trim()} onClick={() => takeSource()}>
              Add
            </button>
          </div>
        </label>
        <div className="toolbar">
          <button type="button" className="btn" disabled={blocked} onClick={onClose}>Cancel</button>
        </div>
      </div>
    </ModalBackdrop>
  );
}

function imageFromClipboard(data: DataTransfer | null): File | null {
  if (!data) return null;
  const fromFiles = [...data.files].find((file) => file.type.startsWith('image/'));
  if (fromFiles) return fromFiles;
  for (const item of [...data.items]) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      return item.getAsFile();
    }
  }
  return null;
}

function looksLikeMediaSource(value: string): boolean {
  const trimmed = value.trim().replace(/^['"]+|['"]+$/g, '');
  if (/^https?:\/\//i.test(trimmed) || /^file:/i.test(trimmed)) return true;
  return /\.(jpe?g|png|webp|gif|avif)$/i.test(trimmed) && (trimmed.includes('/') || trimmed.includes('\\') || /^[a-zA-Z]:/.test(trimmed));
}
