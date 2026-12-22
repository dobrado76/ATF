import fs from 'node:fs';
import path from 'node:path';
import { serializeCanonicalJson } from '@mmg/schemas';
import { readLibrarySummary } from '@mmg/domain';
import type {
  DailyChecksActivityDto,
  DailyChecksAlertDto,
  DailyChecksCatalogueDto,
  DailyChecksCategoryDto,
  DailyChecksDayRowDto,
  DailyChecksHistoryPointDto,
  DailyChecksRadarAxisDto,
  DailyChecksResonanceDto,
  DailyChecksSnapshotDto,
} from '../shared/contracts.js';
import { libraryService } from './libraryService.js';
import { loadSettings, normalizeResonanceDomains, normalizeStrainDomains } from './settingsStore.js';
import { renameSyncWithRetry } from '@mmg/domain';

const CATALOGUE_NAME = 'catalogue.json';
const RETIRED_NAME = 'retired-activities.json';
const MONTHS_DIR = 'months';
const GLOBAL_CATEGORY_ID = 'dccat_global';
const GLOBAL_CATEGORY_TITLE = 'Global';

function requireRoot(): string {
  const root = libraryService.getRoot();
  if (!root) throw new Error('No library open');
  return root;
}

function dailyChecksRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'daily-checks');
}

function cataloguePath(libraryRoot: string): string {
  return path.join(dailyChecksRoot(libraryRoot), CATALOGUE_NAME);
}

function monthPath(libraryRoot: string, monthKey: string): string {
  return path.join(dailyChecksRoot(libraryRoot), MONTHS_DIR, `${monthKey}.json`);
}

function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function monthKeyFromDate(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function todayDay(d = new Date()): number {
  return d.getDate();
}

function daysInMonth(monthKey: string): number {
  const [ys, ms] = monthKey.split('-');
  const y = Number(ys);
  const m = Number(ms);
  return new Date(y, m, 0).getDate();
}

const SAMPLE_GLOBAL_ACTIVITIES = [
  'Exercises',
  'Walk',
  'Eat Well',
  'Cook',
  'Sleep Well',
  'Clean',
  'Groom',
  'Plan',
  'Budget',
  'Work',
  'Learn',
  'Read',
  'Write',
  'Code',
  'Inform',
  'Travel',
  'Entertain',
  'Music',
  'Dream',
  'Create',
  'Network',
  'Connect',
  'Pet',
  'Go-out',
  'Invest',
  'Meditate',
  'Innovate',
  'Grateful',
  'Celebrate',
  'Other',
] as const;

const SAMPLE_EXERCISE_ACTIVITIES = [
  'Walk',
  'Run',
  'RollerBlade',
  'Beat Saber',
  'Boxing',
  'HIIT',
  'W Bi Curl',
  'W Sh Blade',
  'W Row',
  'W Tricepts',
  'Crunches',
  'Leg lift',
  'Dance',
] as const;

function activitiesFromTitles(titles: readonly string[], idPrefix: string): DailyChecksActivityDto[] {
  return titles.map((title, i) => {
    const domain = inferDefaultDomain(title) ?? undefined;
    return domain
      ? { id: `${idPrefix}_${i + 1}`, title, domain }
      : { id: `${idPrefix}_${i + 1}`, title };
  });
}

/** Prefill matching the operator’s Excel Daily Checks sheets. */
function sampleCatalogue(): DailyChecksCatalogueDto {
  return {
    schemaVersion: '1.0.0',
    createdAt: new Date().toISOString(),
    categories: [
      {
        id: 'dccat_global',
        title: 'Global',
        activities: activitiesFromTitles(SAMPLE_GLOBAL_ACTIVITIES, 'dcact_global'),
      },
      {
        id: 'dccat_exercises',
        title: 'Exercises',
        activities: activitiesFromTitles(SAMPLE_EXERCISE_ACTIVITIES, 'dcact_exercises'),
      },
    ],
  };
}

function emptyCatalogue(): DailyChecksCatalogueDto {
  return {
    schemaVersion: '1.0.0',
    createdAt: new Date().toISOString(),
    categories: [
      {
        id: GLOBAL_CATEGORY_ID,
        title: GLOBAL_CATEGORY_TITLE,
        activities: [],
      },
    ],
  };
}

/** Excel-sample prefill is only for the operator’s Personal library — never MMG. */
function shouldPrefillSamples(libraryRoot: string): boolean {
  const summary = readLibrarySummary(libraryRoot);
  const name = (summary?.name ?? path.basename(libraryRoot)).trim().toLowerCase();
  if (!name) return false;
  if (name.includes('mmg') && !name.includes('personal')) return false;
  return name.includes('personal');
}

function initialCatalogue(libraryRoot: string): DailyChecksCatalogueDto {
  return shouldPrefillSamples(libraryRoot) ? sampleCatalogue() : emptyCatalogue();
}

function writeJsonAtomic(file: string, data: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, serializeCanonicalJson(data), 'utf8');
  renameSyncWithRetry(tmp, file);
}

function readJson<T>(file: string): T | null {
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
  } catch {
    return null;
  }
}

type MonthFile = {
  schemaVersion: string;
  month: string;
  /** day number (1–31) → checked activity ids */
  days: Record<string, string[]>;
  /** day number → activity id → free-text note */
  notes?: Record<string, Record<string, string>>;
};

/** Titles kept after catalogue delete so month ticks still report readably. */
type RetiredActivity = {
  title: string;
  categoryTitle: string;
  categoryId: string;
  retiredAt: string;
};

type RetiredActivitiesFile = {
  schemaVersion: string;
  activities: Record<string, RetiredActivity>;
};

function retiredPath(libraryRoot: string): string {
  return path.join(dailyChecksRoot(libraryRoot), RETIRED_NAME);
}

function loadRetired(libraryRoot: string): RetiredActivitiesFile {
  const raw = readJson<RetiredActivitiesFile>(retiredPath(libraryRoot));
  if (!raw || typeof raw.activities !== 'object' || !raw.activities) {
    return { schemaVersion: '1.0.0', activities: {} };
  }
  const activities: Record<string, RetiredActivity> = {};
  for (const [id, entry] of Object.entries(raw.activities)) {
    if (!entry || typeof entry !== 'object') continue;
    if (typeof entry.title !== 'string' || !entry.title.trim()) continue;
    if (typeof entry.categoryTitle !== 'string' || !entry.categoryTitle.trim()) continue;
    activities[id] = {
      title: entry.title.trim(),
      categoryTitle: entry.categoryTitle.trim(),
      categoryId: typeof entry.categoryId === 'string' ? entry.categoryId : '',
      retiredAt:
        typeof entry.retiredAt === 'string' ? entry.retiredAt : new Date().toISOString(),
    };
  }
  return { schemaVersion: '1.0.0', activities };
}

function saveRetired(libraryRoot: string, file: RetiredActivitiesFile): void {
  writeJsonAtomic(retiredPath(libraryRoot), file);
}

function retireActivities(
  libraryRoot: string,
  entries: Array<{ id: string; title: string; categoryTitle: string; categoryId: string }>,
): void {
  if (entries.length === 0) return;
  const file = loadRetired(libraryRoot);
  const at = new Date().toISOString();
  for (const e of entries) {
    file.activities[e.id] = {
      title: e.title.trim(),
      categoryTitle: e.categoryTitle.trim(),
      categoryId: e.categoryId,
      retiredAt: at,
    };
  }
  saveRetired(libraryRoot, file);
}

type ReportActivityRef = {
  title: string;
  categoryTitle: string;
  /** Live Global mirror — skipped in reports (source ticks already count). */
  isMirror: boolean;
  removed: boolean;
};

function reportActivityLookup(
  catalogue: DailyChecksCatalogueDto,
  retired: RetiredActivitiesFile,
): Map<string, ReportActivityRef> {
  const mirrorIds = globalMirrorActivityIds(catalogue);
  const map = new Map<string, ReportActivityRef>();
  for (const cat of catalogue.categories) {
    for (const act of cat.activities) {
      map.set(act.id, {
        title: act.title,
        categoryTitle: cat.title,
        isMirror: mirrorIds.has(act.id),
        removed: false,
      });
    }
  }
  for (const [id, r] of Object.entries(retired.activities)) {
    if (map.has(id)) continue;
    map.set(id, {
      title: r.title,
      categoryTitle: r.categoryTitle,
      isMirror: false,
      removed: true,
    });
  }
  return map;
}

function parseActivity(a: DailyChecksActivityDto): DailyChecksActivityDto {
  const description = typeof a.description === 'string' ? a.description.trim() : '';
  const domain = typeof a.domain === 'string' ? a.domain.trim() : '';
  const out: DailyChecksActivityDto = { id: a.id, title: a.title };
  if (description) out.description = description;
  if (domain) out.domain = domain;
  return out;
}

function titleKey(title: string): string {
  return title.trim().toLowerCase();
}

function isGlobalCategoryId(id: string): boolean {
  return id === GLOBAL_CATEGORY_ID;
}

/** Non-Global category whose title matches a Global activity title. */
function findMirrorCategory(
  catalogue: DailyChecksCatalogueDto,
  globalActivityTitle: string,
): DailyChecksCategoryDto | null {
  const key = titleKey(globalActivityTitle);
  if (!key) return null;
  return (
    catalogue.categories.find(
      (c) => !isGlobalCategoryId(c.id) && titleKey(c.title) === key,
    ) ?? null
  );
}

function globalCategory(catalogue: DailyChecksCatalogueDto): DailyChecksCategoryDto | null {
  return catalogue.categories.find((c) => isGlobalCategoryId(c.id)) ?? null;
}

function globalMirrorActivityIds(catalogue: DailyChecksCatalogueDto): Set<string> {
  const global = globalCategory(catalogue);
  if (!global) return new Set();
  const ids = new Set<string>();
  for (const act of global.activities) {
    if (findMirrorCategory(catalogue, act.title)) ids.add(act.id);
  }
  return ids;
}

/**
 * Expand raw month checks so Global mirror activities appear checked when any
 * activity in the linked category is checked. Also drops stale stored mirror ids.
 */
function effectiveCheckedIds(
  catalogue: DailyChecksCatalogueDto,
  rawCheckedIds: string[],
): string[] {
  const checked = new Set(rawCheckedIds);
  const global = globalCategory(catalogue);
  if (!global) return [...checked];
  for (const act of global.activities) {
    const mirrorCat = findMirrorCategory(catalogue, act.title);
    if (!mirrorCat) continue;
    const any = mirrorCat.activities.some((a) => checked.has(a.id));
    if (any) checked.add(act.id);
    else checked.delete(act.id);
  }
  return [...checked];
}

/** Strip persisted Global-mirror ids so the ledger stores source ticks only. */
function stripStoredMirrorIds(catalogue: DailyChecksCatalogueDto, month: MonthFile): boolean {
  const mirrorIds = globalMirrorActivityIds(catalogue);
  if (mirrorIds.size === 0) return false;
  let dirty = false;
  for (const [day, ids] of Object.entries(month.days)) {
    const next = ids.filter((id) => !mirrorIds.has(id));
    if (next.length === ids.length) continue;
    dirty = true;
    if (next.length === 0) delete month.days[day];
    else month.days[day] = next;
  }
  return dirty;
}

/**
 * Ensure reserved Global exists, is titled correctly, and is first.
 * Returns true if catalogue was mutated.
 */
function ensureGlobalCategory(catalogue: DailyChecksCatalogueDto): boolean {
  let dirty = false;
  let global = catalogue.categories.find((c) => isGlobalCategoryId(c.id));
  if (!global) {
    const byTitle = catalogue.categories.find((c) => titleKey(c.title) === 'global');
    if (byTitle) {
      byTitle.id = GLOBAL_CATEGORY_ID;
      byTitle.title = GLOBAL_CATEGORY_TITLE;
      global = byTitle;
      dirty = true;
    } else {
      global = {
        id: GLOBAL_CATEGORY_ID,
        title: GLOBAL_CATEGORY_TITLE,
        activities: [],
      };
      catalogue.categories.unshift(global);
      dirty = true;
    }
  } else if (global.title !== GLOBAL_CATEGORY_TITLE) {
    global.title = GLOBAL_CATEGORY_TITLE;
    dirty = true;
  }

  for (const c of catalogue.categories) {
    if (!isGlobalCategoryId(c.id) && titleKey(c.title) === 'global') {
      c.title = 'Global (custom)';
      dirty = true;
    }
  }

  const idx = catalogue.categories.findIndex((c) => isGlobalCategoryId(c.id));
  if (idx > 0) {
    const [g] = catalogue.categories.splice(idx, 1);
    catalogue.categories.unshift(g!);
    dirty = true;
  }
  return dirty;
}

function ensureGlobalMirrorActivity(
  catalogue: DailyChecksCatalogueDto,
  categoryTitle: string,
): boolean {
  const global = globalCategory(catalogue);
  if (!global) return false;
  const key = titleKey(categoryTitle);
  if (!key || key === 'global') return false;
  if (global.activities.some((a) => titleKey(a.title) === key)) return false;
  global.activities.push({ id: newId('dcact'), title: categoryTitle.trim() });
  return true;
}

/** Attach locked / mirrorCategoryId for the renderer (not persisted). */
function annotateCatalogue(catalogue: DailyChecksCatalogueDto): DailyChecksCatalogueDto {
  return {
    ...catalogue,
    categories: catalogue.categories.map((cat) => ({
      ...cat,
      locked: isGlobalCategoryId(cat.id),
      activities: cat.activities.map((act) => {
        if (!isGlobalCategoryId(cat.id)) {
          const { mirrorCategoryId: _drop, ...rest } = act;
          return rest;
        }
        const mirror = findMirrorCategory(catalogue, act.title);
        return { ...act, mirrorCategoryId: mirror?.id ?? null };
      }),
    })),
  };
}

function loadCatalogue(libraryRoot: string): DailyChecksCatalogueDto {
  const file = cataloguePath(libraryRoot);
  const raw = readJson<DailyChecksCatalogueDto>(file);
  if (!raw || !Array.isArray(raw.categories)) {
    const created = initialCatalogue(libraryRoot);
    ensureGlobalCategory(created);
    writeJsonAtomic(file, created);
    return created;
  }
  // Empty catalogue from an earlier build — seed samples only for Personal.
  if (raw.categories.length === 0 && shouldPrefillSamples(libraryRoot)) {
    const seeded = sampleCatalogue();
    seeded.createdAt =
      typeof raw.createdAt === 'string' ? raw.createdAt : seeded.createdAt;
    ensureGlobalCategory(seeded);
    writeJsonAtomic(file, seeded);
    return seeded;
  }
  let dirty = false;
  const categories = raw.categories.map((c) => ({
    id: c.id,
    title: c.title,
    activities: Array.isArray(c.activities)
      ? c.activities
          .filter((a) => a && typeof a.id === 'string' && typeof a.title === 'string')
          .map((a) => {
            const act = parseActivity(a);
            // Backfill domain for Personal library sample activities that predate the field.
            if (!act.domain && shouldPrefillSamples(libraryRoot)) {
              const inferred = inferDefaultDomain(act.title);
              if (inferred) {
                act.domain = inferred;
                dirty = true;
              }
            }
            return act;
          })
      : [],
  }));
  const catalogue: DailyChecksCatalogueDto = {
    schemaVersion: raw.schemaVersion || '1.0.0',
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
    categories,
  };
  if (ensureGlobalCategory(catalogue)) dirty = true;
  if (dirty) writeJsonAtomic(file, catalogue);
  return catalogue;
}

function saveCatalogue(libraryRoot: string, catalogue: DailyChecksCatalogueDto): void {
  writeJsonAtomic(cataloguePath(libraryRoot), catalogue);
}

function loadMonth(libraryRoot: string, monthKey: string): MonthFile {
  const raw = readJson<MonthFile>(monthPath(libraryRoot, monthKey));
  if (!raw || typeof raw.days !== 'object' || !raw.days) {
    return { schemaVersion: '1.0.0', month: monthKey, days: {} };
  }
  const days: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(raw.days)) {
    if (Array.isArray(v)) days[k] = v.filter((id) => typeof id === 'string');
  }
  const notes: Record<string, Record<string, string>> = {};
  if (raw.notes && typeof raw.notes === 'object') {
    for (const [dayKey, byActivity] of Object.entries(raw.notes)) {
      if (!byActivity || typeof byActivity !== 'object') continue;
      const clean: Record<string, string> = {};
      for (const [actId, note] of Object.entries(byActivity)) {
        if (typeof note === 'string' && note.trim()) clean[actId] = note.trim();
      }
      if (Object.keys(clean).length > 0) notes[dayKey] = clean;
    }
  }
  const month: MonthFile = { schemaVersion: '1.0.0', month: monthKey, days };
  if (Object.keys(notes).length > 0) month.notes = notes;
  return month;
}

function monthHasEntries(month: MonthFile): boolean {
  if (Object.values(month.days).some((ids) => ids.length > 0)) return true;
  return Object.values(month.notes ?? {}).some((n) => Object.keys(n).length > 0);
}

function saveMonth(libraryRoot: string, month: MonthFile): void {
  const file = monthPath(libraryRoot, month.month);
  if (!monthHasEntries(month)) {
    if (fs.existsSync(file)) fs.unlinkSync(file);
    return;
  }
  writeJsonAtomic(file, month);
}

function listMonthsWithData(libraryRoot: string): string[] {
  const dir = path.join(dailyChecksRoot(libraryRoot), MONTHS_DIR);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((n) => /^\d{4}-\d{2}\.json$/.test(n))
    .map((n) => n.replace(/\.json$/, ''))
    .filter((key) => monthHasEntries(loadMonth(libraryRoot, key)))
    .sort();
}

function viewableMonths(libraryRoot: string): string[] {
  const now = monthKeyFromDate();
  const withData = listMonthsWithData(libraryRoot);
  const set = new Set<string>([...withData, now]);
  return [...set].filter((m) => m <= now).sort();
}

function resolveMonth(requested: string | undefined, viewable: string[]): string {
  const now = monthKeyFromDate();
  if (requested && viewable.includes(requested)) return requested;
  return now;
}

function buildDayRows(
  monthKey: string,
  scoringActivities: DailyChecksActivityDto[],
  knownActivityIds: Set<string>,
  month: MonthFile,
  catalogue: DailyChecksCatalogueDto,
): DailyChecksDayRowDto[] {
  const now = new Date();
  const currentKey = monthKeyFromDate(now);
  const today = todayDay(now);
  const total = scoringActivities.length;
  const scoringIds = new Set(scoringActivities.map((a) => a.id));
  const count = daysInMonth(monthKey);
  const rows: DailyChecksDayRowDto[] = [];

  for (let day = 1; day <= count; day++) {
    const isFuture =
      monthKey > currentKey || (monthKey === currentKey && day > today);
    const isToday = monthKey === currentKey && day === today;
    const rawChecked = (month.days[String(day)] ?? []).filter((id) =>
      knownActivityIds.has(id),
    );
    const checkedIds = effectiveCheckedIds(catalogue, rawChecked);
    const rawNotes = month.notes?.[String(day)] ?? {};
    const notes: Record<string, string> = {};
    for (const [actId, note] of Object.entries(rawNotes)) {
      if (knownActivityIds.has(actId)) notes[actId] = note;
    }
    const scored = checkedIds.filter((id) => scoringIds.has(id));
    const scorePct =
      isFuture || total === 0 ? null : Math.round((scored.length / total) * 100);
    rows.push({
      day,
      isToday,
      isFuture,
      checkedActivityIds: checkedIds,
      notes,
      scorePct,
    });
  }
  return rows;
}

/** Calendar month key shifted by deltaMonths (e.g. -1 → previous month). */
function shiftMonthKey(monthKey: string, deltaMonths: number): string | null {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return null;
  return monthKeyFromDate(new Date(y, m - 1 + deltaMonths, 1));
}

/**
 * Check rates for the immediate previous calendar month.
 * Unchecked days count as zero so the rate is a true daily average.
 */
function buildPriorChecks(
  libraryRoot: string,
  catalogue: DailyChecksCatalogueDto,
  monthKey: string,
): { priorDayCount: number; priorCheckedDays: Record<string, number> } {
  const prevKey = shiftMonthKey(monthKey, -1);
  if (!prevKey) return { priorDayCount: 0, priorCheckedDays: {} };
  const month = loadMonth(libraryRoot, prevKey);
  const priorDayCount = daysInMonth(prevKey);
  const counts = new Map<string, number>();
  for (let day = 1; day <= priorDayCount; day++) {
    const raw = month.days[String(day)] ?? [];
    for (const id of effectiveCheckedIds(catalogue, raw)) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  const priorCheckedDays: Record<string, number> = {};
  for (const [id, n] of counts) {
    if (n > 0) priorCheckedDays[id] = n;
  }
  return { priorDayCount, priorCheckedDays };
}

function snapshot(opts?: {
  month?: string;
  categoryId?: string;
}): DailyChecksSnapshotDto {
  const root = requireRoot();
  const catalogue = loadCatalogue(root);
  const viewable = viewableMonths(root);
  const monthKey = resolveMonth(opts?.month, viewable);
  const category =
    catalogue.categories.find((c) => c.id === opts?.categoryId) ??
    catalogue.categories[0] ??
    null;
  const activities = category?.activities ?? [];
  const knownActivityIds = new Set(
    catalogue.categories.flatMap((c) => c.activities.map((a) => a.id)),
  );
  const monthFile = loadMonth(root, monthKey);
  if (stripStoredMirrorIds(catalogue, monthFile)) {
    saveMonth(root, monthFile);
  }
  const idx = viewable.indexOf(monthKey);
  const annotated = annotateCatalogue(catalogue);
  const prior = buildPriorChecks(root, annotated, monthKey);

  return {
    catalogue: annotated,
    monthKey,
    categoryId: category?.id ?? null,
    activities: annotated.categories.find((c) => c.id === category?.id)?.activities ?? [],
    days: buildDayRows(monthKey, activities, knownActivityIds, monthFile, catalogue),
    viewableMonths: viewable,
    canGoPrev: idx > 0,
    canGoNext: idx >= 0 && idx < viewable.length - 1,
    priorDayCount: prior.priorDayCount,
    priorCheckedDays: prior.priorCheckedDays,
  };
}

function addCalendarDays(monthKey: string, day: number, delta: number): { monthKey: string; day: number } {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y!, m! - 1, day);
  d.setDate(d.getDate() + delta);
  return { monthKey: monthKeyFromDate(d), day: d.getDate() };
}

function dayScorePct(
  checkedIds: string[],
  activities: DailyChecksActivityDto[],
): number | null {
  if (activities.length === 0) return null;
  const set = new Set(checkedIds);
  const n = activities.filter((a) => set.has(a.id)).length;
  return Math.round((n / activities.length) * 100);
}

/**
 * Daily Score measures only the Global category, using effective checks
 * (manual Global ticks + auto-mirrors from linked category panels).
 */
function globalScorePct(
  catalogue: DailyChecksCatalogueDto,
  rawCheckedIds: string[],
): number | null {
  const global = globalCategory(catalogue);
  if (!global || global.activities.length === 0) return null;
  const effective = effectiveCheckedIds(catalogue, rawCheckedIds);
  return dayScorePct(effective, global.activities);
}

/** Title → default domain classifier, used to backfill activities missing a domain. */
const DEFAULT_DOMAIN_CLASSIFIER: { title: string; match: RegExp }[] = [
  {
    title: 'Physical',
    match:
      /exercise|walk|eat|cook|sleep|clean|groom|run|blade|saber|box|hiit|curl|row|tricep|crunch|leg|dance|meditat|pet|go-?out/i,
  },
  {
    title: 'Creative',
    match: /write|code|create|music|dream|inform|entertain|innovat|celebrat/i,
  },
  {
    title: 'Connected',
    match: /network|connect|travel|grateful/i,
  },
  {
    title: 'Cognitive',
    match: /plan|budget|work|learn|read|invest/i,
  },
];

function inferDefaultDomain(title: string): string | null {
  for (const domain of DEFAULT_DOMAIN_CLASSIFIER) {
    if (domain.match.test(title)) return domain.title;
  }
  return null;
}

function buildResonance(input: { month: string; day: number }): DailyChecksResonanceDto {
  const root = requireRoot();
  const now = new Date();
  const currentKey = monthKeyFromDate(now);
  if (!/^\d{4}-\d{2}$/.test(input.month)) throw new Error('Invalid month');
  if (input.month > currentKey) throw new Error('Cannot inspect future months');
  if (input.day < 1 || input.day > daysInMonth(input.month)) throw new Error('Invalid day');
  if (input.month === currentKey && input.day > todayDay(now)) {
    throw new Error('Cannot inspect future days');
  }

  const catalogue = loadCatalogue(root);
  // Balance (radar + strain) and Daily Score use Global only — same pool as the
  // Global tracker row the user sees. Mirrors count via effective checks.
  const globalActs = globalCategory(catalogue)?.activities ?? [];
  const monthCache = new Map<string, MonthFile>();
  const loadCachedMonth = (key: string) => {
    let m = monthCache.get(key);
    if (!m) {
      m = loadMonth(root, key);
      monthCache.set(key, m);
    }
    return m;
  };

  const checkedFor = (monthKey: string, day: number): string[] =>
    loadCachedMonth(monthKey).days[String(day)] ?? [];

  const effectiveFor = (monthKey: string, day: number): string[] =>
    effectiveCheckedIds(catalogue, checkedFor(monthKey, day));

  const selectedEffective = effectiveFor(input.month, input.day);
  const overallScorePct = globalScorePct(catalogue, checkedFor(input.month, input.day));

  const domains = normalizeResonanceDomains(loadSettings().dailyChecksResonanceDomains);
  const byDomain = new Map<string, DailyChecksActivityDto[]>(
    domains.map((d) => [d.toLowerCase(), []]),
  );
  for (const act of globalActs) {
    const key = act.domain?.trim().toLowerCase();
    if (key && byDomain.has(key)) byDomain.get(key)!.push(act);
  }

  const radar: DailyChecksRadarAxisDto[] = domains.map((title) => ({
    id: title.toLowerCase(),
    title,
    scorePct: dayScorePct(selectedEffective, byDomain.get(title.toLowerCase()) ?? []),
  }));

  // Substrate strain: configurable balance domains with zero Global checks for 3 days.
  // No activity titles or category names are hard-coded.
  const strainDomains = normalizeStrainDomains(
    loadSettings().dailyChecksStrainDomains,
    domains,
  );
  const alerts: DailyChecksAlertDto[] = [];
  const strained: string[] = [];
  for (const domainTitle of strainDomains) {
    const acts = byDomain.get(domainTitle.toLowerCase()) ?? [];
    if (acts.length === 0) continue;
    let missingStreak = 0;
    for (let back = 0; back < 3; back++) {
      const point = addCalendarDays(input.month, input.day, -back);
      if (point.monthKey > currentKey) break;
      if (point.monthKey === currentKey && point.day > todayDay(now)) break;
      const checked = new Set(effectiveFor(point.monthKey, point.day));
      if (acts.some((a) => checked.has(a.id))) break;
      missingStreak += 1;
    }
    if (missingStreak >= 3) strained.push(domainTitle);
  }
  if (strained.length > 0) {
    const isActiveDay = input.month === currentKey && input.day === todayDay(now);
    const listed =
      strained.length === 1
        ? strained[0]!
        : strained.length === 2
          ? `${strained[0]} and ${strained[1]}`
          : `${strained.slice(0, -1).join(', ')}, and ${strained[strained.length - 1]}`;
    alerts.push({
      id: 'substrate-strain',
      severity: 'warning',
      message: 'Diagnostic: Substrate degradation [Impedance: High]',
      causes: strained,
      isActiveDay,
      detail: isActiveDay
        ? `Recovery protocol: Register at least one activity tagged ${listed} in the ` +
          'current day to interrupt the 3-day absence condition.'
        : `Historical analysis: no activity tagged ${listed} was recorded for 3 consecutive ` +
          'days ending on this date. This diagnosis reflects the ledger for that period and ' +
          'changes only if those historical entries are corrected.',
    });
  }

  const history: DailyChecksHistoryPointDto[] = [];
  for (let back = 29; back >= 0; back--) {
    const point = addCalendarDays(input.month, input.day, -back);
    const isFuture =
      point.monthKey > currentKey ||
      (point.monthKey === currentKey && point.day > todayDay(now));
    const checked = isFuture ? [] : checkedFor(point.monthKey, point.day);
    history.push({
      dayKey: `${point.monthKey}-${String(point.day).padStart(2, '0')}`,
      label: String(point.day),
      scorePct: isFuture ? null : globalScorePct(catalogue, checked),
    });
  }

  const [y, m] = input.month.split('-').map(Number);
  const dayDate = new Date(y!, m! - 1, input.day);
  const dayLabel = dayDate.toLocaleString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  return {
    monthKey: input.month,
    day: input.day,
    dayLabel,
    overallScorePct,
    radar,
    alerts,
    history,
  };
}

export const dailyChecksService = {
  getSnapshot(opts?: { month?: string; categoryId?: string }): DailyChecksSnapshotDto {
    return snapshot(opts);
  },

  upsertCategory(input: { id?: string; title: string }): DailyChecksSnapshotDto {
    const root = requireRoot();
    const title = input.title.trim();
    if (!title) throw new Error('Category title required');
    if (titleKey(title) === 'global') {
      throw new Error('“Global” is reserved and cannot be used as a category name');
    }
    const catalogue = loadCatalogue(root);
    if (input.id) {
      if (isGlobalCategoryId(input.id)) {
        throw new Error('The Global category cannot be renamed');
      }
      const cat = catalogue.categories.find((c) => c.id === input.id);
      if (!cat) throw new Error('Category not found');
      const oldTitle = cat.title;
      cat.title = title;
      const global = globalCategory(catalogue);
      if (global) {
        const mirrorAct = global.activities.find(
          (a) => titleKey(a.title) === titleKey(oldTitle),
        );
        if (mirrorAct) {
          const conflict = global.activities.some(
            (a) => a.id !== mirrorAct.id && titleKey(a.title) === titleKey(title),
          );
          if (!conflict) mirrorAct.title = title;
        }
      }
    } else {
      catalogue.categories.push({
        id: newId('dccat'),
        title,
        activities: [],
      });
      ensureGlobalMirrorActivity(catalogue, title);
    }
    ensureGlobalCategory(catalogue);
    saveCatalogue(root, catalogue);
    const categoryId = input.id ?? catalogue.categories[catalogue.categories.length - 1]!.id;
    return snapshot({ categoryId });
  },

  deleteCategory(categoryId: string): DailyChecksSnapshotDto {
    const root = requireRoot();
    if (isGlobalCategoryId(categoryId)) {
      throw new Error('The Global category cannot be deleted');
    }
    const catalogue = loadCatalogue(root);
    const cat = catalogue.categories.find((c) => c.id === categoryId);
    if (!cat) throw new Error('Category not found');
    retireActivities(
      root,
      cat.activities.map((a) => ({
        id: a.id,
        title: a.title,
        categoryTitle: cat.title,
        categoryId: cat.id,
      })),
    );
    catalogue.categories = catalogue.categories.filter((c) => c.id !== categoryId);
    ensureGlobalCategory(catalogue);
    saveCatalogue(root, catalogue);
    return snapshot({});
  },

  upsertActivity(input: {
    categoryId: string;
    id?: string;
    title: string;
    description?: string;
    domain?: string;
  }): DailyChecksSnapshotDto {
    const root = requireRoot();
    const title = input.title.trim();
    if (!title) throw new Error('Activity title required');
    const description =
      typeof input.description === 'string' ? input.description.trim() : '';
    const domains = normalizeResonanceDomains(loadSettings().dailyChecksResonanceDomains);
    const domainRaw = typeof input.domain === 'string' ? input.domain.trim() : '';
    const domain =
      domainRaw && domains.some((d) => d.toLowerCase() === domainRaw.toLowerCase())
        ? domains.find((d) => d.toLowerCase() === domainRaw.toLowerCase())!
        : '';
    const catalogue = loadCatalogue(root);
    const cat = catalogue.categories.find((c) => c.id === input.categoryId);
    if (!cat) throw new Error('Category not found');
    if (input.id) {
      const act = cat.activities.find((a) => a.id === input.id);
      if (!act) throw new Error('Activity not found');
      act.title = title;
      if (description) act.description = description;
      else delete act.description;
      if (domain) act.domain = domain;
      else delete act.domain;
    } else {
      const created: DailyChecksActivityDto = { id: newId('dcact'), title };
      if (description) created.description = description;
      if (domain) created.domain = domain;
      cat.activities.push(created);
    }
    saveCatalogue(root, catalogue);
    return snapshot({ categoryId: input.categoryId });
  },

  deleteActivity(input: { categoryId: string; activityId: string }): DailyChecksSnapshotDto {
    const root = requireRoot();
    const catalogue = loadCatalogue(root);
    const cat = catalogue.categories.find((c) => c.id === input.categoryId);
    if (!cat) throw new Error('Category not found');
    const act = cat.activities.find((a) => a.id === input.activityId);
    if (!act) throw new Error('Activity not found');
    retireActivities(root, [
      {
        id: act.id,
        title: act.title,
        categoryTitle: cat.title,
        categoryId: cat.id,
      },
    ]);
    cat.activities = cat.activities.filter((a) => a.id !== input.activityId);
    saveCatalogue(root, catalogue);
    return snapshot({ categoryId: input.categoryId });
  },

  reorderActivities(input: {
    categoryId: string;
    orderedIds: string[];
  }): DailyChecksSnapshotDto {
    const root = requireRoot();
    const catalogue = loadCatalogue(root);
    const cat = catalogue.categories.find((c) => c.id === input.categoryId);
    if (!cat) throw new Error('Category not found');
    const byId = new Map(cat.activities.map((a) => [a.id, a]));
    const seen = new Set<string>();
    const next: typeof cat.activities = [];
    for (const id of input.orderedIds) {
      const act = byId.get(id);
      if (!act || seen.has(id)) continue;
      next.push(act);
      seen.add(id);
    }
    // Keep any activities missing from orderedIds at the end (defensive).
    for (const act of cat.activities) {
      if (!seen.has(act.id)) next.push(act);
    }
    if (next.length !== cat.activities.length) {
      throw new Error('Invalid activity order');
    }
    cat.activities = next;
    saveCatalogue(root, catalogue);
    return snapshot({ categoryId: input.categoryId });
  },

  reorderCategories(input: { orderedIds: string[] }): DailyChecksSnapshotDto {
    const root = requireRoot();
    const catalogue = loadCatalogue(root);
    const byId = new Map(catalogue.categories.map((c) => [c.id, c]));
    const seen = new Set<string>();
    const next: typeof catalogue.categories = [];
    for (const id of input.orderedIds) {
      const cat = byId.get(id);
      if (!cat || seen.has(id)) continue;
      next.push(cat);
      seen.add(id);
    }
    for (const cat of catalogue.categories) {
      if (!seen.has(cat.id)) next.push(cat);
    }
    if (next.length !== catalogue.categories.length) {
      throw new Error('Invalid category order');
    }
    catalogue.categories = next;
    ensureGlobalCategory(catalogue);
    saveCatalogue(root, catalogue);
    return snapshot({});
  },

  /**
   * Sync a balance-category rename in Settings to the active library's activities.
   * Case-insensitive match on the old name; returns how many activities changed.
   */
  renameDomain(input: { from: string; to: string }): number {
    const from = input.from.trim();
    const to = input.to.trim();
    if (!from || !to || from === to) return 0;
    const root = libraryService.getRoot();
    if (!root) return 0;
    const catalogue = loadCatalogue(root);
    const fromKey = from.toLowerCase();
    let changed = 0;
    for (const cat of catalogue.categories) {
      for (const act of cat.activities) {
        if (act.domain?.trim().toLowerCase() === fromKey && act.domain !== to) {
          act.domain = to;
          changed += 1;
        }
      }
    }
    if (changed > 0) saveCatalogue(root, catalogue);
    return changed;
  },

  toggle(input: {
    month: string;
    day: number;
    activityId: string;
    categoryId?: string;
  }): DailyChecksSnapshotDto {
    const root = requireRoot();
    const now = new Date();
    const currentKey = monthKeyFromDate(now);
    if (input.month > currentKey) throw new Error('Cannot check future months');
    if (input.month === currentKey && input.day > todayDay(now)) {
      throw new Error('Cannot check future days');
    }
    if (input.day < 1 || input.day > daysInMonth(input.month)) {
      throw new Error('Invalid day');
    }

    const catalogue = loadCatalogue(root);
    const global = globalCategory(catalogue);
    const mirrorAct = global?.activities.find((a) => a.id === input.activityId);
    if (mirrorAct) {
      const mirrorCat = findMirrorCategory(catalogue, mirrorAct.title);
      if (mirrorCat) {
        throw new Error(
          `“${mirrorAct.title}” is auto-driven by the ${mirrorCat.title} category and cannot be ticked manually`,
        );
      }
    }

    const month = loadMonth(root, input.month);
    const key = String(input.day);
    const set = new Set(month.days[key] ?? []);
    if (set.has(input.activityId)) set.delete(input.activityId);
    else set.add(input.activityId);
    // Never persist Global mirror ids.
    for (const id of globalMirrorActivityIds(catalogue)) set.delete(id);
    if (set.size === 0) delete month.days[key];
    else month.days[key] = [...set];
    saveMonth(root, month);
    return snapshot({ month: input.month, categoryId: input.categoryId });
  },

  /** Check or uncheck every activity of one category (or all categories) for a day. */
  setDay(input: {
    month: string;
    day: number;
    categoryId?: string;
    checked: boolean;
  }): DailyChecksSnapshotDto {
    const root = requireRoot();
    const now = new Date();
    const currentKey = monthKeyFromDate(now);
    if (input.month > currentKey) throw new Error('Cannot check future months');
    if (input.month === currentKey && input.day > todayDay(now)) {
      throw new Error('Cannot check future days');
    }
    if (input.day < 1 || input.day > daysInMonth(input.month)) {
      throw new Error('Invalid day');
    }

    const catalogue = loadCatalogue(root);
    const targets = input.categoryId
      ? catalogue.categories.filter((c) => c.id === input.categoryId)
      : catalogue.categories;
    if (input.categoryId && targets.length === 0) throw new Error('Category not found');
    const mirrorIds = globalMirrorActivityIds(catalogue);
    // Select All on Global (or all) skips auto-driven mirror activities.
    const targetIds = new Set(
      targets.flatMap((c) => c.activities.map((a) => a.id)).filter((id) => !mirrorIds.has(id)),
    );

    const month = loadMonth(root, input.month);
    const key = String(input.day);
    // Preserve checks belonging to categories outside the target set.
    const others = (month.days[key] ?? []).filter((id) => !targetIds.has(id) && !mirrorIds.has(id));
    const next = input.checked ? [...others, ...targetIds] : others;
    if (next.length === 0) delete month.days[key];
    else month.days[key] = next;
    saveMonth(root, month);
    return snapshot({ month: input.month, categoryId: input.categoryId });
  },

  /** Set or clear the free-text note attached to a day+activity tick. */
  setNote(input: {
    month: string;
    day: number;
    activityId: string;
    note: string;
    categoryId?: string;
  }): DailyChecksSnapshotDto {
    const root = requireRoot();
    const now = new Date();
    const currentKey = monthKeyFromDate(now);
    if (input.month > currentKey) throw new Error('Cannot annotate future months');
    if (input.month === currentKey && input.day > todayDay(now)) {
      throw new Error('Cannot annotate future days');
    }
    if (input.day < 1 || input.day > daysInMonth(input.month)) {
      throw new Error('Invalid day');
    }

    const month = loadMonth(root, input.month);
    const key = String(input.day);
    const note = input.note.trim();
    const notes = { ...(month.notes ?? {}) };
    const dayNotes = { ...(notes[key] ?? {}) };
    if (note) dayNotes[input.activityId] = note;
    else delete dayNotes[input.activityId];
    if (Object.keys(dayNotes).length === 0) delete notes[key];
    else notes[key] = dayNotes;
    if (Object.keys(notes).length === 0) delete month.notes;
    else month.notes = notes;
    saveMonth(root, month);
    return snapshot({ month: input.month, categoryId: input.categoryId });
  },

  resonance(input: { month: string; day: number }): DailyChecksResonanceDto {
    return buildResonance(input);
  },

  /**
   * Markdown monthly report for Daily Checks.
   * Uses the month ledger (not only the live catalogue), so ticks for activities
   * later removed from the tracker still appear. Skips empty days and Global mirrors.
   */
  monthlyReport(monthKey: string): { title: string; markdown: string } {
    if (!/^\d{4}-\d{2}$/.test(monthKey)) throw new Error('Invalid month');
    const root = requireRoot();
    const catalogue = loadCatalogue(root);
    const monthFile = loadMonth(root, monthKey);
    const lookup = reportActivityLookup(catalogue, loadRetired(root));
    const [ys, ms] = monthKey.split('-').map(Number);
    const monthTitle = new Date(ys!, ms! - 1, 1).toLocaleString(undefined, {
      month: 'long',
      year: 'numeric',
    });
    const now = new Date();
    const currentKey = monthKeyFromDate(now);
    const today = todayDay(now);
    const lines: string[] = [
      `# Daily Checks — ${monthTitle}`,
      ``,
      `Generated ${now.toISOString()}`,
      ``,
    ];

    let reportedDays = 0;
    const dayCount = daysInMonth(monthKey);
    for (let day = 1; day <= dayCount; day++) {
      const isFuture =
        monthKey > currentKey || (monthKey === currentKey && day > today);
      if (isFuture) continue;

      const rawIds = monthFile.days[String(day)] ?? [];
      const dayNotes = monthFile.notes?.[String(day)] ?? {};
      type PlainGroup = { category: string; titles: string[] };
      type NotedItem = { category: string; title: string; note: string };
      const plainByCategory = new Map<string, string[]>();
      const notedItems: NotedItem[] = [];
      const seen = new Set<string>();

      for (const id of rawIds) {
        if (seen.has(id)) continue;
        seen.add(id);
        const ref = lookup.get(id) ?? {
          title: 'Removed activity',
          categoryTitle: 'Removed',
          isMirror: false,
          removed: true,
        };
        if (ref.isMirror) continue;
        const title = ref.removed ? `${ref.title} (removed)` : ref.title;
        const note = dayNotes[id]?.trim() ?? '';
        if (note) {
          notedItems.push({
            category: ref.categoryTitle,
            title,
            note,
          });
        } else {
          const list = plainByCategory.get(ref.categoryTitle) ?? [];
          list.push(title);
          plainByCategory.set(ref.categoryTitle, list);
        }
      }

      // Notes on tick ids that somehow lack a checked entry still belong in the report.
      for (const [id, noteRaw] of Object.entries(dayNotes)) {
        if (seen.has(id)) continue;
        const note = noteRaw.trim();
        if (!note) continue;
        const ref = lookup.get(id) ?? {
          title: 'Removed activity',
          categoryTitle: 'Removed',
          isMirror: false,
          removed: true,
        };
        if (ref.isMirror) continue;
        seen.add(id);
        notedItems.push({
          category: ref.categoryTitle,
          title: ref.removed ? `${ref.title} (removed)` : ref.title,
          note,
        });
      }

      const plainGroups: PlainGroup[] = [...plainByCategory.entries()].map(
        ([category, titles]) => ({ category, titles }),
      );
      if (plainGroups.length === 0 && notedItems.length === 0) continue;
      reportedDays += 1;

      const dayDate = new Date(ys!, ms! - 1, day);
      const dayHeading = dayDate.toLocaleString(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      });
      lines.push(`## ${dayHeading}`);
      lines.push(``);

      if (plainGroups.length > 0) {
        lines.push(`**Done:**`);
        for (const g of plainGroups) {
          lines.push(`- **${g.category}:** ${g.titles.join(', ')}`);
        }
        lines.push(``);
      }

      if (notedItems.length > 0) {
        lines.push(`**With notes:**`);
        for (const item of notedItems) {
          lines.push(`- **${item.category} · ${item.title}:** ${item.note}`);
        }
        lines.push(``);
      }
    }

    if (reportedDays === 0) {
      lines.push(`_No days with ticks in this month._`);
      lines.push(``);
    } else {
      lines.push(`---`);
      lines.push(``);
      lines.push(`${reportedDays} day${reportedDays === 1 ? '' : 's'} with activity.`);
      lines.push(``);
    }

    return {
      title: `Daily Checks — ${monthTitle}`,
      markdown: lines.join('\n'),
    };
  },
};
