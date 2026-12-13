import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { phoneShowMoreSurfaces, phoneSurfaceByModuleId } from '@mmg/domain/libraryProfile';
import { phoneModuleIdForRoute } from '../hooks/routeMemory';
import { phoneMoreIcon } from './phoneMoreIcons';
import {
  PHONE_MEDIA_FILTERS,
  PhoneMediaManager,
  buildMediaListQuery,
} from './PhoneMediaManager';

describe('PhoneMediaManager routing, filtering & rendering', () => {
  it('registers /phone/media in Phone More surfaces, routeMemory, and PhoneFrame', () => {
    const surface = phoneSurfaceByModuleId('media');
    expect(surface).toBeDefined();
    expect(surface?.phoneRoute).toBe('/phone/media');
    expect(surface?.label).toBe('Media Manager');
    expect(phoneShowMoreSurfaces().some((s) => s.moduleId === 'media')).toBe(true);
    expect(phoneModuleIdForRoute('/phone/media')).toBe('media');

    const iconHtml = renderToStaticMarkup(phoneMoreIcon(surface!));
    expect(iconHtml).toContain('<svg');

    const frameSrc = fs.readFileSync(path.join(__dirname, 'PhoneFrame.tsx'), 'utf8');
    expect(frameSrc).toContain('path="/phone/media"');
    expect(frameSrc).toContain('<PhoneMediaManager />');
  });

  it('builds mediaManager.list queries for All, Generated, Screenshots, Images, Video, Audio, collection, and search', () => {
    expect(PHONE_MEDIA_FILTERS.map((f) => f.label)).toEqual([
      'All',
      'Generated',
      'Screenshots',
      'Images',
      'Video',
      'Audio',
    ]);
    expect(buildMediaListQuery({ filter: 'all', collectionId: '', q: '' })).toEqual({
      q: undefined,
      collectionId: undefined,
      origin: undefined,
      category: undefined,
      limit: 200,
    });
    expect(buildMediaListQuery({ filter: 'generated', collectionId: 'mcol_gen', q: 'ragdoll' })).toEqual({
      q: 'ragdoll',
      collectionId: 'mcol_gen',
      origin: 'generated',
      category: undefined,
      limit: 200,
    });
    expect(buildMediaListQuery({ filter: 'screenshot', collectionId: '', q: '' })).toEqual({
      q: undefined,
      collectionId: undefined,
      origin: undefined,
      category: 'screenshot',
      limit: 200,
    });
  });

  it('renders search input, refresh icon button, and all category filter pills', () => {
    const html = renderToStaticMarkup(createElement(PhoneMediaManager));
    expect(html).toContain('data-testid="phone-media-manager"');
    expect(html).toContain('data-testid="phone-media-refresh"');
    expect(html).toContain('data-testid="phone-media-filter-all"');
    expect(html).toContain('data-testid="phone-media-filter-generated"');
    expect(html).toContain('data-testid="phone-media-filter-screenshot"');
    expect(html).toContain('data-testid="phone-media-filter-image"');
    expect(html).toContain('data-testid="phone-media-filter-video"');
    expect(html).toContain('data-testid="phone-media-filter-audio"');
  });
});
