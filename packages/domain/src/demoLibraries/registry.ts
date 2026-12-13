import { emberforge } from './packages/emberforge.js';
import { meridian } from './packages/meridian.js';
import { watershed } from './packages/watershed.js';
import type { DemoPackage } from './types.js';

/** Demo organisations shipped with MCC. They are regression fixtures as well as demos. */
export const DEMO_PACKAGES: readonly DemoPackage[] = [emberforge, meridian, watershed];

export function demoPackageById(id: string): DemoPackage | undefined {
  return DEMO_PACKAGES.find((item) => item.id === id);
}
