import { describe, expect, it } from 'vitest';
import {
  phonePrimarySurfaces,
  phoneShowMoreSurfaces,
  phoneSurfacesAlignedWithLibraryModules,
  PHONE_MODULE_SURFACES,
} from './phoneModules.js';

describe('phoneModules catalog', () => {
  it('keeps Board and Gantt on the primary More page with Work peers', () => {
    const primary = phonePrimarySurfaces();
    const ids = primary.map((t) => t.moduleId);
    expect(ids).toContain('boards');
    expect(ids).toContain('gantt');
    expect(ids).toContain('sprints');
    expect(ids).toContain('calendar');
    const workPeers = ids.filter((id) => ['sprints', 'boards', 'gantt', 'calendar'].includes(id));
    expect(workPeers).toEqual(['sprints', 'boards', 'gantt', 'calendar']);
  });

  it('exposes Show more surfaces for remaining Phone-viable Desktop modules', () => {
    const moreIds = phoneShowMoreSurfaces().map((t) => t.moduleId);
    for (const id of [
      'daily-checks',
      'jobs',
      'review-board',
      'campaigns',
      'channels',
      'coverage',
      'metrics',
      'reports',
      'media',
      'video-studio',
      'tasks',
    ]) {
      expect(moreIds).toContain(id);
    }
  });

  it('keeps Phone route prefixes even though ATF v1 is desktop-only', () => {
    expect(PHONE_MODULE_SURFACES.every((t) => t.phoneRoute.startsWith('/phone/'))).toBe(true);
    expect(Array.isArray(phoneSurfacesAlignedWithLibraryModules())).toBe(true);
  });
});
