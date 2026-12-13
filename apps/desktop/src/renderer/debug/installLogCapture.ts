import { pushLog, type LogLevel } from '../state/debugLog';

let installed = false;

function stringifyArg(arg: unknown): string {
  if (typeof arg === 'string') return arg;
  if (arg instanceof Error) return `${arg.name}: ${arg.message}\n${arg.stack ?? ''}`.trim();
  try {
    return JSON.stringify(arg, replacerWithErrors, 2);
  } catch {
    return String(arg);
  }
}

function replacerWithErrors(_key: string, value: unknown): unknown {
  if (value instanceof Error) return { name: value.name, message: value.message, stack: value.stack };
  return value;
}

/**
 * Mirror renderer console output, uncaught errors, and unhandled promise
 * rejections into the in-app Debug Console. Also subscribes to forwarded
 * main-process logs when running inside Electron. Idempotent.
 */
export function installLogCapture(): void {
  if (installed) return;
  installed = true;

  const levels: LogLevel[] = ['log', 'info', 'warn', 'error', 'debug'];
  for (const level of levels) {
    const original = console[level] as (...args: unknown[]) => void;
    console[level] = (...args: unknown[]) => {
      try {
        pushLog(level, 'renderer', args.map(stringifyArg).join(' '));
      } catch {
        // never let logging break the app
      }
      original.apply(console, args);
    };
  }

  window.addEventListener('error', (event) => {
    const detail =
      event.error instanceof Error
        ? `${event.error.name}: ${event.error.message}\n${event.error.stack ?? ''}`.trim()
        : `${event.message} (${event.filename}:${event.lineno}:${event.colno})`;
    pushLog('error', 'renderer', `Uncaught: ${detail}`);
  });

  window.addEventListener('unhandledrejection', (event) => {
    pushLog('error', 'renderer', `Unhandled rejection: ${stringifyArg(event.reason)}`);
  });

  const mmg = (window as unknown as { mmg?: { onDebugLog?: (cb: (p: { level: LogLevel; message: string }) => void) => void } })
    .mmg;
  if (mmg?.onDebugLog) {
    mmg.onDebugLog((payload) => {
      pushLog(payload.level ?? 'log', 'main', payload.message);
    });
  }
}
