import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import {
  backupLibrary,
  restoreLibrary,
  migrateLibrarySchema,
  classifyAvailability,
  detectConflictCopies,
  type SourceAvailability,
} from '@mmg/domain';
import { libraryService } from './libraryService.js';
import { loadSettings, saveSettings } from './settingsStore.js';

export interface SafeModeState {
  safeMode: boolean;
  reasons: string[];
}

export interface SourceAvailabilityRow {
  sourceId: string;
  title?: string;
  location: string;
  availability: SourceAvailability;
}

class SystemService {
  /** Safe mode trips when the index reports critical/malformed findings or conflict copies exist. */
  safeMode(): SafeModeState {
    const reasons: string[] = [];
    try {
      const index = libraryService.getIndex();
      const critical = index.findings.filter((f) => f.severity === 'critical');
      if (critical.length > 0) reasons.push(`${critical.length} critical validation finding(s)`);
      const conflicts = this.conflictCopies();
      if (conflicts.length > 0) reasons.push(`${conflicts.length} sync conflict copy file(s)`);
    } catch (err) {
      reasons.push(err instanceof Error ? err.message : String(err));
    }
    const setting = loadSettings();
    if (setting.safeMode) reasons.push('Safe mode enabled in settings');
    return { safeMode: reasons.length > 0, reasons };
  }

  setSafeMode(enabled: boolean): SafeModeState {
    saveSettings({ safeMode: enabled });
    return this.safeMode();
  }

  backup(label?: string): { ok: boolean; message: string; backupRoot?: string } {
    try {
      const root = libraryService.assertOpen();
      const backupParent = path.join(app.getPath('userData'), 'backups');
      fs.mkdirSync(backupParent, { recursive: true });
      const result = backupLibrary({ libraryRoot: root, backupParent, label });
      return { ok: true, message: `Backed up ${result.fileCount} files`, backupRoot: result.backupRoot };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  }

  listBackups(): Array<{ name: string; path: string; createdAt: string }> {
    const backupParent = path.join(app.getPath('userData'), 'backups');
    if (!fs.existsSync(backupParent)) return [];
    return fs
      .readdirSync(backupParent, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => {
        const full = path.join(backupParent, e.name);
        let createdAt = '';
        try {
          createdAt = fs.statSync(full).birthtime.toISOString();
        } catch {
          createdAt = '';
        }
        return { name: e.name, path: full, createdAt };
      })
      .sort((a, b) => b.name.localeCompare(a.name));
  }

  restore(backupRoot: string, force = false): { ok: boolean; message: string } {
    try {
      const root = libraryService.assertOpen();
      const result = restoreLibrary({ backupRoot, targetRoot: root, force });
      libraryService.rebuild();
      return { ok: true, message: `Restored ${result.fileCount} files` };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  }

  migrate(): { ok: boolean; message: string } {
    try {
      const root = libraryService.assertOpen();
      const report = migrateLibrarySchema(root);
      return { ok: true, message: `Migrated ${report.changed} item(s): ${report.notes.join('; ') || 'no changes'}` };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  }

  /** Source availability across the library, resolving portable path aliases from settings. */
  sourceAvailability(): SourceAvailabilityRow[] {
    const root = libraryService.assertOpen();
    const settings = loadSettings();
    const aliases = settings.pathAliases ?? {};
    const rows: SourceAvailabilityRow[] = [];
    for (const summary of libraryService.query({ entityType: 'source' })) {
      const detail = libraryService.get(summary.id);
      if (!detail) continue;
      const location = detail.record.location as
        | { pathAlias?: string; relativePath?: string; url?: string }
        | undefined;
      let target = location?.pathAlias ?? '';
      if (target) {
        for (const [name, value] of Object.entries(aliases)) {
          target = target.replaceAll(`\${${name}}`, value);
        }
      } else if (location?.relativePath) {
        target = path.join(root, location.relativePath);
      }
      rows.push({
        sourceId: summary.id,
        title: summary.title,
        location: target || location?.url || '(no local location)',
        availability: target ? classifyAvailability(target) : 'missing',
      });
    }
    return rows;
  }

  /** Lightweight performance diagnostics: entity counts and index rebuild timing. */
  diagnostics(): {
    entityCount: number;
    byType: Array<{ entityType: string; count: number }>;
    relationshipCount: number;
    findingCount: number;
    rebuildMs: number;
  } {
    const index = libraryService.getIndex();
    const counts = new Map<string, number>();
    for (const e of index.entities) counts.set(e.entityType, (counts.get(e.entityType) ?? 0) + 1);
    const started = performance.now();
    libraryService.rebuild();
    const rebuildMs = Math.round(performance.now() - started);
    return {
      entityCount: index.entities.length,
      byType: [...counts.entries()]
        .map(([entityType, count]) => ({ entityType, count }))
        .sort((a, b) => b.count - a.count),
      relationshipCount: index.relationships.length,
      findingCount: index.findings.length,
      rebuildMs,
    };
  }

  conflictCopies(): string[] {
    const root = libraryService.assertOpen();
    const names: string[] = [];
    const walk = (dir: string) => {
      let entries: fs.Dirent[] = [];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === '.generated') continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else names.push(path.relative(root, full));
      }
    };
    walk(root);
    return detectConflictCopies(names);
  }
}

export const systemService = new SystemService();
