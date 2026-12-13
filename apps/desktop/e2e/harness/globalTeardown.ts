import { cleanupFixtureCache } from './fixtures.js';

export default function globalTeardown(): void {
  if (process.env.MMG_E2E_KEEP_TEMP !== '1') cleanupFixtureCache();
}
