import path from 'node:path';
import { getTestCase, listTestTargets, saveTestCase, saveTestTarget } from '@mmg/domain/testing';

/** Explicit case creation is a library operation, never a request to modify ATF. */
export function caseSubject(text: string): string | undefined {
  return /^(?:please\s+)?(?:add|create|write|draft|make)\s+(?:(?:a|an|one|new|another|smoke|desktop|automated|new)\s+)*test(?:\s+case)?\s+(?:for|of|on|to)\s+(.+)$/is
    .exec(text.trim())?.[1]?.trim();
}

export function authorTestCase(root: string, taskId: string, subject: string) {
  // The same assignment can be dispatched again after a partial save.
  const id = `TC-${taskId}`;
  const existing = getTestCase(root, id);
  if (existing) return existing;
  const targets = listTestTargets(root);
  const cleaned = subject.replace(/["`]/g, '').replace(/[.!]+$/, '').trim();
  const exe = /^([a-z]:[\\/].+?\.exe|[^\\/:]+?\.exe)(?:\s+(?:in|at|under)\s+([a-z]:[\\/].+))?$/i.exec(cleaned);
  const file = exe && (exe[2] ? path.win32.join(exe[2], exe[1]) : exe[1]);
  const fullPath = file && path.win32.isAbsolute(file) ? path.win32.normalize(file) : undefined;
  const matches = targets.filter((target) => {
    if (fullPath) return target.kind === 'windows_desktop' && target.executablePath
      && path.win32.normalize(target.executablePath).toLowerCase() === fullPath.toLowerCase();
    return target.name.toLowerCase() === cleaned.toLowerCase()
      || (target.executablePath && path.win32.basename(target.executablePath).toLowerCase() === cleaned.toLowerCase());
  });
  if (matches.length > 1) throw new Error('More than one target matches. Specify a unique target in Tests → Targets.');
  let target = matches[0];
  if (!target && fullPath) {
    const name = path.win32.basename(fullPath).slice(0, -4);
    const saved = saveTestTarget(root, {
      name, kind: 'windows_desktop', executablePath: fullPath,
      workingDirectory: path.win32.dirname(fullPath),
    });
    if (!saved.ok) throw new Error(saved.errors.join(' '));
    target = saved.target;
  }
  if (!target || !['windows_desktop', 'electron', 'web'].includes(target.kind)) {
    throw new Error('Specify an existing desktop or web target by name, or give the full Windows .exe path. No code was changed.');
  }
  const web = target.kind === 'web';
  const saved = saveTestCase(root, {
    id, title: `${target.name} — ${web ? 'home page' : 'main window'} smoke test`,
    folder: 'Smoke', status: 'draft', priority: 'high', kind: 'computer_use', targetId: target.id,
    charter: {
      backend: web ? 'browser_playwright' : 'native_desktop',
      goal: web
        ? `Verify that ${target.name} loads, displays its main content without an error page and responds to navigation.`
        : `With ${target.name} already open, verify its main window is visible, responsive and free of startup errors. Inspect the main controls without modifying data. Report any error dialog or unresponsive window.`,
      maxSteps: 10, maxDurationMs: 120_000,
    },
  });
  if (!saved.ok) throw new Error(saved.errors.join(' '));
  return saved.testCase;
}
