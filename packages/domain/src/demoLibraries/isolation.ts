import fs from 'node:fs';
import path from 'node:path';
import type { DemoMarker } from './types.js';
import { renameSyncWithRetry } from '../atomicWriteText.js';

/**
 * Isolation rules for demo libraries. A demo is a fictional organisation: it never reaches
 * the outside world. These checks sit in front of the same services a real library uses;
 * they remove capability and never add any, so a demo cannot become a route around HITL.
 */

export type ExternalActionKind =
  | 'publish'
  | 'journal_publish'
  | 'send_message'
  | 'purchase'
  | 'repository_write'
  | 'deploy'
  | 'live_ai';

const REFUSAL: Record<ExternalActionKind, string> = {
  publish: 'This is a demo library. Demo libraries never publish; the post stays in MCC.',
  journal_publish: 'This is a demo library. Demo libraries never write to a real blog or Medium.',
  send_message: 'This is a demo library. Demo libraries never send email or messages.',
  purchase: 'This is a demo library. Demo libraries never place orders or payments.',
  repository_write: 'This is a demo library. Demo libraries never change a real repository.',
  deploy: 'This is a demo library. Demo libraries never deploy software.',
  live_ai: 'This is a demo library. Employees use the offline mock provider. Turn on live AI for this library in Demo scenarios to use a real model.',
};

export function demoRefusal(kind: ExternalActionKind): string {
  return REFUSAL[kind];
}

export function readDemoMarker(root: string | null | undefined): DemoMarker | null {
  if (!root) return null;
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(root, 'mmg.json'), 'utf8')) as { demo?: DemoMarker };
    const demo = manifest.demo;
    if (demo && demo.fictional === true && typeof demo.packageId === 'string') return demo;
  } catch {
    return null;
  }
  return null;
}

/** Machine-local demo switches. Kept out of the library so they never travel with a copy. */
export type DemoLocalSettings = {
  liveAi: boolean;
  /** Spend ceiling for live AI across all scenario runs in this library, in US dollars. */
  liveAiBudgetUsd: number;
  presentationMode: boolean;
};

const LOCAL_FILE = path.join('.mcc-local', 'demo-settings.json');

export function readDemoLocalSettings(root: string): DemoLocalSettings {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(root, LOCAL_FILE), 'utf8')) as Partial<DemoLocalSettings>;
    return {
      liveAi: raw.liveAi === true,
      liveAiBudgetUsd: typeof raw.liveAiBudgetUsd === 'number' && raw.liveAiBudgetUsd >= 0 ? Math.min(raw.liveAiBudgetUsd, 50) : 2,
      presentationMode: raw.presentationMode === true,
    };
  } catch {
    return { liveAi: false, liveAiBudgetUsd: 2, presentationMode: false };
  }
}

export function writeDemoLocalSettings(root: string, settings: DemoLocalSettings): void {
  const file = path.join(root, LOCAL_FILE);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(settings, null, 2)}\n`, 'utf8');
  renameSyncWithRetry(temp, file);
}
