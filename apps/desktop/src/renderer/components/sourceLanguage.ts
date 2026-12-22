import { css } from '@codemirror/lang-css';
import { html } from '@codemirror/lang-html';
import { javascript, javascriptLanguage, typescriptLanguage } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import { markdown } from '@codemirror/lang-markdown';
import { xml } from '@codemirror/lang-xml';
import { LanguageSupport, StreamLanguage } from '@codemirror/language';
import { linter, lintGutter, type Diagnostic } from '@codemirror/lint';
import type { Extension } from '@codemirror/state';

export type SourceLanguage = 'markdown' | 'json' | 'html' | 'css' | 'xml' | 'csv' | 'javascript' | 'typescript' | 'text';

/** Matches the editor auto-save pause so errors appear after typing stops. */
export const LINT_DELAY_MS = 600;

export type SourceDiagnostic = {
  from: number;
  to: number;
  severity: 'error' | 'warning';
  message: string;
};

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

type CsvStream = {
  eat(ch: string): boolean;
  peek(): string | undefined;
  next(): string | undefined;
  eol(): boolean;
  eatWhile(test: (character: string) => boolean): boolean;
};

const csvLanguage = StreamLanguage.define({
  token(stream: CsvStream) {
    if (stream.eat(',')) return 'punctuation';
    if (stream.peek() === '"') {
      stream.next();
      while (!stream.eol()) {
        if (stream.next() === '"') {
          if (stream.peek() === '"') stream.next();
          else break;
        }
      }
      return 'string';
    }
    stream.eatWhile((character: string) => character !== ',' && character !== '\n');
    return 'atom';
  },
});

export function languageLabel(language: SourceLanguage): string {
  if (language === 'markdown') return 'Markdown';
  if (language === 'javascript') return 'JavaScript';
  if (language === 'typescript') return 'TypeScript';
  if (language === 'text') return 'Text';
  return language.toUpperCase();
}

export function languageFromFileName(fileName: string): SourceLanguage {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'markdown';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'html';
  if (lower.endsWith('.css')) return 'css';
  if (lower.endsWith('.xml')) return 'xml';
  if (lower.endsWith('.csv')) return 'csv';
  if (lower.endsWith('.js') || lower.endsWith('.mjs') || lower.endsWith('.cjs')) return 'javascript';
  if (lower.endsWith('.ts')) return 'typescript';
  return 'text';
}

function languageSupport(language: SourceLanguage): LanguageSupport | null {
  if (language === 'markdown') return markdown();
  if (language === 'json') return json();
  if (language === 'html') return html();
  if (language === 'css') return css();
  if (language === 'xml') return xml();
  if (language === 'csv') return new LanguageSupport(csvLanguage);
  if (language === 'javascript') return javascript();
  if (language === 'typescript') return javascript({ typescript: true });
  return null;
}

function lineOffset(text: string, line: number): number {
  if (line <= 1) return 0;
  let current = 1;
  for (let index = 0; index < text.length; index += 1) {
    if (current === line) return index;
    if (text.charCodeAt(index) === 10) current += 1;
  }
  return text.length;
}

function jsonDiagnostics(text: string): SourceDiagnostic[] {
  if (!text.trim()) {
    return [{ from: 0, to: 0, severity: 'error', message: 'Empty JSON document.' }];
  }
  try {
    JSON.parse(text);
    return [];
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid JSON';
    const at = Number(/position (\d+)/.exec(message)?.[1] ?? 0);
    const from = Math.max(0, Math.min(at, text.length));
    return [{ from, to: Math.min(from + 1, text.length), severity: 'error', message }];
  }
}

function cssDiagnostics(text: string): SourceDiagnostic[] {
  if (!text.trim()) return [];
  if (typeof CSSStyleSheet === 'undefined' || typeof CSSStyleSheet.prototype.replaceSync !== 'function') return [];
  try {
    new CSSStyleSheet().replaceSync(text);
    return [];
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid CSS';
    return [{ from: 0, to: text.length, severity: 'error', message }];
  }
}

function xmlDiagnostics(text: string): SourceDiagnostic[] {
  if (!text.trim() || typeof DOMParser === 'undefined') return [];
  const document = new DOMParser().parseFromString(text, 'application/xml');
  const error = document.getElementsByTagName('parsererror')[0];
  if (!error) return [];
  const message = (error.textContent ?? 'Invalid XML').replace(/\s+/g, ' ').trim();
  const line = Number(/line (\d+)/i.exec(message)?.[1] ?? 1);
  const from = lineOffset(text, line);
  return [{ from, to: Math.min(from + 1, text.length), severity: 'error', message }];
}

function htmlDiagnostics(text: string): SourceDiagnostic[] {
  const diagnostics: SourceDiagnostic[] = [];
  const stack: Array<{ name: string; from: number }> = [];
  let index = 0;
  while (index < text.length) {
    const start = text.indexOf('<', index);
    if (start < 0) break;
    if (text.startsWith('<!--', start)) {
      const end = text.indexOf('-->', start + 4);
      if (end < 0) {
        diagnostics.push({ from: start, to: text.length, severity: 'error', message: 'Unclosed comment.' });
        return diagnostics;
      }
      index = end + 3;
      continue;
    }
    if (text.startsWith('<!', start) || text.startsWith('<?', start)) {
      const end = text.indexOf('>', start + 2);
      if (end < 0) break;
      index = end + 1;
      continue;
    }
    const end = text.indexOf('>', start + 1);
    if (end < 0) break;
    const raw = text.slice(start + 1, end).trim();
    index = end + 1;
    if (!raw) continue;
    const closing = raw.startsWith('/');
    const body = (closing ? raw.slice(1) : raw).trim();
    const selfClosing = !closing && body.endsWith('/');
    const name = (body.replace(/\/$/, '').trim().split(/\s+/, 1)[0] ?? '').toLowerCase();
    if (!/^[a-z][\w:-]*$/.test(name)) continue;
    if (closing) {
      const top = stack[stack.length - 1];
      if (!top || top.name !== name) {
        let openIndex = -1;
        for (let cursor = stack.length - 1; cursor >= 0; cursor -= 1) {
          if (stack[cursor]?.name === name) {
            openIndex = cursor;
            break;
          }
        }
        if (openIndex >= 0) {
          for (const skipped of stack.slice(openIndex + 1)) {
            diagnostics.push({
              from: skipped.from,
              to: Math.min(skipped.from + skipped.name.length + 2, text.length),
              severity: 'error',
              message: `Unclosed <${skipped.name}>.`,
            });
          }
          stack.length = openIndex;
        } else {
          diagnostics.push({
            from: start,
            to: end + 1,
            severity: 'error',
            message: `Unexpected </${name}>.`,
          });
        }
      } else {
        stack.pop();
      }
      continue;
    }
    if (selfClosing || VOID_TAGS.has(name)) continue;
    stack.push({ name, from: start });
    if (name === 'script' || name === 'style') {
      const closer = new RegExp(`</${name}\\s*>`, 'i');
      const found = closer.exec(text.slice(index));
      if (!found) {
        diagnostics.push({ from: start, to: end + 1, severity: 'error', message: `Unclosed <${name}>.` });
        return diagnostics;
      }
      stack.pop();
      index += found.index + found[0].length;
    }
  }
  for (const open of stack) {
    diagnostics.push({
      from: open.from,
      to: Math.min(open.from + open.name.length + 2, text.length),
      severity: 'error',
      message: `Unclosed <${open.name}>.`,
    });
  }
  return diagnostics;
}

function javascriptDiagnostics(text: string, typescript = false): SourceDiagnostic[] {
  if (!text.trim()) return [];
  const diagnostics: SourceDiagnostic[] = [];
  const cursor = (typescript ? typescriptLanguage : javascriptLanguage).parser.parse(text).cursor();
  do {
    if (!cursor.type.isError) continue;
    const from = Math.min(cursor.from, text.length);
    const to = Math.min(Math.max(cursor.to, from + 1), text.length);
    const covered = diagnostics.some((item) => item.from <= from && item.to >= to);
    if (!covered) diagnostics.push({ from, to, severity: 'error', message: 'Syntax error.' });
  } while (cursor.next());
  return diagnostics;
}

function csvDiagnostics(text: string): SourceDiagnostic[] {
  if (!text.trim()) return [];
  const diagnostics: SourceDiagnostic[] = [];
  let index = 0;
  let rowStart = 0;
  let fields = 0;
  let sawField = false;
  let expected: number | null = null;
  const finishRow = (lineEnd: number) => {
    const count = sawField ? fields + 1 : 0;
    if (count === 0) return;
    if (expected == null) expected = count;
    else if (count !== expected) {
      diagnostics.push({
        from: rowStart,
        to: Math.max(rowStart, Math.min(lineEnd, text.length)),
        severity: 'warning',
        message: `This row has ${count} columns; the first row has ${expected}.`,
      });
    }
  };
  while (index < text.length) {
    const character = text[index];
    if (!sawField && fields === 0) rowStart = index;
    if (character === '"') {
      sawField = true;
      const quoteAt = index;
      index += 1;
      let closed = false;
      while (index < text.length) {
        if (text[index] === '"') {
          if (text[index + 1] === '"') {
            index += 2;
            continue;
          }
          closed = true;
          index += 1;
          break;
        }
        index += 1;
      }
      if (!closed) {
        diagnostics.push({ from: quoteAt, to: text.length, severity: 'error', message: 'Unclosed quoted field.' });
        return diagnostics;
      }
      continue;
    }
    if (character === ',') {
      fields += 1;
      sawField = true;
      index += 1;
      continue;
    }
    if (character === '\n' || character === '\r') {
      finishRow(index);
      if (character === '\r' && text[index + 1] === '\n') index += 1;
      index += 1;
      fields = 0;
      sawField = false;
      continue;
    }
    sawField = true;
    while (index < text.length && text[index] !== ',' && text[index] !== '\n' && text[index] !== '\r') index += 1;
  }
  if (sawField || fields > 0) finishRow(text.length);
  return diagnostics;
}

function markdownDiagnostics(text: string): SourceDiagnostic[] {
  let openAt = -1;
  let offset = 0;
  for (const line of text.split('\n')) {
    if (/^ {0,3}(`{3,}|~{3,})/.test(line)) openAt = openAt < 0 ? offset : -1;
    offset += line.length + 1;
  }
  if (openAt < 0) return [];
  return [{
    from: openAt,
    to: Math.min(openAt + 3, text.length),
    severity: 'warning',
    message: 'Unclosed code fence.',
  }];
}

export function sourceDiagnostics(language: SourceLanguage, text: string): SourceDiagnostic[] {
  if (language === 'json') return jsonDiagnostics(text);
  if (language === 'css') return cssDiagnostics(text);
  if (language === 'xml') return xmlDiagnostics(text);
  if (language === 'html') return htmlDiagnostics(text);
  if (language === 'csv') return csvDiagnostics(text);
  if (language === 'javascript') return javascriptDiagnostics(text);
  if (language === 'typescript') return javascriptDiagnostics(text, true);
  if (language === 'markdown') return markdownDiagnostics(text);
  return [];
}

/** 1-based line and column for a character offset. */
export function offsetToLineColumn(text: string, offset: number): { line: number; column: number } {
  const clamped = Math.max(0, Math.min(offset, text.length));
  let line = 1;
  let lineStart = 0;
  for (let index = 0; index < clamped; index += 1) {
    if (text.charCodeAt(index) === 10) {
      line += 1;
      lineStart = index + 1;
    }
  }
  return { line, column: clamped - lineStart + 1 };
}

/** Markdown and plain text save while warnings are visible. Broken JSON, HTML, CSS, XML, CSV, and JavaScript do not replace the file. */
export function saveBlocked(language: SourceLanguage, text: string): boolean {
  if (language === 'markdown' || language === 'text') return false;
  return sourceDiagnostics(language, text).some((item) => item.severity === 'error');
}

function lintDiagnostics(language: SourceLanguage, text: string): Diagnostic[] {
  return sourceDiagnostics(language, text).map((item) => {
    const from = Math.max(0, Math.min(item.from, text.length));
    const to = Math.max(from, Math.min(item.to, text.length));
    return { from, to, severity: item.severity, message: item.message };
  });
}

export function sourceExtensions(language: SourceLanguage): Extension[] {
  const support = languageSupport(language);
  return [
    ...(support ? [support] : []),
    linter((view: { state: { doc: { toString(): string } } }) => lintDiagnostics(language, view.state.doc.toString()), { delay: LINT_DELAY_MS }),
    lintGutter(),
  ];
}
