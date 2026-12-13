import { useMemo } from 'react';
import hljs from 'highlight.js/lib/core';
import css from 'highlight.js/lib/languages/css';
import diff from 'highlight.js/lib/languages/diff';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import markdown from 'highlight.js/lib/languages/markdown';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import 'highlight.js/styles/github-dark.css';

hljs.registerLanguage('css', css);
hljs.registerLanguage('diff', diff);
hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('json', json);
hljs.registerLanguage('markdown', markdown);
hljs.registerLanguage('html', xml);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('xml', xml);

export type SyntaxLang = 'json' | 'markdown' | 'html' | 'javascript' | 'typescript' | 'diff' | 'text';

type Props = {
  code: string;
  language: SyntaxLang;
  className?: string;
};

/**
 * Monospace code block with highlight.js coloring (dark theme via CSS).
 */
export function SyntaxHighlightBlock({ code, language, className = '' }: Props) {
  const html = useMemo(() => {
    if (language === 'text' || !code) {
      return escapeHtml(code);
    }
    try {
      return hljs.highlight(code, { language, ignoreIllegals: true }).value;
    } catch {
      return escapeHtml(code);
    }
  }, [code, language]);

  return (
    <pre className={`documents-text-stage hljs ${className}`.trim()}>
      <code
        className={language === 'text' ? undefined : `language-${language}`}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </pre>
  );
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
