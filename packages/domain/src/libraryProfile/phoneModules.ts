import { NAV_GROUPS, type NavGroupId } from './navGroups.js';
import { LIBRARY_MODULES } from './modules.js';

/**
 * Phone More catalog — module id → Phone route, aligned with LIBRARY_MODULES.
 * Tab-primary surfaces (Home/Chat/Tasks/News) are marked so More does not duplicate them
 * as first-page noise; Show more may still deep-link to Tasks.
 */

export type PhoneModuleTier = 'primary' | 'secondary' | 'desktop_hint' | 'tab';

export type PhoneModuleSurface = {
  /** LIBRARY_MODULES id when applicable; phone-only ids use a stable slug. */
  moduleId: string;
  label: string;
  phoneRoute: string;
  tier: PhoneModuleTier;
  /** Nav group when the module is a sidebar module; otherwise a Phone section bucket. */
  section: NavGroupId | 'utility';
  /** Lucide-friendly token used by the Phone drawer. */
  icon: string;
  /** Semantic accent for the tile icon. */
  iconColor: string;
};

/**
 * Single source of truth for Phone More tiles.
 * Primary = first page; secondary = Show more; desktop_hint = honest Desktop-primary note;
 * tab = bottom-nav primary (optional Show more deep link only).
 */
export const PHONE_MODULE_SURFACES: readonly PhoneModuleSurface[] = [
  // Work peers (primary) — Sprints / Board / Gantt / Agenda
  {
    moduleId: 'sprints',
    label: 'Sprints',
    phoneRoute: '/phone/sprints',
    tier: 'primary',
    section: 'work',
    icon: 'Timer',
    iconColor: '#4ade80',
  },
  {
    moduleId: 'boards',
    label: 'Board',
    phoneRoute: '/phone/boards',
    tier: 'primary',
    section: 'work',
    icon: 'Briefcase',
    iconColor: '#c4a484',
  },
  {
    moduleId: 'gantt',
    label: 'Gantt',
    phoneRoute: '/phone/gantt',
    tier: 'primary',
    section: 'work',
    icon: 'Waypoints',
    iconColor: '#38bdf8',
  },
  {
    moduleId: 'calendar',
    label: 'Agenda',
    phoneRoute: '/phone/calendar',
    tier: 'primary',
    section: 'work',
    icon: 'Calendar',
    iconColor: '#fb7185',
  },
  {
    moduleId: 'jarvis',
    label: 'Jarvis',
    phoneRoute: '/phone/jarvis',
    tier: 'primary',
    section: 'command',
    icon: 'MessageCircle',
    iconColor: '#34d399',
  },
  {
    moduleId: 'wiki',
    label: 'Wiki',
    phoneRoute: '/phone/wiki',
    tier: 'primary',
    section: 'knowledge',
    icon: 'BookOpen',
    iconColor: '#60a5fa',
  },
  {
    moduleId: 'projects',
    label: 'Projects & IPs',
    phoneRoute: '/phone/projects',
    tier: 'primary',
    section: 'work',
    icon: 'FolderKanban',
    iconColor: '#a78bfa',
  },
  {
    moduleId: 'memory-explorer',
    label: 'Memory',
    phoneRoute: '/phone/memory',
    tier: 'primary',
    section: 'knowledge',
    icon: 'Brain',
    iconColor: '#34d399',
  },
  {
    moduleId: 'approvals',
    label: 'Approvals',
    phoneRoute: '/phone/approvals',
    tier: 'primary',
    section: 'utility',
    icon: 'ShieldCheck',
    iconColor: '#f59e0b',
  },
  {
    moduleId: 'deliverables',
    label: 'Deliverables',
    phoneRoute: '/phone/deliverables',
    tier: 'primary',
    section: 'command',
    icon: 'FileCheck2',
    iconColor: '#38bdf8',
  },
  {
    moduleId: 'blogs',
    label: 'Blogs',
    phoneRoute: '/phone/blogs',
    tier: 'primary',
    section: 'knowledge',
    icon: 'FileText',
    iconColor: '#c084fc',
  },
  {
    moduleId: 'search',
    label: 'Search',
    phoneRoute: '/phone/search',
    tier: 'primary',
    section: 'knowledge',
    icon: 'Search',
    iconColor: '#94a3b8',
  },

  // Secondary — Show more
  {
    moduleId: 'tasks',
    label: 'Tasks',
    phoneRoute: '/phone/tasks',
    tier: 'tab',
    section: 'work',
    icon: 'CheckSquare',
    iconColor: '#fb923c',
  },
  {
    moduleId: 'daily-checks',
    label: 'Daily Checks',
    phoneRoute: '/phone/daily-checks',
    tier: 'secondary',
    section: 'work',
    icon: 'CheckSquare',
    iconColor: '#4ade80',
  },
  {
    moduleId: 'jobs',
    label: 'Jobs',
    phoneRoute: '/phone/jobs',
    tier: 'secondary',
    section: 'work',
    icon: 'HardDrive',
    iconColor: '#67e8f9',
  },
  {
    moduleId: 'review-board',
    label: 'Review Board',
    phoneRoute: '/phone/review-board',
    tier: 'secondary',
    section: 'org',
    icon: 'Glasses',
    iconColor: '#fda4af',
  },
  {
    moduleId: 'campaigns',
    label: 'Campaigns',
    phoneRoute: '/phone/campaigns',
    tier: 'secondary',
    section: 'market',
    icon: 'Megaphone',
    iconColor: '#f87171',
  },
  {
    moduleId: 'news',
    label: 'News',
    phoneRoute: '/phone/news',
    tier: 'tab',
    section: 'market',
    icon: 'Newspaper',
    iconColor: '#38bdf8',
  },
  {
    moduleId: 'channels',
    label: 'Channels',
    phoneRoute: '/phone/channels',
    tier: 'secondary',
    section: 'market',
    icon: 'MessagesSquare',
    iconColor: '#67e8f9',
  },
  {
    moduleId: 'coverage',
    label: 'Coverage',
    phoneRoute: '/phone/coverage',
    tier: 'secondary',
    section: 'market',
    icon: 'Radar',
    iconColor: '#2dd4bf',
  },
  {
    moduleId: 'metrics',
    label: 'Metrics',
    phoneRoute: '/phone/metrics',
    tier: 'secondary',
    section: 'command',
    icon: 'Gauge',
    iconColor: '#34d399',
  },
  {
    moduleId: 'reports',
    label: 'Reports',
    phoneRoute: '/phone/reports',
    tier: 'secondary',
    section: 'command',
    icon: 'FileBarChart',
    iconColor: '#60a5fa',
  },
  {
    moduleId: 'media',
    label: 'Media Manager',
    phoneRoute: '/phone/media',
    tier: 'secondary',
    section: 'studio',
    icon: 'Images',
    iconColor: '#a78bfa',
  },
  {
    moduleId: 'video-studio',
    label: 'Video Studio',
    phoneRoute: '/phone/video-studio',
    tier: 'desktop_hint',
    section: 'studio',
    icon: 'Clapperboard',
    iconColor: '#f472b6',
  },
];

const BY_MODULE = new Map(PHONE_MODULE_SURFACES.map((item) => [item.moduleId, item]));

export function phoneSurfaceByModuleId(moduleId: string): PhoneModuleSurface | undefined {
  return BY_MODULE.get(moduleId);
}

export function phonePrimarySurfaces(): PhoneModuleSurface[] {
  return PHONE_MODULE_SURFACES.filter((item) => item.tier === 'primary');
}

export function phoneShowMoreSurfaces(): PhoneModuleSurface[] {
  return PHONE_MODULE_SURFACES.filter(
    (item) => item.tier === 'secondary' || item.tier === 'desktop_hint' || item.tier === 'tab',
  );
}

export function phoneMoreActivePrefixes(): string[] {
  return [...new Set(PHONE_MODULE_SURFACES.map((item) => item.phoneRoute.split('?')[0]!))];
}

export function phoneSectionLabel(section: PhoneModuleSurface['section']): string {
  if (section === 'utility') return 'Utility';
  return NAV_GROUPS.find((g) => g.id === section)?.label ?? section;
}

/** Guard: every non-phone-only surface with a LIBRARY_MODULES id still exists there. */
export function phoneSurfacesAlignedWithLibraryModules(): string[] {
  const libraryIds = new Set(LIBRARY_MODULES.map((m) => m.id));
  const phoneOnly = new Set(['approvals']);
  return PHONE_MODULE_SURFACES.filter(
    (item) => !phoneOnly.has(item.moduleId) && !libraryIds.has(item.moduleId),
  ).map((item) => item.moduleId);
}
