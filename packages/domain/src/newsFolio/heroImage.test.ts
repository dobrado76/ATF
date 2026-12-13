import { describe, expect, it } from 'vitest';
import {
  isLowResFolioImageUrl,
  needsFolioHeroImageDiscovery,
  upgradeFolioHeroImageUrl,
} from './heroImage.js';

describe('folio hero image upgrade', () => {
  it('detects Guardian-style width=140 card thumbs as low-res', () => {
    const card =
      'https://i.guim.co.uk/img/media/abc/master/6107.jpg?width=140&quality=85&auto=format&fit=max&s=deadbeef';
    expect(isLowResFolioImageUrl(card)).toBe(true);
    expect(isLowResFolioImageUrl('https://cdn.example.org/hero.jpg')).toBe(false);
    expect(isLowResFolioImageUrl('https://cdn.example.org/hero.jpg?width=1200')).toBe(false);
  });

  it('rewrites tiny width params to a display-sized hero URL', () => {
    const card =
      'https://i.guim.co.uk/img/media/9e68/master/6107.jpg?width=140&quality=85&auto=format&fit=max&s=71e768ed';
    const hero = upgradeFolioHeroImageUrl(card);
    const parsed = new URL(hero);
    expect(parsed.searchParams.get('width')).toBe('1200');
    expect(parsed.searchParams.get('s')).toBe('none');
    expect(parsed.searchParams.get('quality')).toBe('85');
    expect(upgradeFolioHeroImageUrl(hero)).toBe(hero);
    expect(needsFolioHeroImageDiscovery(card)).toBe(false);
  });

  it('detects and upgrades imgix-style ?w= card thumbs', () => {
    const card = 'https://images.example.org/photo.jpg?w=160&h=120&fit=crop';
    expect(isLowResFolioImageUrl(card)).toBe(true);
    const hero = upgradeFolioHeroImageUrl(card);
    expect(new URL(hero).searchParams.get('w')).toBe('1200');
    expect(new URL(hero).searchParams.get('h')).toBe('120');
    expect(needsFolioHeroImageDiscovery(card)).toBe(false);
  });

  it('detects and upgrades Cloudinary-style /w_/ path transforms', () => {
    const card = 'https://res.cloudinary.com/demo/image/upload/c_fill,w_140,h_100/sample.jpg';
    expect(isLowResFolioImageUrl(card)).toBe(true);
    const hero = upgradeFolioHeroImageUrl(card);
    expect(hero).toContain('w_1200');
    expect(hero).not.toContain('w_140');
    expect(isLowResFolioImageUrl(hero)).toBe(false);
    expect(needsFolioHeroImageDiscovery(card)).toBe(false);
  });

  it('leaves unknown full-size URLs alone', () => {
    const full = 'https://cdn.example.org/media/story-cover-master.jpg';
    expect(isLowResFolioImageUrl(full)).toBe(false);
    expect(upgradeFolioHeroImageUrl(full)).toBe(full);
    expect(needsFolioHeroImageDiscovery(full)).toBe(false);
    expect(upgradeFolioHeroImageUrl('https://cdn.example.org/x.jpg?w=900')).toBe(
      'https://cdn.example.org/x.jpg?w=900',
    );
  });

  it('flags non-rewriteable NxN path thumbs for og:image discovery', () => {
    const thumb = 'https://cdn.example.org/media/story_140x90.jpg';
    expect(isLowResFolioImageUrl(thumb)).toBe(true);
    expect(upgradeFolioHeroImageUrl(thumb)).toBe(thumb);
    expect(needsFolioHeroImageDiscovery(thumb)).toBe(true);
    expect(isLowResFolioImageUrl('https://cdn.example.org/media/story_1200x800.jpg')).toBe(false);
  });
});
