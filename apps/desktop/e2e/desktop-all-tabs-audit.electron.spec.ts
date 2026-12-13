import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { launchMcc } from './harness/launch.js';

const AUDIT_DIR = path.resolve(process.cwd(), 'test-results', 'desktop-audit');
const REAL_LIB = 'F:\\Sites-MMG\\MMG-Libraries\\meaningfulness-ecosystem';

const SIDEBAR_TABS: Array<{ group: string; id: string; label: string; route: string }> = [
  // Command (9)
  { group: 'Command', id: '01-tracker', label: 'Global Tracker', route: '/tracker' },
  { group: 'Command', id: '02-dashboard', label: 'Dashboard', route: '/' },
  { group: 'Command', id: '03-jarvis', label: 'Jarvis', route: '/jarvis' },
  { group: 'Command', id: '04-mission-control', label: 'Mission Control', route: '/mission-control' },
  { group: 'Command', id: '05-executive-command', label: 'Executive Command', route: '/executive-command' },
  { group: 'Command', id: '06-deliverables', label: 'Deliverables', route: '/deliverables' },
  { group: 'Command', id: '07-capability-discovery', label: 'Capability Discovery', route: '/capability-discovery' },
  { group: 'Command', id: '08-metrics', label: 'Metrics', route: '/metrics' },
  { group: 'Command', id: '09-reports', label: 'Reports', route: '/reports' },
  // Knowledge (8)
  { group: 'Knowledge', id: '10-ip', label: 'IP Explorer', route: '/ip' },
  { group: 'Knowledge', id: '11-documents', label: 'Documents', route: '/documents' },
  { group: 'Knowledge', id: '12-wiki', label: 'Wiki', route: '/wiki' },
  { group: 'Knowledge', id: '13-blogs', label: 'Blogs', route: '/blogs' },
  { group: 'Knowledge', id: '14-soe', label: 'SOE', route: '/soe' },
  { group: 'Knowledge', id: '15-memory-explorer', label: 'Memory Explorer', route: '/memory-explorer' },
  { group: 'Knowledge', id: '16-search', label: 'Search', route: '/search' },
  { group: 'Knowledge', id: '17-import', label: 'Import', route: '/import' },
  // Organisation (6)
  { group: 'Organisation', id: '18-workforce', label: 'Workforce', route: '/workforce' },
  { group: 'Organisation', id: '19-skills', label: 'Skills', route: '/skills' },
  { group: 'Organisation', id: '20-review-board', label: 'Review Board', route: '/review-board' },
  { group: 'Organisation', id: '21-meeting-room', label: 'Meeting Room', route: '/meeting-room' },
  { group: 'Organisation', id: '22-external-portal', label: 'External Portal', route: '/external-portal' },
  { group: 'Organisation', id: '23-ai', label: 'AI', route: '/ai' },
  // Studio (6)
  { group: 'Studio', id: '24-creative', label: 'Creative Studio', route: '/creative' },
  { group: 'Studio', id: '25-media', label: 'Media Manager', route: '/media' },
  { group: 'Studio', id: '26-video-studio', label: 'Video Studio', route: '/video-studio' },
  { group: 'Studio', id: '27-application-studio', label: 'Application Studio', route: '/application-studio' },
  { group: 'Studio', id: '28-scenario-lab', label: 'Scenario Lab', route: '/scenario-lab' },
  { group: 'Studio', id: '29-screenshots', label: 'Screenshots', route: '/screenshots' },
  // Work (7)
  { group: 'Work', id: '30-projects', label: 'Projects', route: '/projects' },
  { group: 'Work', id: '31-tasks', label: 'Tasks', route: '/tasks' },
  { group: 'Work', id: '32-sprints', label: 'Sprints', route: '/sprints' },
  { group: 'Work', id: '33-boards', label: 'Board', route: '/boards' },
  { group: 'Work', id: '34-calendar', label: 'Calendar', route: '/calendar' },
  { group: 'Work', id: '35-daily-checks', label: 'Daily Checks', route: '/daily-checks' },
  { group: 'Work', id: '36-jobs', label: 'Jobs', route: '/jobs' },
  // Market (7)
  { group: 'Market', id: '37-marketing', label: 'Marketing', route: '/campaigns' },
  { group: 'Market', id: '38-news', label: 'News', route: '/news' },
  { group: 'Market', id: '39-channels', label: 'Channels', route: '/channels' },
  { group: 'Market', id: '40-coverage', label: 'Coverage', route: '/coverage' },
  { group: 'Market', id: '41-email-intelligence', label: 'Email Intelligence', route: '/email-intelligence' },
  { group: 'Market', id: '42-business-operations', label: 'Business Operations', route: '/business-operations' },
  { group: 'Market', id: '43-advanced-operations', label: 'Advanced Operations', route: '/advanced-operations' },
  // Settings (1)
  { group: 'System', id: '44-settings', label: 'Settings', route: '/settings' },
];

function copyDir(src: string, dst: string): void {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

test('Audit all 44 desktop sidebar tabs (layout, overlaps, controls, dev-strings, text-buttons)', async () => {
  test.setTimeout(300_000);
  fs.mkdirSync(AUDIT_DIR, { recursive: true });

  const mcc = await launchMcc({
    prefix: 'desktop-44-audit',
    fixture: 'workforce',
    prepare: (libraryRoot) => {
      if (fs.existsSync(REAL_LIB)) {
        for (const sub of ['workforce/units', 'workforce/positions', 'workforce/employees', 'workforce/skills', 'blogs', 'company']) {
          const src = path.join(REAL_LIB, sub);
          const dst = path.join(libraryRoot, sub);
          if (fs.existsSync(dst)) fs.rmSync(dst, { recursive: true, force: true });
          copyDir(src, dst);
        }
        const orgSrc = path.join(REAL_LIB, 'workforce/organization.json');
        if (fs.existsSync(orgSrc)) fs.copyFileSync(orgSrc, path.join(libraryRoot, 'workforce/organization.json'));
      }
    },
  });

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  mcc.page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  mcc.page.on('pageerror', (e) => pageErrors.push(String(e)));

  try {
    await mcc.page.setViewportSize({ width: 1440, height: 900 });
    await mcc.page.waitForTimeout(800);

    const report: any[] = [];

    for (const tab of SIDEBAR_TABS) {
      consoleErrors.length = 0;
      pageErrors.length = 0;
      const t0 = Date.now();
      await mcc.page.evaluate((r) => { window.location.hash = `#${r}`; }, tab.route);
      await mcc.page.waitForTimeout(650);

      const findings = await mcc.page.evaluate(() => {
        const main = document.querySelector<HTMLElement>('.main-content, main, .app-main') || document.body;
        const overflowPx = Math.max(0, main.scrollWidth - main.clientWidth);

        // 1. Overlapping visible buttons/inputs inside main content
        const interactive = Array.from(main.querySelectorAll<HTMLElement>('button, input, select, textarea, a.btn, [role="button"]'))
          .filter((el) => {
            const st = getComputedStyle(el);
            if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) return false;
            const r = el.getBoundingClientRect();
            return r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < window.innerHeight;
          });
        const overlaps: string[] = [];
        for (let i = 0; i < interactive.length; i++) {
          const a = interactive[i];
          const ra = a.getBoundingClientRect();
          for (let j = i + 1; j < interactive.length; j++) {
            const b = interactive[j];
            if (a.contains(b) || b.contains(a)) continue;
            const rb = b.getBoundingClientRect();
            const ix = Math.max(0, Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left));
            const iy = Math.max(0, Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top));
            if (ix > 4 && iy > 4) {
              const la = (a.innerText || a.getAttribute('aria-label') || a.tagName).trim().slice(0, 24);
              const lb = (b.innerText || b.getAttribute('aria-label') || b.tagName).trim().slice(0, 24);
              overlaps.push(`${la} <-> ${lb}`);
              if (overlaps.length >= 5) break;
            }
          }
          if (overlaps.length >= 5) break;
        }

        // 2. Unstyled raw HTML controls (light default background on dark theme)
        const unstyledControls: string[] = [];
        for (const el of Array.from(main.querySelectorAll<HTMLElement>('input, select, textarea'))) {
          const st = getComputedStyle(el);
          if (st.display === 'none' || st.visibility === 'hidden') continue;
          const type = (el as HTMLInputElement).type;
          if (type === 'checkbox' || type === 'radio' || type === 'hidden' || type === 'range' || type === 'color') continue;
          const r = el.getBoundingClientRect();
          if (r.width < 10 || r.height < 10) continue;
          const m = st.backgroundColor.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
          if (m) {
            const lum = (Number(m[1]) + Number(m[2]) + Number(m[3])) / 3;
            if (lum > 180) {
              unstyledControls.push(`${el.tagName.toLowerCase()}[${el.getAttribute('placeholder') || el.getAttribute('aria-label') || el.className || 'raw'}]`);
            }
          }
        }

        // 3. Repeated action text-buttons that should be icon+tooltip buttons
        const ICON_CANDIDATE_RE = /^(refresh|reload|delete|remove|edit|close|cancel|copy|clear|reset|archive|retry|sync|export|import|expand|collapse|view|open|inspect|back|prev|next|add|\+ new|new)$/i;
        const textButtonsToIconize: string[] = [];
        for (const btn of Array.from(main.querySelectorAll<HTMLButtonElement>('button'))) {
          const st = getComputedStyle(btn);
          if (st.display === 'none' || st.visibility === 'hidden') continue;
          const txt = (btn.innerText || '').trim();
          if (txt && ICON_CANDIDATE_RE.test(txt)) {
            textButtonsToIconize.push(txt);
          }
        }

        // 4. Raw developer / internal "info" / beta strings
        const bodyText = (main.innerText || '').replace(/\s+/g, ' ');
        const DEV_PATTERNS = [
          /wraps Attention Engine/i,
          /not a second notification system/i,
          /Policy:\s*digest=/i,
          /silence≠approval/i,
          /remain scaffolds/i,
          /remain deferred/i,
          /\bM1:/,
          /are not ready/i,
          /browser preview:/i,
          /not yet implemented/i,
          /coming soon/i,
          /schemaVersion/i,
        ];
        const devStrings: string[] = [];
        for (const re of DEV_PATTERNS) {
          const m = bodyText.match(re);
          if (m) devStrings.push(m[0]);
        }

        const crashed = /something went wrong|could not open|page error/i.test(bodyText);

        return {
          overflowPx,
          overlaps,
          unstyledControls: unstyledControls.slice(0, 6),
          textButtonsToIconize: Array.from(new Set(textButtonsToIconize)).slice(0, 8),
          devStrings,
          crashed,
          textLen: bodyText.length,
        };
      });

      await mcc.page.screenshot({ path: path.join(AUDIT_DIR, `${tab.id}.png`), fullPage: false });

      const entry = {
        group: tab.group,
        id: tab.id,
        label: tab.label,
        route: tab.route,
        loadMs: Date.now() - t0,
        consoleErrors: [...consoleErrors],
        pageErrors: [...pageErrors],
        ...findings,
      };
      report.push(entry);
    }

    fs.writeFileSync(path.join(AUDIT_DIR, 'report.json'), JSON.stringify(report, null, 2), 'utf8');

    console.log('\n=== 44-TAB DESKTOP AUDIT SUMMARY ===');
    for (const r of report) {
      const flags: string[] = [];
      if (r.crashed) flags.push('CRASH');
      if (r.consoleErrors.length) flags.push(`consoleErr:${r.consoleErrors.length}`);
      if (r.pageErrors.length) flags.push(`pageErr:${r.pageErrors.length}`);
      if (r.overflowPx > 2) flags.push(`overflow:${r.overflowPx}px`);
      if (r.overlaps.length) flags.push(`overlaps:${r.overlaps.length}[${r.overlaps.join(', ')}]`);
      if (r.unstyledControls.length) flags.push(`unstyled:${r.unstyledControls.length}[${r.unstyledControls.join(', ')}]`);
      if (r.devStrings.length) flags.push(`devStrings:[${r.devStrings.join(', ')}]`);
      if (r.textButtonsToIconize.length) flags.push(`iconize:[${r.textButtonsToIconize.join(', ')}]`);
      const status = flags.length === 0 ? 'CLEAN' : 'NEEDS_WORK';
      console.log(`[${status.padEnd(10)}] ${r.id.padEnd(24)} (${r.label.padEnd(21)}) | ${String(r.loadMs).padStart(4)}ms | ${flags.join(' | ') || 'OK'}`);
    }

    for (const r of report) {
      expect(r.crashed, `crash on ${r.label}`).toBe(false);
      expect(r.consoleErrors, `consoleErrors on ${r.label}`).toEqual([]);
      expect(r.pageErrors, `pageErrors on ${r.label}`).toEqual([]);
      expect(r.overflowPx, `horizontal overflow on ${r.label}`).toBeLessThanOrEqual(2);
      expect(r.overlaps, `overlapping controls on ${r.label}`).toEqual([]);
      expect(r.unstyledControls, `unstyled controls on ${r.label}`).toEqual([]);
      expect(r.devStrings, `dev/beta strings on ${r.label}`).toEqual([]);
    }
  } finally {
    await mcc.close();
  }
});
