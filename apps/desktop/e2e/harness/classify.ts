export type FailureClass =
  | 'environment'
  | 'sandbox'
  | 'ipc'
  | 'selector-timeout'
  | 'assertion-state'
  | 'app-crash'
  | 'unknown';

export const FAILURE_HINTS: Record<FailureClass, string> = {
  environment: 'Missing build output or fixture. Run `npm run build -w @mmg/desktop`; check the fixture path in the message.',
  sandbox: 'The E2E sandbox refused something (marker, live provider, or outbound network). Check the test does not need a live service.',
  ipc: 'A main-process command rejected the request or threw. Read the message and main-process.log; this is usually a real behaviour change.',
  'selector-timeout': 'A control was not found or not actionable in time. Check the screenshot; the UI may have changed name, role, or test id.',
  'assertion-state': 'The app ran but the recorded state differs from the expectation. Compare snapshot/disk values in the error.',
  'app-crash': 'The Electron window or process closed during the test. Read main-process.log for the crash.',
  unknown: 'Unclassified. Read the error, trace, and logs.',
};

/** Classify from the first error message (and stack when present). Order matters: most specific first. */
export function classifyFailure(message: string, stack = ''): FailureClass {
  const text = `${message}\n${stack}`;
  if (/E2E sandbox|E2E refused|Refusing to start|MMG_E2E_SANDBOX_TOKEN|sandbox blocked/i.test(text)) return 'sandbox';
  if (/Build the desktop app|missing .*out[\\/]main|ENOENT|fixture (library )?missing|Could not seed/i.test(text)) return 'environment';
  if (/Target (page, context or browser )?(has been )?closed|Process (exited|crashed)|browser has been closed|Electron app is not running|MCC was not launched/i.test(text)) return 'app-crash';
  if (/Error invoking remote method|Unknown workforce action|workforceCommand|result\.ok/i.test(text)) return 'ipc';
  if (/(locator|page)\.[a-zA-Z]+: Timeout \d+ms exceeded|waiting for (get|locator)/i.test(text)) return 'selector-timeout';
  if (/expect\(|toBe|toEqual|toContain|toHave|Expected:|Received:/i.test(text)) return 'assertion-state';
  return 'unknown';
}

/** First non-empty line, without ANSI colour codes. */
export function firstErrorLine(message: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = message.replace(/\u001b\[[0-9;]*m/g, '');
  return clean.split(/\r?\n/).map((line) => line.trim()).find(Boolean) ?? '';
}
