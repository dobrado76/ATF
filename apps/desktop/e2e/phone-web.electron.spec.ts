import fs from 'node:fs';
import path from 'node:path';
import { chromium, expect, test, type Page } from '@playwright/test';
import { launchMcc } from './harness/launch.js';
import { seedCosToEngineerOrg } from './harness/workforce.js';

const AUDIT_DIR = path.resolve(process.cwd(), 'test-results', 'phone-audit');
const PHONE_PORT = 47392 + Math.floor(Math.random() * 50);

type ScreenMetrics = {
  screen: string;
  loadMs: number;
  overflowPx: number;
  scrollHeight: number;
  viewportHeight: number;
  consoleErrors: string[];
  pageErrors: string[];
  failedRequests: Array<{ status: number; url: string }>;
  visibleTextSample: string;
};

async function measureAndShot(
  page: Page,
  screen: string,
  startMs: number,
  buckets: {
    consoleErrors: string[];
    pageErrors: string[];
    failedRequests: Array<{ status: number; url: string }>;
  },
): Promise<ScreenMetrics> {
  await page.waitForTimeout(450);
  const loadMs = Date.now() - startMs;
  const layout = await page.evaluate(() => {
    const doc = document.documentElement;
    const body = document.body;
    const main = document.querySelector<HTMLElement>('.phone-main');
    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      docScrollWidth: Math.max(doc.scrollWidth, body.scrollWidth),
      scrollHeight: main ? main.scrollHeight : doc.scrollHeight,
      text: (body.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 260),
    };
  });
  await page.screenshot({ path: path.join(AUDIT_DIR, `${screen}.png`), fullPage: false });
  return {
    screen,
    loadMs,
    overflowPx: Math.max(0, layout.docScrollWidth - layout.innerWidth),
    scrollHeight: layout.scrollHeight,
    viewportHeight: layout.innerHeight,
    consoleErrors: buckets.consoleErrors.splice(0),
    pageErrors: buckets.pageErrors.splice(0),
    failedRequests: buckets.failedRequests.splice(0),
    visibleTextSample: layout.text,
  };
}

test('Mobile web app live end-to-end audit (390x844)', async () => {
  test.setTimeout(180_000);
  fs.mkdirSync(AUDIT_DIR, { recursive: true });

  const mcc = await launchMcc({ prefix: 'phone-web-audit', fixture: 'workforce' });
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  const report: ScreenMetrics[] = [];

  try {
    await seedCosToEngineerOrg(mcc.page);

    const serverInfo = await mcc.page.evaluate(async (port) => {
      const cfg = await window.mmg.libraryAccess.configureServer({
        enabled: true,
        listenHost: '127.0.0.1',
        port,
      });
      const tok = await window.mmg.libraryAccess.revealServerToken();
      return { cfg, token: tok?.token ?? null };
    }, PHONE_PORT);

    expect(serverInfo.cfg.ok, 'libraryAccess server failed to start').toBe(true);
    expect(serverInfo.token, 'server token missing').toBeTruthy();

    try {
      browser = await chromium.launch({ headless: true, channel: 'chrome' });
    } catch {
      browser = await chromium.launch({ headless: true, channel: 'msedge' });
    }
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    });
    const phone = await context.newPage();

    const buckets = {
      consoleErrors: [] as string[],
      pageErrors: [] as string[],
      failedRequests: [] as Array<{ status: number; url: string }>,
    };
    phone.on('console', (msg) => {
      if (msg.type() === 'error') buckets.consoleErrors.push(msg.text());
    });
    phone.on('pageerror', (err) => buckets.pageErrors.push(String(err)));
    phone.on('response', (res) => {
      if (res.status() >= 400) {
        buckets.failedRequests.push({ status: res.status(), url: res.url() });
      }
    });

    const baseUrl = `http://127.0.0.1:${PHONE_PORT}`;
    let t0 = Date.now();
    await phone.goto(`${baseUrl}/?surface=phone`, { waitUntil: 'domcontentloaded' });
    await phone.getByRole('button', { name: 'Connect' }).waitFor({ timeout: 20_000 });
    report.push(await measureAndShot(phone, '01-pairing', t0, buckets));

    // Pair
    t0 = Date.now();
    await phone.getByLabel('Home address').fill(baseUrl);
    await phone.getByLabel('Pairing token').fill(serverInfo.token!);
    await phone.getByRole('button', { name: 'Connect' }).click();
    await phone.locator('.phone-bottom-nav').waitFor({ timeout: 20_000 });
    await phone.waitForTimeout(1000);
    report.push(await measureAndShot(phone, '02-chat-initial', t0, buckets));

    // Tap model pill -> PhoneEmployeeSheet must actually open!
    const modelPill = phone.locator('.phone-model-pill').first();
    await expect(modelPill).toBeVisible();
    t0 = Date.now();
    await modelPill.click();
    await phone.getByRole('dialog').waitFor({ timeout: 5_000 });
    await phone.waitForTimeout(1200);
    report.push(await measureAndShot(phone, '03-chat-employee-sheet', t0, buckets));
    await phone.getByRole('dialog').getByRole('button', { name: /Close|Cancel/i }).first().click();
    await phone.waitForTimeout(300);

    // Home / Dashboard
    t0 = Date.now();
    await phone.getByRole('link', { name: 'Home' }).click();
    await phone.waitForTimeout(900);
    report.push(await measureAndShot(phone, '04-home-top', t0, buckets));

    // Tasks + tap first task
    t0 = Date.now();
    await phone.getByRole('link', { name: 'Tasks' }).click();
    await phone.waitForTimeout(700);
    report.push(await measureAndShot(phone, '06-tasks', t0, buckets));
    const taskBtn = phone.getByText('Review release notes wording').first();
    if (await taskBtn.isVisible().catch(() => false)) {
      t0 = Date.now();
      await taskBtn.click();
      await phone.waitForTimeout(600);
      report.push(await measureAndShot(phone, '06b-task-detail', t0, buckets));
    }

    // More helper
    const openMoreItem = async (label: string, shotName: string) => {
      const dialog = phone.getByRole('dialog');
      if (!(await dialog.isVisible().catch(() => false))) {
        await phone.getByRole('button', { name: 'More' }).click();
        await dialog.waitFor({ timeout: 5_000 });
      }
      const btn = dialog.getByRole('button', { name: new RegExp(`^${label}$`, 'i') }).first();
      const link = dialog.getByRole('link', { name: new RegExp(`^${label}$`, 'i') }).first();
      const target = (await btn.isVisible().catch(() => false)) ? btn : link;
      if (await target.isVisible().catch(() => false)) {
        const start = Date.now();
        await target.click();
        await phone.waitForTimeout(800);
        report.push(await measureAndShot(phone, shotName, start, buckets));
      }
    };

    // Jarvis -> Hands-Free + Settings
    await openMoreItem('Jarvis', '09-jarvis-live');
    const hfBtn = phone.getByRole('button', { name: /Hands-Free/i }).first();
    if (await hfBtn.isVisible().catch(() => false)) {
      t0 = Date.now();
      await hfBtn.click();
      await phone.waitForTimeout(600);
      report.push(await measureAndShot(phone, '09b-jarvis-handsfree', t0, buckets));
    }
    const settingsBtn = phone.getByRole('button', { name: /Voice settings|Settings/i }).first();
    if (await settingsBtn.isVisible().catch(() => false)) {
      t0 = Date.now();
      await settingsBtn.click();
      await phone.waitForTimeout(600);
      report.push(await measureAndShot(phone, '09c-jarvis-settings', t0, buckets));
      await phone.keyboard.press('Escape');
      await phone.waitForTimeout(200);
    }

    // Search -> type query "LSM"
    await openMoreItem('Search', '18-search-empty');
    const searchInput = phone.getByPlaceholder(/Search tasks/i).first();
    if (await searchInput.isVisible().catch(() => false)) {
      t0 = Date.now();
      await searchInput.fill('LSM');
      await phone.waitForTimeout(700);
      report.push(await measureAndShot(phone, '18b-search-results', t0, buckets));
    }

    fs.writeFileSync(path.join(AUDIT_DIR, 'report.json'), JSON.stringify(report, null, 2), 'utf8');
    console.log('\n=== PHONE WEB AUDIT SUMMARY (INTERACTIVE) ===');
    for (const s of report) {
      console.log(
        `${s.screen.padEnd(24)} | ${String(s.loadMs).padStart(5)}ms | overflow:${s.overflowPx}px | consoleErr:${s.consoleErrors.length} | pageErr:${s.pageErrors.length} | httpErr:${s.failedRequests.length}`,
      );
      for (const e of s.consoleErrors) console.log(`   [console.error] ${e}`);
      for (const e of s.pageErrors) console.log(`   [pageerror] ${e}`);
      for (const r of s.failedRequests) console.log(`   [http ${r.status}] ${r.url}`);
    }

    // Assert zero uncaught page errors, zero console errors, zero HTTP 4xx/5xx, zero horizontal overflow
    for (const s of report) {
      expect(s.pageErrors, `pageErrors on ${s.screen}`).toEqual([]);
      expect(s.consoleErrors, `consoleErrors on ${s.screen}`).toEqual([]);
      expect(s.failedRequests, `failedRequests on ${s.screen}`).toEqual([]);
      expect(s.overflowPx, `horizontal overflow on ${s.screen}`).toBe(0);
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    await mcc.close();
  }
});
