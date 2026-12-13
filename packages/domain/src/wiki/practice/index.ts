import { FRAMEWORK_PAGES } from './frameworkPages.js';
import { PRODUCT_PAGES } from './productPages.js';
import { QUALITY_PAGES } from './qualityPages.js';
import { TESTING_PAGES } from './testingPages.js';
import { renderSeedPage, type SeedPage } from './types.js';

export const PRACTICE_PAGES: SeedPage[] = [
  ...TESTING_PAGES,
  ...QUALITY_PAGES,
  ...FRAMEWORK_PAGES,
  ...PRODUCT_PAGES,
];

export { renderSeedPage };
