import {
  isValidElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { ExternalLink, ImageOff } from 'lucide-react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ChatMediaLightbox, type ChatMediaLightboxItem } from './ChatMediaLightbox';
import {
  isDirectVideoUrl,
  isSafeExternalHref,
  isSafeHttpUrl,
  isSafeImageUrl,
  parseEmbedVideoUrl,
  sanitizeChatMarkdownUrl,
  shouldRenderLinkAsInlineImage,
} from './chatMedia';
import { SyntaxHighlightBlock, type SyntaxLang } from './SyntaxHighlightBlock';

function codeLanguage(className?: string): SyntaxLang {
  const lang = (className ?? '').replace(/^language-/, '').toLowerCase();
  if (lang === 'ts' || lang === 'tsx' || lang === 'typescript') return 'typescript';
  if (lang === 'js' || lang === 'jsx' || lang === 'javascript') return 'javascript';
  if (lang === 'json') return 'json';
  if (lang === 'md' || lang === 'markdown') return 'markdown';
  if (lang === 'html' || lang === 'xml') return 'html';
  if (lang === 'diff') return 'diff';
  return 'text';
}

function extractNodeText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractNodeText).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractNodeText(node.props.children);
  }
  return '';
}

function InlineChatImage({
  src,
  alt,
  onOpenLightbox,
  onOpenLinkRef,
}: {
  src?: string;
  alt?: string;
  onOpenLightbox: (item: ChatMediaLightboxItem) => void;
  onOpenLinkRef: RefObject<((url: string) => void) | undefined>;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!isSafeImageUrl(src)) {
    return alt ? <span className="chat-media-blocked">{alt}</span> : null;
  }

  const trimmed = src.trim();
  const safeExternal = isSafeHttpUrl(trimmed) ? trimmed : undefined;
  const caption = (alt ?? '').trim();
  const showCaption = Boolean(caption && caption !== trimmed);

  if (failed) {
    if (safeExternal) {
      return (
        <span className="chat-media-fallback" data-testid="chat-media-image-fallback">
          <ImageOff size={13} aria-hidden />
          <a
            href={safeExternal}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(event) => {
              const handler = onOpenLinkRef.current;
              if (handler) {
                event.preventDefault();
                handler(safeExternal);
              }
            }}
          >
            {caption || safeExternal}
          </a>
        </span>
      );
    }
    return (
      <span className="chat-media-fallback" data-testid="chat-media-image-fallback">
        <ImageOff size={13} aria-hidden />
        <span>{caption || 'Image unavailable'}</span>
      </span>
    );
  }

  return (
    <span className="chat-media-image-card" data-testid="chat-media-image">
      <button
        type="button"
        className="chat-media-image-btn"
        onClick={() =>
          onOpenLightbox({
            src: trimmed,
            caption: caption || undefined,
            externalUrl: safeExternal,
          })
        }
        title={caption ? `View full image: ${caption}` : 'View full-resolution image'}
        aria-label={caption ? `View full image: ${caption}` : 'View full-resolution image'}
      >
        <img
          src={trimmed}
          alt={caption}
          loading="lazy"
          className="chat-media-img"
          onError={() => setFailed(true)}
        />
      </button>
      {showCaption ? <span className="chat-media-caption">{caption}</span> : null}
    </span>
  );
}

function buildMarkdownComponents(
  onOpenLightbox: (item: ChatMediaLightboxItem) => void,
  onOpenLinkRef: RefObject<((url: string) => void) | undefined>,
) {
  const renderAnchor = (href: string, label: ReactNode, className?: string) => {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={className}
        onClick={(event) => {
          const handler = onOpenLinkRef.current;
          if (handler && isSafeHttpUrl(href)) {
            event.preventDefault();
            handler(href);
          }
        }}
      >
        {label}
      </a>
    );
  };

  return {
    img({ src, alt }: { src?: string; alt?: string }) {
      return (
        <InlineChatImage
          src={src}
          alt={alt}
          onOpenLightbox={onOpenLightbox}
          onOpenLinkRef={onOpenLinkRef}
        />
      );
    },
    a({ href, children }: { href?: string; children?: ReactNode }) {
      if (!isSafeExternalHref(href)) {
        return <span>{children}</span>;
      }
      const trimmed = href.trim();
      const linkText = extractNodeText(children).trim();

      if (isDirectVideoUrl(trimmed)) {
        return (
          <span className="chat-media-video-card" data-testid="chat-media-video">
            <video
              controls
              playsInline
              preload="metadata"
              src={trimmed}
              className="chat-media-video"
            />
            <span className="chat-media-caption-row">
              {renderAnchor(trimmed, linkText || trimmed, 'chat-media-caption-link')}
            </span>
          </span>
        );
      }

      const embed = parseEmbedVideoUrl(trimmed);
      if (embed) {
        return (
          <span
            className="chat-media-embed-card"
            data-testid="chat-media-embed"
            data-provider={embed.provider}
          >
            <span className="chat-media-embed-frame">
              <iframe
                src={embed.embedUrl}
                title={linkText && linkText !== trimmed ? linkText : embed.label}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
                loading="lazy"
                className="chat-media-iframe"
              />
            </span>
            <span className="chat-media-caption-row">
              {renderAnchor(
                trimmed,
                <>
                  <ExternalLink size={12} aria-hidden />
                  <span>{linkText && linkText !== trimmed ? linkText : embed.label}</span>
                </>,
                'chat-media-caption-link',
              )}
            </span>
          </span>
        );
      }

      if (shouldRenderLinkAsInlineImage(trimmed, linkText)) {
        return (
          <InlineChatImage
            src={trimmed}
            alt={linkText === trimmed ? '' : linkText}
            onOpenLightbox={onOpenLightbox}
            onOpenLinkRef={onOpenLinkRef}
          />
        );
      }

      return renderAnchor(trimmed, children);
    },
    code({ className, children }: { className?: string; children?: ReactNode }) {
      const value = String(children ?? '').replace(/\n$/, '');
      if (!className) return <code>{value}</code>;
      return <SyntaxHighlightBlock code={value} language={codeLanguage(className)} />;
    },
    table({ children }: { children?: ReactNode }) {
      return (
        <div className="chat-markdown-table-wrap">
          <table>{children}</table>
        </div>
      );
    },
  };
}

export type ChatMarkdownProps = {
  text: string;
  className?: string;
  /** Optional handler to open http(s) links in-app (e.g. Jarvis side-by-side browser pane). */
  onOpenLink?: (url: string) => void;
};

/**
 * Shared GFM Markdown renderer for Workforce and Jarvis chat replies
 * (Desktop + Phone). Handles headings, bold/italic, lists, inline code,
 * syntax-highlighted fenced code blocks, blockquotes, tables, safe links,
 * inline images (with lightbox), direct HTML5 videos, and YouTube/Vimeo embeds.
 */
export function ChatMarkdown({ text, className, onOpenLink }: ChatMarkdownProps) {
  const [lightboxItem, setLightboxItem] = useState<ChatMediaLightboxItem | null>(null);
  const onOpenLinkRef = useRef(onOpenLink);
  onOpenLinkRef.current = onOpenLink;

  const openLightbox = useCallback((item: ChatMediaLightboxItem) => {
    setLightboxItem(item);
  }, []);
  const closeLightbox = useCallback(() => {
    setLightboxItem(null);
  }, []);

  const classes = className ? `chat-markdown ${className}` : 'chat-markdown';
  // `onOpenLinkRef` stays stable across renders so inline `onOpenLink` closures never
  // unmount/reset playing `<video>`, `<iframe>`, or `<img>` elements on keystrokes.
  const components = useMemo(
    () => buildMarkdownComponents(openLightbox, onOpenLinkRef),
    [openLightbox],
  );

  return (
    <div className={classes}>
      <Markdown
        remarkPlugins={[remarkGfm]}
        urlTransform={sanitizeChatMarkdownUrl}
        components={components}
      >
        {text}
      </Markdown>
      <ChatMediaLightbox item={lightboxItem} onClose={closeLightbox} onOpenLink={onOpenLink} />
    </div>
  );
}
