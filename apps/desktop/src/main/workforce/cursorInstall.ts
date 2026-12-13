import { createRequire } from 'node:module';
import { locateAgent } from './cursorAgent.js';

const require = createRequire(import.meta.url);

export type CursorInstallReport = {
  agentCliOnPath: boolean;
  sdkInstalledInApp: boolean;
  apiKeyPresent: boolean;
  liveSession: false;
  unavailable: string[];
};

const UNAVAILABLE = [
  'Live assistant stream',
  'Tool calls from Cursor',
  'File diffs from Cursor',
  'Terminal output from Cursor',
  'Permission prompts',
  'Token usage',
  'Thinking text',
  'Resume of a Cursor session',
];

let cached: CursorInstallReport | undefined;

/** Local lookup only. Does not start an agent and does not read the key value. */
export function cursorInstallReport(): CursorInstallReport {
  if (cached) return cached;
  const agentCliOnPath = locateAgent() !== undefined;
  let sdkInstalledInApp = false;
  try {
    require.resolve('@cursor/sdk');
    sdkInstalledInApp = true;
  } catch {
    sdkInstalledInApp = false;
  }
  cached = {
    agentCliOnPath,
    sdkInstalledInApp,
    apiKeyPresent: Boolean(process.env.CURSOR_API_KEY),
    liveSession: false,
    unavailable: agentCliOnPath ? ['Thinking text, which Cursor hides in scripted runs', 'Token usage'] : UNAVAILABLE,
  };
  return cached;
}
