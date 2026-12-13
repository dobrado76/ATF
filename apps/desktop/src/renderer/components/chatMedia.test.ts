import { describe, expect, it } from 'vitest';
import {
  isDirectImageUrl,
  isDirectVideoUrl,
  isSafeExternalHref,
  isSafeHttpUrl,
  isSafeImageUrl,
  parseEmbedVideoUrl,
  sanitizeChatMarkdownUrl,
  shouldRenderLinkAsInlineImage,
} from './chatMedia';

const VALID_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=';

describe('chatMedia', () => {
  describe('isSafeImageUrl & sanitizeChatMarkdownUrl', () => {
    it('accepts http(s) URLs and validated base64 raster image data URLs', () => {
      expect(isSafeImageUrl('https://cdn.example.com/photo.png')).toBe(true);
      expect(isSafeImageUrl('http://example.com/img?id=42')).toBe(true);
      expect(isSafeImageUrl(VALID_PNG_DATA_URL)).toBe(true);
      expect(isSafeImageUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg==')).toBe(true);
      expect(isSafeImageUrl('data:image/jpg;base64,/9j/4AAQSkZJRg==')).toBe(true);
      expect(isSafeImageUrl('data:image/gif;base64,R0lGODlhAQABAAAAACw=')).toBe(true);
      expect(isSafeImageUrl('data:image/webp;base64,UklGRh4AAABXRUJQ')).toBe(true);
      expect(isSafeImageUrl('data:image/avif;base64,AAAAIGZ0eXBhdmlm')).toBe(true);
      expect(sanitizeChatMarkdownUrl(VALID_PNG_DATA_URL)).toBe(VALID_PNG_DATA_URL);
    });

    it('blocks javascript:, vbscript:, file:, SVG data URLs, and malformed data URLs', () => {
      expect(isSafeImageUrl('javascript:alert(1)')).toBe(false);
      expect(isSafeImageUrl('JAVASCRIPT:alert(1)')).toBe(false);
      expect(isSafeImageUrl('vbscript:msgbox(1)')).toBe(false);
      expect(isSafeImageUrl('file:///C:/Windows/win.ini')).toBe(false);
      expect(isSafeImageUrl('data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+PC9zdmc+')).toBe(false);
      expect(isSafeImageUrl('data:image/svg+xml,<svg onload=alert(1)>')).toBe(false);
      expect(isSafeImageUrl('data:text/html;base64,PHNjcmlwdD4=')).toBe(false);
      expect(isSafeImageUrl('data:image/png;base64,')).toBe(false);
      expect(isSafeImageUrl('data:image/png;base64,not*valid*base64!')).toBe(false);
      expect(isSafeImageUrl('')).toBe(false);
      expect(isSafeImageUrl(undefined)).toBe(false);

      expect(sanitizeChatMarkdownUrl('javascript:alert(1)')).toBe('');
      expect(sanitizeChatMarkdownUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe('');
      expect(sanitizeChatMarkdownUrl('file:///etc/passwd')).toBe('');
      expect(sanitizeChatMarkdownUrl('mailto:owner@example.com')).toBe('mailto:owner@example.com');
    });
  });

  describe('isDirectImageUrl & shouldRenderLinkAsInlineImage', () => {
    it('detects direct raster image extensions over http(s) including query strings', () => {
      expect(isDirectImageUrl('https://cdn.example.com/a.png')).toBe(true);
      expect(isDirectImageUrl('https://cdn.example.com/a.JPG?w=800#top')).toBe(true);
      expect(isDirectImageUrl('https://cdn.example.com/a.jpeg')).toBe(true);
      expect(isDirectImageUrl('https://cdn.example.com/a.gif')).toBe(true);
      expect(isDirectImageUrl('https://cdn.example.com/a.webp')).toBe(true);
      expect(isDirectImageUrl('https://cdn.example.com/a.avif')).toBe(true);

      expect(isDirectImageUrl('https://cdn.example.com/a.svg')).toBe(false);
      expect(isDirectImageUrl('https://cdn.example.com/page.html')).toBe(false);
      expect(isDirectImageUrl('javascript:alert("a.png")')).toBe(false);
    });

    it('promotes standalone URL links and explicit image labels, while leaving prose links alone', () => {
      const url = 'https://cdn.example.com/release-chart.png';
      expect(shouldRenderLinkAsInlineImage(url, url)).toBe(true);
      expect(shouldRenderLinkAsInlineImage(url, 'screenshot')).toBe(true);
      expect(shouldRenderLinkAsInlineImage(url, 'release-chart.png')).toBe(true);
      expect(shouldRenderLinkAsInlineImage(url, '')).toBe(true);
      expect(shouldRenderLinkAsInlineImage(url, 'Read the Q4 report')).toBe(false);
    });
  });

  describe('isDirectVideoUrl', () => {
    it('detects direct HTML5 video extensions over http(s)', () => {
      expect(isDirectVideoUrl('https://cdn.example.com/demo.mp4')).toBe(true);
      expect(isDirectVideoUrl('https://cdn.example.com/demo.webm?token=abc')).toBe(true);
      expect(isDirectVideoUrl('http://cdn.example.com/clip.MOV')).toBe(true);
      expect(isDirectVideoUrl('https://cdn.example.com/clip.m4v')).toBe(true);
      expect(isDirectVideoUrl('https://cdn.example.com/clip.ogv')).toBe(true);

      expect(isDirectVideoUrl('https://cdn.example.com/audio.mp3')).toBe(false);
      expect(isDirectVideoUrl('file:///C:/video.mp4')).toBe(false);
      expect(isDirectVideoUrl('javascript:void("clip.mp4")')).toBe(false);
    });
  });

  describe('parseEmbedVideoUrl', () => {
    it('parses YouTube watch, youtu.be, shorts, embed, and live URLs to youtube-nocookie', () => {
      expect(parseEmbedVideoUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toEqual({
        provider: 'youtube',
        id: 'dQw4w9WgXcQ',
        embedUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
        canonicalUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        label: 'YouTube video',
      });
      expect(parseEmbedVideoUrl('https://youtu.be/dQw4w9WgXcQ?t=42')?.embedUrl).toBe(
        'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
      );
      expect(parseEmbedVideoUrl('https://www.youtube.com/shorts/abcDEF12345')?.embedUrl).toBe(
        'https://www.youtube-nocookie.com/embed/abcDEF12345',
      );
      expect(parseEmbedVideoUrl('https://m.youtube.com/watch?v=xyz_987-654')?.embedUrl).toBe(
        'https://www.youtube-nocookie.com/embed/xyz_987-654',
      );
      expect(parseEmbedVideoUrl('https://www.youtube.com/watch?v=bad id!')).toBeNull();
      expect(parseEmbedVideoUrl('https://www.youtube.com/channel/UC123456')).toBeNull();
    });

    it('parses Vimeo URLs to player.vimeo.com', () => {
      expect(parseEmbedVideoUrl('https://vimeo.com/123456789')).toEqual({
        provider: 'vimeo',
        id: '123456789',
        embedUrl: 'https://player.vimeo.com/video/123456789',
        canonicalUrl: 'https://vimeo.com/123456789',
        label: 'Vimeo video',
      });
      expect(parseEmbedVideoUrl('https://player.vimeo.com/video/987654321')?.embedUrl).toBe(
        'https://player.vimeo.com/video/987654321',
      );
      expect(parseEmbedVideoUrl('https://vimeo.com/channels/staffpicks/76979871')?.embedUrl).toBe(
        'https://player.vimeo.com/video/76979871',
      );
      expect(parseEmbedVideoUrl('https://vimeo.com/about')).toBeNull();
    });

    it('rejects non-http(s) and unrelated domains', () => {
      expect(parseEmbedVideoUrl('https://example.com/watch?v=dQw4w9WgXcQ')).toBeNull();
      expect(parseEmbedVideoUrl('javascript:alert(1)')).toBeNull();
      expect(isSafeHttpUrl('https://example.com')).toBe(true);
      expect(isSafeHttpUrl('mailto:a@b.com')).toBe(false);
      expect(isSafeExternalHref('mailto:a@b.com')).toBe(true);
      expect(isSafeExternalHref('javascript:alert(1)')).toBe(false);
    });
  });
});
