import { useMemo, useState } from 'react';
import { dataUrlToText } from '../lib/dataUrl';
import {
  ExternalEditDialog,
  SourceEditor,
  useEditableDocument,
  WordWrapButton,
  type EditorCursor,
  type EditorReveal,
  type SaveResult,
} from './SourceEditor';
import { EditorChrome } from './EditorChrome';
import type { SourceLanguage } from './sourceLanguage';

type Props = {
  dataUrl: string;
  fileName: string;
  language: SourceLanguage;
  saveKey: string;
  wordWrap?: boolean;
  onWordWrapChange?(wrap: boolean): void;
  onSave?: (fileKey: string, text: string) => Promise<SaveResult>;
  className?: string;
};

/**
 * CodeMirror editor for text, JSON, CSS, XML, CSV, and JavaScript. Saves after a short pause.
 */
export function PlainTextPreviewFrame({
  dataUrl,
  language,
  saveKey,
  wordWrap = true,
  onWordWrapChange,
  onSave,
  className = 'documents-text-frame',
}: Props) {
  const external = useMemo(() => dataUrlToText(dataUrl), [dataUrl]);
  const document = useEditableDocument(saveKey, external, language, onSave);
  const [cursor, setCursor] = useState<EditorCursor>({ line: 1, column: 1 });
  const [reveal, setReveal] = useState<EditorReveal | null>(null);

  return (
    <div className={className}>
      <div className="doc-viewer-toolbar" role="toolbar" aria-label="Text editor">
        <div className="doc-viewer-toolbar-end">
          {onWordWrapChange ? <WordWrapButton wrap={wordWrap} onChange={onWordWrapChange} /> : null}
        </div>
      </div>
      <EditorChrome
        status={document.status}
        language={language}
        text={document.text}
        cursor={cursor}
        onReveal={setReveal}
      >
        <SourceEditor
          value={document.text}
          language={language}
          wrap={wordWrap}
          onChange={document.onChange}
          onFlush={document.flush}
          onCursor={setCursor}
          reveal={reveal}
        />
      </EditorChrome>
      {document.conflict ? (
        <ExternalEditDialog key={document.conflict.token} conflict={document.conflict} onResolve={document.resolveConflict} />
      ) : null}
    </div>
  );
}
