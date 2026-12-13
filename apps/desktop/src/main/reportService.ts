import fs from 'node:fs';
import path from 'node:path';
import { libraryService } from './libraryService.js';
import { intelligenceService } from './intelligenceService.js';
import { metricService } from './metricService.js';
import { dailyChecksService } from './dailyChecksService.js';

export type ReportKind =
  | 'portfolio'
  | 'coverage'
  | 'gaps'
  | 'metrics'
  | 'daily-checks-monthly';

export type ReportRequest = {
  kind: ReportKind;
  /** YYYY-MM — required for daily-checks-monthly */
  month?: string;
};

const REPORT_KINDS: ReportKind[] = [
  'portfolio',
  'coverage',
  'gaps',
  'metrics',
  'daily-checks-monthly',
];

export function isReportKind(value: unknown): value is ReportKind {
  return typeof value === 'string' && (REPORT_KINDS as string[]).includes(value);
}

function currentMonthKey(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

class ReportService {
  generate(input: ReportKind | ReportRequest): { title: string; markdown: string } {
    const req: ReportRequest =
      typeof input === 'string' ? { kind: input } : input;
    const { kind } = req;
    const index = libraryService.getIndex();
    const now = new Date().toISOString();

    if (kind === 'daily-checks-monthly') {
      const month = req.month && /^\d{4}-\d{2}$/.test(req.month) ? req.month : currentMonthKey();
      return dailyChecksService.monthlyReport(month);
    }

    if (kind === 'portfolio') {
      const counts = countBy(index.entities);
      const lines = [
        `# Portfolio report`,
        ``,
        `Generated ${now}`,
        ``,
        `Total entities: ${index.entities.length}`,
        ``,
        `## By type`,
        ``,
        ...Object.entries(counts)
          .sort()
          .map(([k, v]) => `- **${k}**: ${v}`),
      ];
      return { title: 'Portfolio report', markdown: lines.join('\n') };
    }

    if (kind === 'coverage') {
      const byState: Record<string, number> = {};
      for (const c of index.coverage) byState[c.state] = (byState[c.state] ?? 0) + 1;
      const missing = index.coverage.filter((c) => c.state === 'missing');
      const lines = [
        `# Coverage report`,
        ``,
        `Generated ${now}`,
        ``,
        `## Coverage states`,
        ``,
        ...Object.entries(byState)
          .sort()
          .map(([k, v]) => `- **${k}**: ${v}`),
        ``,
        `## Missing coverage (${missing.length})`,
        ``,
        ...missing.slice(0, 200).map((c) => `- ${c.assetId} · ${c.kind} · ${c.expectation}`),
      ];
      return { title: 'Coverage report', markdown: lines.join('\n') };
    }

    if (kind === 'gaps') {
      const { items, summary } = intelligenceService.recommendations();
      const lines = [
        `# Gap & recommendation report`,
        ``,
        `Generated ${now}`,
        ``,
        `Total recommendations: ${summary.total}`,
        `- critical: ${summary.bySeverity.critical}`,
        `- urgent: ${summary.bySeverity.urgent}`,
        `- attention: ${summary.bySeverity.attention}`,
        `- info: ${summary.bySeverity.info}`,
        ``,
        `## Items`,
        ``,
        ...items.slice(0, 200).map((r) => `- **[${r.severity}]** ${r.title} — ${r.reason}`),
      ];
      return { title: 'Gap report', markdown: lines.join('\n') };
    }

    // metrics
    const metrics = metricService.analytics();
    const lines = [
      `# Metrics report`,
      ``,
      `Generated ${now}`,
      ``,
      ...metrics.map(
        (m) =>
          `- **${m.title ?? m.key ?? m.metricId}**: latest ${m.latest ?? '—'}${m.unit ? ` ${m.unit}` : ''}` +
          (m.target !== null ? ` (target ${m.target}, ${m.meetsTarget ? 'met' : 'not met'})` : '') +
          (m.deltaPct !== null ? ` · Δ ${m.deltaPct}%` : ''),
      ),
    ];
    return { title: 'Metrics report', markdown: lines.join('\n') };
  }

  /** Persist a generated report into the library's reports/ folder as Markdown. */
  save(input: ReportKind | ReportRequest): { ok: boolean; message?: string; path?: string } {
    const req: ReportRequest =
      typeof input === 'string' ? { kind: input } : input;
    const { markdown } = this.generate(req);
    const rel =
      req.kind === 'daily-checks-monthly'
        ? `reports/daily-checks/monthly-${
            req.month && /^\d{4}-\d{2}$/.test(req.month) ? req.month : currentMonthKey()
          }.md`
        : `reports/${req.kind}-${Date.now()}.md`;
    const result = libraryService.writeMarkdown(rel, markdown);
    return result.ok ? { ok: true, path: rel } : { ok: false, message: result.message };
  }

  /** List saved Daily Checks monthly reports (stable path per month — regenerate overwrites). */
  listDailyChecks(): Array<{
    path: string;
    month: string;
    title: string;
    modifiedAt: string;
  }> {
    const root = libraryService.getRoot();
    if (!root) return [];
    const dir = path.join(root, 'reports', 'daily-checks');
    if (!fs.existsSync(dir)) return [];
    const rows: Array<{
      path: string;
      month: string;
      title: string;
      modifiedAt: string;
    }> = [];
    for (const name of fs.readdirSync(dir)) {
      const match = /^monthly-(\d{4}-\d{2})\.md$/.exec(name);
      if (!match) continue;
      const month = match[1]!;
      const abs = path.join(dir, name);
      const st = fs.statSync(abs);
      if (!st.isFile()) continue;
      const [ys, ms] = month.split('-').map(Number);
      const title = `Daily Checks — ${new Date(ys!, ms! - 1, 1).toLocaleString(undefined, {
        month: 'long',
        year: 'numeric',
      })}`;
      rows.push({
        path: `reports/daily-checks/${name}`,
        month,
        title,
        modifiedAt: st.mtime.toISOString(),
      });
    }
    return rows.sort((a, b) => b.month.localeCompare(a.month));
  }

  read(relPath: string): { title: string; markdown: string; path: string } {
    const root = libraryService.assertOpen();
    const normalised = path.resolve(
      path.isAbsolute(relPath) ? relPath : path.join(root, relPath),
    );
    if (!normalised.startsWith(path.resolve(root))) {
      throw new Error('Path escapes authorised library root');
    }
    if (!normalised.endsWith('.md')) {
      throw new Error('Only Markdown reports can be opened');
    }
    if (!fs.existsSync(normalised)) {
      throw new Error('Report not found');
    }
    const markdown = fs.readFileSync(normalised, 'utf8');
    const rel = path.relative(root, normalised).split(path.sep).join('/');
    const monthMatch = /monthly-(\d{4}-\d{2})\.md$/.exec(rel);
    let title = path.basename(normalised, '.md');
    if (monthMatch) {
      const [ys, ms] = monthMatch[1]!.split('-').map(Number);
      title = `Daily Checks — ${new Date(ys!, ms! - 1, 1).toLocaleString(undefined, {
        month: 'long',
        year: 'numeric',
      })}`;
    } else {
      const heading = /^#\s+(.+)$/m.exec(markdown);
      if (heading) title = heading[1]!.trim();
    }
    return { title, markdown, path: rel };
  }
}

function countBy(rows: Array<{ entityType: string }>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) out[r.entityType] = (out[r.entityType] ?? 0) + 1;
  return out;
}

export const reportService = new ReportService();
