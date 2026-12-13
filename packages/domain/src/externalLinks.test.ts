import { describe, expect, it } from 'vitest';
import {
  applyExternalLinks,
  externalLinksFromRecord,
  LEGACY_EXTERNAL_FOLDER_ID,
  primaryOpenLinkFromRecord,
} from './externalLinks.js';

describe('externalLinksFromRecord', () => {
  it('keeps folder, file, url, and github links and folds in a legacy folder', () => {
    const links = externalLinksFromRecord({
      externalAssetFolder: 'D:\\drafts\\paper',
      links: [
        { id: 'site', kind: 'url', value: 'https://example.com/paper' },
        { id: 'repo', kind: 'github_repo', value: 'mmg/paper', label: 'Source' },
        { id: 'doc', kind: 'document', value: 'mmg://documents/a/b' },
        { id: 'blank', kind: 'url', value: '  ' },
      ],
    });
    expect(links).toEqual([
      { id: 'site', kind: 'url', value: 'https://example.com/paper' },
      { id: 'repo', kind: 'github_repo', value: 'mmg/paper', label: 'Source' },
      { id: LEGACY_EXTERNAL_FOLDER_ID, kind: 'external_folder', value: 'D:\\drafts\\paper' },
    ]);
  });

  it('does not repeat a folder that is already a link', () => {
    const links = externalLinksFromRecord({
      externalAssetFolder: 'D:/drafts/paper/',
      links: [{ id: 'folder', kind: 'external_folder', value: 'd:\\drafts\\paper' }],
    });
    expect(links).toEqual([{ id: 'folder', kind: 'external_folder', value: 'd:\\drafts\\paper' }]);
  });
});

describe('applyExternalLinks', () => {
  it('replaces external links and keeps document and LSM links', () => {
    const applied = applyExternalLinks(
      [
        { id: 'doc', kind: 'document', value: 'mmg://documents/a/b' },
        { id: 'lsm', kind: 'lsm_project', value: 'D:\\lsm\\book' },
        { id: 'old', kind: 'url', value: 'https://old.example' },
      ],
      [
        { id: 'site', kind: 'url', value: ' https://example.com ' },
        { id: 'empty', kind: 'github_repo', value: '  ' },
      ],
    );
    expect(applied.externalAssetFolder).toBeNull();
    expect(applied.links).toEqual([
      { id: 'doc', kind: 'document', value: 'mmg://documents/a/b' },
      { id: 'lsm', kind: 'lsm_project', value: 'D:\\lsm\\book' },
      { id: 'site', kind: 'url', value: 'https://example.com' },
    ]);
  });

  it('keeps the first folder on the legacy folder field', () => {
    const applied = applyExternalLinks([], [
      { id: 'repo', kind: 'github_repo', value: 'mmg/paper' },
      { id: 'folder', kind: 'external_folder', value: ' D:\\drafts\\paper ' },
    ]);
    expect(applied.externalAssetFolder).toBe('D:\\drafts\\paper');
    expect(applied.links).toEqual([
      { id: 'repo', kind: 'github_repo', value: 'mmg/paper' },
      { id: 'folder', kind: 'external_folder', value: 'D:\\drafts\\paper' },
    ]);
  });

  it('clears the list when every external value is blank and nothing else remains', () => {
    expect(applyExternalLinks([{ id: 'old', kind: 'external_file', value: 'D:\\a.txt' }], [])).toEqual({
      links: null,
      externalAssetFolder: null,
    });
  });
});

describe('primaryOpenLinkFromRecord', () => {
  it('prefers a catalogue document over a website, and a website over a folder', () => {
    expect(
      primaryOpenLinkFromRecord({
        externalAssetFolder: 'D:\\drafts',
        links: [
          { id: 'site', kind: 'url', value: 'https://example.com' },
          { id: 'doc', kind: 'document', value: 'mmg://documents/preview/notes' },
          { id: 'lsm', kind: 'lsm_project', value: 'D:\\lsm' },
        ],
      }),
    ).toEqual({ id: 'doc', kind: 'document', value: 'mmg://documents/preview/notes' });

    expect(
      primaryOpenLinkFromRecord({
        links: [
          { id: 'folder', kind: 'external_folder', value: 'D:\\drafts' },
          { id: 'site', kind: 'url', value: 'https://example.com' },
        ],
      })?.kind,
    ).toBe('url');
  });

  it('uses the legacy folder when that is the only destination', () => {
    expect(primaryOpenLinkFromRecord({ externalAssetFolder: 'D:\\drafts' })).toEqual({
      id: LEGACY_EXTERNAL_FOLDER_ID,
      kind: 'external_folder',
      value: 'D:\\drafts',
    });
  });

  it('returns nothing when the asset has no openable link', () => {
    expect(primaryOpenLinkFromRecord({ links: [{ id: 'lsm', kind: 'lsm_project', value: 'D:\\lsm' }] })).toBeUndefined();
  });
});
