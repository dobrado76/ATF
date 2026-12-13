import { describe, expect, it } from 'vitest';
import { planSampleShip } from './demoLibraryService.js';

describe('planSampleShip', () => {
  const base = {
    packageId: 'emberforge',
    target: 'F:/demos/emberforge',
    dismissed: new Set<string>(),
    shipped: new Set<string>(),
    folderExists: false,
    folderEmpty: true,
    isOwnedDemo: false,
  };

  it('creates a sample the first time', () => {
    expect(planSampleShip(base)).toEqual({
      action: 'create',
      packageId: 'emberforge',
      target: base.target,
    });
  });

  it('skips dismissed samples', () => {
    expect(
      planSampleShip({ ...base, dismissed: new Set(['emberforge']) }),
    ).toEqual({ action: 'skip', packageId: 'emberforge', reason: 'dismissed' });
  });

  it('skips when the owned demo folder is already present', () => {
    expect(
      planSampleShip({ ...base, folderExists: true, folderEmpty: false, isOwnedDemo: true }),
    ).toEqual({ action: 'skip', packageId: 'emberforge', reason: 'present' });
  });

  it('skips already-shipped samples so deletes do not resurrect on upgrade', () => {
    expect(
      planSampleShip({ ...base, shipped: new Set(['emberforge']), folderExists: false }),
    ).toEqual({ action: 'skip', packageId: 'emberforge', reason: 'already_shipped' });
  });

  it('does not overwrite a foreign non-empty folder', () => {
    expect(
      planSampleShip({ ...base, folderExists: true, folderEmpty: false, isOwnedDemo: false }),
    ).toEqual({ action: 'skip', packageId: 'emberforge', reason: 'foreign_folder' });
  });
});
