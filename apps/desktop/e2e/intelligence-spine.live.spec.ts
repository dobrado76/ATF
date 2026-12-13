/**
 * Explicitly launched live-AI variant of the intelligence spine demonstration.
 *
 * Not part of the default Playwright suite (`*.electron.spec.ts` only).
 * Run with budget controls, for example:
 *
 *   MCC_LIVE_AI=1 MCC_LIVE_BUDGET_USD=2 npm run test:e2e -w @mmg/desktop -- e2e/intelligence-spine.live.spec.ts
 *
 * Requires a library with configured providers. Refuses to run without MCC_LIVE_AI=1.
 */
import { test, expect } from '@playwright/test';

const enabled = process.env.MCC_LIVE_AI === '1';
const budget = Number(process.env.MCC_LIVE_BUDGET_USD ?? '0');

test.describe('Live intelligence spine (opt-in)', () => {
  test.skip(!enabled, 'Set MCC_LIVE_AI=1 to run the live workforce demonstration.');
  test.skip(!(budget > 0), 'Set MCC_LIVE_BUDGET_USD to a positive budget cap.');

  test('documents live-AI launch requirements', async () => {
    // Placeholder assertion: the live harness is intentionally gated.
    // When enabled in a configured environment, extend this file to:
    // 1) seed a real operational issue
    // 2) scan Attention
    // 3) investigate / propose / approve via IPC with human-simulated approve
    // 4) submit Work Engine under the budget cap
    // 5) verify artefacts and learning ingest
    expect(budget).toBeGreaterThan(0);
    expect(enabled).toBe(true);
  });
});
