import React, { useState } from 'react';
import { upgradeFolioHeroImageUrl } from '@mmg/domain/newsFolio/heroImage';

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isElectronShell(): boolean {
  return typeof navigator !== 'undefined' && /\bElectron\//i.test(navigator.userAgent);
}

function resolveInlineImageSrc(src: string, refererUrl?: string): string {
  const displaySrc = upgradeFolioHeroImageUrl(src);
  if (isElectronShell()) {
    const refParam = refererUrl ? `&ref=${encodeURIComponent(refererUrl)}` : '';
    return `mmg-media://folio-img/?url=${encodeURIComponent(displaySrc)}${refParam}`;
  }
  return displaySrc;
}

function InlineFigure({ src, alt, refererUrl }: { src: string; alt: string; refererUrl?: string }) {
  const [errored, setErrored] = useState(false);
  if (errored || !isSafeHttpUrl(src)) return null;
  const resolved = resolveInlineImageSrc(src, refererUrl);
  const isLocalMedia = resolved.startsWith('mmg-media:');
  return (
    <figure className="folio-md-figure">
      <img
        src={resolved}
        alt={alt || 'Article figure'}
        loading="lazy"
        decoding="async"
        referrerPolicy={isLocalMedia ? undefined : 'no-referrer'}
        onError={() => setErrored(true)}
      />
    </figure>
  );
}

function renderInline(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g);
  return tokens.map((token, idx) => {
    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      return <strong key={idx}>{token.slice(2, -2)}</strong>;
    }
    if (token.startsWith('*') && token.endsWith('*') && token.length > 2 && !token.startsWith('**')) {
      return <em key={idx}>{token.slice(1, -1)}</em>;
    }
    if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
      return (
        <code key={idx} className="folio-inline-code">
          {token.slice(1, -1)}
        </code>
      );
    }
    const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
    if (linkMatch) {
      const [, label, href] = linkMatch;
      if (href && isSafeHttpUrl(href)) {
        return (
          <a key={idx} href={href} target="_blank" rel="noopener noreferrer" className="folio-inline-link">
            {label}
          </a>
        );
      }
      return <span key={idx}>{label}</span>;
    }
    return <React.Fragment key={idx}>{token}</React.Fragment>;
  });
}

type Segment = { type: 'code'; lang: string; body: string } | { type: 'text'; body: string };

function splitCodeAndTextSegments(content: string): Segment[] {
  const normalized = content.replace(/\r\n/g, '\n');
  const segments: Segment[] = [];
  const fenceRegex = /```([a-zA-Z0-9_+#.-]*)\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = fenceRegex.exec(normalized)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', body: normalized.slice(lastIndex, match.index) });
    }
    segments.push({
      type: 'code',
      lang: match[1] || '',
      body: (match[2] ?? '').replace(/\n+$/, ''),
    });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < normalized.length) {
    segments.push({ type: 'text', body: normalized.slice(lastIndex) });
  }
  return segments;
}

export function NewsFolioMarkdown({
  content,
  prose = false,
  refererUrl,
}: {
  content: string;
  prose?: boolean;
  refererUrl?: string;
}) {
  const segments = splitCodeAndTextSegments(content);
  const rendered: React.ReactNode[] = [];
  let keyCounter = 0;

  for (const seg of segments) {
    if (seg.type === 'code') {
      rendered.push(
        <pre key={`code-${keyCounter++}`} className="folio-md-code">
          <code>{seg.body}</code>
        </pre>,
      );
      continue;
    }

    const blocks = seg.body.split(/\n\n+/);
    for (const rawBlock of blocks) {
      const block = rawBlock.trim();
      if (!block) continue;
      const key = `blk-${keyCounter++}`;

      const imageMatch = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(block);
      if (imageMatch) {
        const [, alt, src] = imageMatch;
        if (src && isSafeHttpUrl(src)) {
          rendered.push(<InlineFigure key={key} src={src} alt={alt ?? ''} refererUrl={refererUrl} />);
        }
        continue;
      }

      if (block.startsWith('#### ')) {
        rendered.push(<h4 key={key}>{renderInline(block.slice(5))}</h4>);
        continue;
      }
      if (block.startsWith('### ')) {
        rendered.push(<h3 key={key}>{renderInline(block.slice(4))}</h3>);
        continue;
      }
      if (block.startsWith('> ')) {
        const quote = block
          .split('\n')
          .map((line) => line.replace(/^>\s?/, ''))
          .join(' ');
        rendered.push(<blockquote key={key}>{renderInline(quote)}</blockquote>);
        continue;
      }

      const lines = block
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      if (lines.length > 0 && lines.every((line) => line.startsWith('- ') || line.startsWith('* '))) {
        rendered.push(
          <ul key={key}>
            {lines.map((line, liIdx) => (
              <li key={liIdx}>{renderInline(line.slice(2))}</li>
            ))}
          </ul>,
        );
        continue;
      }
      if (lines.length > 0 && lines.every((line) => /^\d+\.\s+/.test(line))) {
        rendered.push(
          <ol key={key}>
            {lines.map((line, liIdx) => (
              <li key={liIdx}>{renderInline(line.replace(/^\d+\.\s+/, ''))}</li>
            ))}
          </ol>,
        );
        continue;
      }

      rendered.push(<p key={key}>{renderInline(block.replace(/\n/g, ' '))}</p>);
    }
  }

  return <div className={`folio-md${prose ? ' is-prose' : ''}`}>{rendered}</div>;
}
