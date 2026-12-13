import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { LINT_DELAY_MS, offsetToLineColumn, sourceDiagnostics, type SourceDiagnostic, type SourceLanguage } from './sourceLanguage';
import { SaveStatusLabel, type EditorCursor, type EditorReveal, type SaveStatus } from './SourceEditor';

type Props = {
  status: SaveStatus;
  language: SourceLanguage;
  text: string;
  cursor: EditorCursor | null;
  onReveal(reveal: EditorReveal): void;
  extraProblems?: (text: string) => SourceDiagnostic[];
  children: ReactNode;
};

/**
 * Footer under the editor, with an error list just above it.
 * The list appears after the same pause as the gutter, and disappears when the text is clean.
 */
export function EditorChrome({ status, language, text, cursor, onReveal, extraProblems, children }: Props) {
  const problems = useDebouncedProblems(language, text, extraProblems);
  const [collapsed, setCollapsed] = useState(false);
  const hadProblems = useRef(false);
  useEffect(() => {
    if (problems.length === 0) {
      hadProblems.current = false;
      return;
    }
    if (!hadProblems.current) setCollapsed(false);
    hadProblems.current = true;
  }, [problems]);

  const errors = problems.filter((item) => item.severity === 'error').length;
  const warnings = problems.length - errors;
  const summary = [
    errors ? `${errors} error${errors === 1 ? '' : 's'}` : '',
    warnings ? `${warnings} warning${warnings === 1 ? '' : 's'}` : '',
  ].filter(Boolean).join(', ');

  return (
    <div className="doc-editor-stack">
      <div className="doc-editor-stack-body">{children}</div>
      {problems.length > 0 ? (
        <section className="doc-problem-panel" aria-label="Problems">
          <button
            type="button"
            className="doc-problem-toggle"
            aria-expanded={!collapsed}
            onClick={() => setCollapsed((current) => !current)}
          >
            {collapsed ? <ChevronRight size={14} strokeWidth={1.75} aria-hidden /> : <ChevronDown size={14} strokeWidth={1.75} aria-hidden />}
            <span>{summary}</span>
          </button>
          {collapsed ? null : (
            <ul className="doc-problem-list">
              {problems.map((item) => {
                const place = offsetToLineColumn(text, item.from);
                return (
                  <li key={`${item.from}:${item.to}:${item.message}`} className="doc-problem-item">
                    <button
                      type="button"
                      className={`doc-problem-row is-${item.severity}`}
                      onClick={() => onReveal({ from: item.from, to: item.to, token: Date.now() })}
                    >
                      <span className="doc-problem-place">Line {place.line}, Col {place.column}</span>
                      <span className="doc-problem-message">{item.message}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : null}
      {cursor || status.label ? (
        <footer className="doc-editor-footer">
          <span className="doc-editor-footer-status">
            <SaveStatusLabel status={status} />
          </span>
          {cursor ? (
            <span className="doc-editor-cursor">Line: {cursor.line}   Col: {cursor.column}</span>
          ) : null}
        </footer>
      ) : null}
    </div>
  );
}

function useDebouncedProblems(
  language: SourceLanguage,
  text: string,
  extra?: (text: string) => SourceDiagnostic[],
): SourceDiagnostic[] {
  const [problems, setProblems] = useState<SourceDiagnostic[]>([]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = [...sourceDiagnostics(language, text), ...(extra?.(text) ?? [])].sort((a, b) => a.from - b.from);
      setProblems(next);
    }, LINT_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [language, text, extra]);
  return problems;
}
