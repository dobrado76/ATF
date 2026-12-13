import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ChatMarkdown } from './ChatMarkdown';
import { ChatMediaLightbox } from './ChatMediaLightbox';
import { JarvisMessageAttachments } from '../modules/jarvis/JarvisMessageAttachments';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VALID_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=';

describe('ChatMarkdown inline media rendering & safety', () => {
  it('renders Markdown images (http(s) and validated base64 data URLs) with lazy loading and lightbox trigger', () => {
    const html = renderToStaticMarkup(
      createElement(ChatMarkdown, {
        text: [
          '![Architecture diagram](https://cdn.example.com/arch.png)',
          '',
          `![Tiny pixel](${VALID_PNG_DATA_URL})`,
        ].join('\n'),
      }),
    );

    expect(html).toContain('data-testid="chat-media-image"');
    expect(html).toContain('src="https://cdn.example.com/arch.png"');
    expect(html).toContain('alt="Architecture diagram"');
    expect(html).toContain('loading="lazy"');
    expect(html).toContain('class="chat-media-caption">Architecture diagram</span>');
    expect(html).toContain(`src="${VALID_PNG_DATA_URL}"`);
  });

  it('sanitizes and blocks javascript:, file:, and SVG data URLs in images and links', () => {
    const html = renderToStaticMarkup(
      createElement(ChatMarkdown, {
        text: [
          '![BadJS](javascript:alert(1))',
          '![BadSVG](data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+PC9zdmc+)',
          '[Run script](javascript:alert(2))',
        ].join('\n\n'),
      }),
    );

    expect(html).not.toContain('<img');
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('data:image/svg+xml');
    expect(html).toContain('<span>Run script</span>');
  });

  it('renders standalone direct image links as inline image preview cards', () => {
    const html = renderToStaticMarkup(
      createElement(ChatMarkdown, {
        text: 'https://cdn.example.com/preview.webp',
      }),
    );

    expect(html).toContain('data-testid="chat-media-image"');
    expect(html).toContain('src="https://cdn.example.com/preview.webp"');
    expect(html).toContain('loading="lazy"');
  });

  it('renders direct .mp4 and .webm video links as inline HTML5 <video controls> players', () => {
    const html = renderToStaticMarkup(
      createElement(ChatMarkdown, {
        text: [
          '[Product demo](https://cdn.example.com/demo.mp4)',
          '',
          'https://cdn.example.com/walkthrough.webm',
        ].join('\n'),
      }),
    );

    expect(html).toContain('data-testid="chat-media-video"');
    expect(html).toContain('<video controls="" playsInline="" preload="metadata" src="https://cdn.example.com/demo.mp4"');
    expect(html).toContain('<video controls="" playsInline="" preload="metadata" src="https://cdn.example.com/walkthrough.webm"');
    expect(html).toContain('Product demo');
  });

  it('renders YouTube (watch, youtu.be, shorts) and Vimeo links as privacy-enhanced 16:9 iframes', () => {
    const html = renderToStaticMarkup(
      createElement(ChatMarkdown, {
        text: [
          '[Launch Keynote](https://www.youtube.com/watch?v=dQw4w9WgXcQ)',
          '',
          'https://youtu.be/abcDEF12345',
          '',
          'https://www.youtube.com/shorts/shortID9876',
          '',
          '[Studio Reel](https://vimeo.com/123456789)',
        ].join('\n'),
      }),
    );

    expect(html).toContain('data-testid="chat-media-embed"');
    expect(html).toContain('src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"');
    expect(html).toContain('src="https://www.youtube-nocookie.com/embed/abcDEF12345"');
    expect(html).toContain('src="https://www.youtube-nocookie.com/embed/shortID9876"');
    expect(html).toContain('src="https://player.vimeo.com/video/123456789"');
    expect(html).toContain('allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"');
    expect(html).toContain('allowFullScreen=""');
    expect(html).toContain('referrerPolicy="strict-origin-when-cross-origin"');
    expect(html).toContain('Launch Keynote');
    expect(html).toContain('Studio Reel');
  });

  it('renders ChatMediaLightbox with ModalBackdrop, caption, external link, and close button', () => {
    const html = renderToStaticMarkup(
      createElement(ChatMediaLightbox, {
        item: {
          src: 'https://cdn.example.com/full.png',
          caption: 'Full resolution screenshot',
          subtitle: 'image/png · 240 KB',
          externalUrl: 'https://cdn.example.com/full.png',
        },
        onClose: () => {},
      }),
    );

    expect(html).toContain('modal-backdrop chat-lightbox-backdrop');
    expect(html).toContain('data-testid="chat-media-lightbox"');
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('Full resolution screenshot');
    expect(html).toContain('image/png · 240 KB');
    expect(html).toContain('data-testid="chat-media-lightbox-external"');
    expect(html).toContain('data-testid="chat-media-lightbox-close"');
    expect(html).toContain('data-testid="chat-media-lightbox-img"');

    // Verify ModalBackdrop compliance and document.body portal in source
    // (avoids content-visibility: auto clipping inside .workforce-bubble)
    const lightboxSrc = fs.readFileSync(path.join(HERE, 'ChatMediaLightbox.tsx'), 'utf8');
    expect(lightboxSrc).toContain("import { createPortal } from 'react-dom'");
    expect(lightboxSrc).toContain('createPortal(modal, document.body)');
    expect(lightboxSrc).toContain("import { ModalBackdrop } from './ModalBackdrop'");
    expect(lightboxSrc).toContain('<ModalBackdrop');
  });

  it('keeps Desktop CSP media-src/img-src compatible with http(s) media and stabilizes ChatMarkdown components', () => {
    const indexHtml = fs.readFileSync(path.join(HERE, '..', 'index.html'), 'utf8');
    expect(indexHtml).toMatch(/media-src[^;]*https:/);
    expect(indexHtml).toMatch(/media-src[^;]*http:/);
    expect(indexHtml).toMatch(/img-src[^;]*https:/);
    expect(indexHtml).toMatch(/img-src[^;]*http:/);

    const markdownSrc = fs.readFileSync(path.join(HERE, 'ChatMarkdown.tsx'), 'utf8');
    expect(markdownSrc).toContain('const onOpenLinkRef = useRef(onOpenLink);');
    expect(markdownSrc).not.toContain('[openLightbox, onOpenLink]');
    expect(markdownSrc).toMatch(/setFailed\(false\);[\s\S]*?\[src\]/);
  });

  it('renders JarvisMessageAttachments inline clickable thumbnails alongside filename/size badges', () => {
    const html = renderToStaticMarkup(
      createElement(JarvisMessageAttachments, {
        messageId: 'm-1',
        attachments: [
          {
            name: 'mockup.png',
            mimeType: 'image/png',
            kind: 'image',
            sizeBytes: 4096,
            previewDataUrl: VALID_PNG_DATA_URL,
          },
          {
            name: 'notes.md',
            mimeType: 'text/markdown',
            kind: 'text',
            sizeBytes: 512,
          },
        ],
      }),
    );

    expect(html).toContain('data-testid="jarvis-msg-attachments"');
    expect(html).toContain('data-testid="jarvis-msg-attachment-thumb"');
    expect(html).toContain(`src="${VALID_PNG_DATA_URL}"`);
    expect(html).toContain('mockup.png');
    expect(html).toContain('(4.0 KB)');
    expect(html).toContain('notes.md');
    expect(html).toContain('(512 B)');
  });
});
