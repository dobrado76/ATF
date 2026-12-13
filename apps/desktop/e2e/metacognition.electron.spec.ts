import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { gotoWorkforce, useMcc, type LaunchedApp } from './harness/launch.js';
import { seedCosToEngineerOrg } from './harness/workforce.js';

let ctx: LaunchedApp;
const mcc = useMcc({ prefix: 'meta', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

async function meta<T = Record<string, unknown>>(page: Page, method: string, arg?: unknown): Promise<T> {
  return page.evaluate(
    async ([name, value]) => (window.mmg.workforce as unknown as Record<string, (input?: unknown) => Promise<unknown>>)[name as string](value),
    [method, arg] as const,
  ) as Promise<T>;
}

test('Organisational metacognition identifies controlled weaknesses and promotes PE proposals', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  await seedCosToEngineerOrg(page);
  await gotoWorkforce(page);
  await page.getByTestId('workforce-tab-institution').click();
  await page.getByTestId('workforce-institution-tab-assessment').click();
  const panel = page.getByTestId('organisational-metacognition');
  await panel.scrollIntoViewIfNeeded().catch(() => undefined);
  await expect(panel).toBeVisible({ timeout: 30_000 });

  const empty = await meta<{ ok: boolean; assessment?: unknown }>(page, 'metacognitionLatest');
  expect(empty.ok).toBe(true);

  const assessed = await meta<{
    ok: boolean;
    assessment?: {
      opaqueScoreForbidden: true;
      strengths: unknown[];
      weaknesses: Array<{ title: string; calibration: string; evidenceRefs: string[] }>;
      unknowns: Array<{ title: string; detail: string }>;
      proposals: Array<{ id: string; target: string }>;
      advisorChallengeNotes: string[];
    };
    brief?: string;
    message?: string;
  }>(page, 'metacognitionAssess');
  expect(assessed.ok, assessed.message).toBe(true);
  expect(assessed.assessment?.opaqueScoreForbidden).toBe(true);
  expect(assessed.brief).toMatch(/not consciousness/i);
  expect(assessed.brief).not.toMatch(/intelligence score:\s*\d/i);

  // Fresh org: expect unknowns / thin evidence rather than invented competence from titles.
  expect(
    (assessed.assessment?.unknowns.length ?? 0) + (assessed.assessment?.weaknesses.length ?? 0),
  ).toBeGreaterThan(0);
  expect(assessed.assessment?.unknowns.some((item) => /Title alone is not competence|not yet evaluated/i.test(`${item.title} ${item.detail}`))).toBe(true);
  expect(assessed.assessment?.advisorChallengeNotes.length).toBeGreaterThan(0);

  const storePath = path.join(ctx.paths.libraryRoot, 'workforce', 'organisational-metacognition', 'assessments.json');
  expect(fs.existsSync(storePath)).toBe(true);

  const peProposal = assessed.assessment?.proposals.find((item) => item.target === 'product_evolution');
  if (peProposal && assessed.assessment) {
    const promoted = await meta<{ ok: boolean; productProposalId?: string; message?: string }>(page, 'metacognitionPromoteProposal', {
      assessmentId: (assessed.assessment as { id: string }).id,
      proposalId: peProposal.id,
    });
    expect(promoted.ok, promoted.message).toBe(true);
  }

  await page.getByTestId('metacognition-assess').click({ force: true });
  await expect(page.getByTestId('metacognition-coverage')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('metacognition-brief')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('metacognition-meta')).not.toContainText('No assessment yet');
});
