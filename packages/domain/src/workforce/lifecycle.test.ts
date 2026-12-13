import { describe, expect, it } from 'vitest';
import { classifyRepoChange, handleSupervisorRequest, restartAfterApproval, restartDecision } from './lifecycle.js';

describe('runtime lifecycle', () => {
  it('classifies main and preload changes as restarts and renderer changes as reloads', () => {
    expect(classifyRepoChange('apps/desktop/src/main/index.ts')).toBe('restart');
    expect(classifyRepoChange('apps\\desktop\\src\\preload\\index.ts')).toBe('restart');
    expect(classifyRepoChange('apps/desktop/electron.vite.config.ts')).toBe('restart');
    expect(classifyRepoChange('apps/desktop/src/renderer/modules/workforce/WorkforcePage.tsx')).toBe('reload');
    expect(classifyRepoChange('packages/domain/src/workforce/lifecycle.ts')).toBe('none');
    expect(classifyRepoChange('../outside.ts')).toBe('none');
  });

  it('refuses a restart from an employee, an unmanaged window, or an installed build', () => {
    expect(restartDecision({ mode: 'development', supervisorOwned: true, approvedByHuman: false }).ok).toBe(false);
    expect(restartDecision({ mode: 'installed', supervisorOwned: true, approvedByHuman: true }).ok).toBe(false);
    const unmanaged = restartDecision({ mode: 'development', supervisorOwned: false, approvedByHuman: true });
    expect(unmanaged.ok).toBe(false);
    if (!unmanaged.ok) expect(unmanaged.message).toContain('npm run supervisor');
    expect(restartDecision({ mode: 'development', supervisorOwned: true, approvedByHuman: true })).toEqual({
      ok: true,
      action: 'restart-development',
    });
  });

  it('restarts after an approved main-process apply only when the supervisor owns the dev process', () => {
    expect(restartAfterApproval({ filesNeedRestart: false, mode: 'development', supervisorOwned: true })).toEqual({
      restart: false,
      message: 'Screen changes reload by themselves.',
    });
    expect(restartAfterApproval({ filesNeedRestart: true, mode: 'development', supervisorOwned: true })).toEqual({
      restart: true,
      message: 'Main-process changes are loading. This development process is restarting.',
    });
    const installed = restartAfterApproval({ filesNeedRestart: true, mode: 'installed', supervisorOwned: true });
    expect(installed.restart).toBe(false);
    expect(installed.message).toContain('installed build');
  });

  it('accepts only status and restart, and never treats an extra field as a command', () => {
    const rejected = handleSupervisorRequest({
      raw: { token: 'nope', op: 'restart' },
      token: 'secret',
      restartRequired: false,
      restartPaths: [],
      ownedPid: 10,
      supervisorPid: 4,
    });
    expect(rejected.ok).toBe(false);
    expect(rejected.restart).toBe(false);

    const shell = handleSupervisorRequest({
      raw: { token: 'secret', op: 'shell', command: 'npm test' },
      token: 'secret',
      restartRequired: true,
      restartPaths: ['apps/desktop/src/main/index.ts'],
      ownedPid: 10,
      supervisorPid: 4,
    });
    expect(shell.ok).toBe(false);
    expect(shell.restart).toBe(false);

    const restart = handleSupervisorRequest({
      raw: { token: 'secret', op: 'restart' },
      token: 'secret',
      restartRequired: true,
      restartPaths: ['apps/desktop/src/main/index.ts'],
      ownedPid: 10,
      supervisorPid: 4,
    });
    expect(restart).toMatchObject({ ok: true, restart: true, ownedPid: 10 });
    expect(JSON.stringify(restart)).not.toContain('secret');
  });

  it('restarts even when the development process is already down', () => {
    const restart = handleSupervisorRequest({
      raw: { token: 'secret', op: 'restart' },
      token: 'secret',
      restartRequired: false,
      restartPaths: [],
      ownedPid: null,
      supervisorPid: 4,
      listening: true,
      mode: 'development',
    });
    expect(restart).toMatchObject({ ok: true, restart: true, ownedPid: null });
    expect(restart.message).toMatch(/starting|again/i);
  });

  it('reports smoke readiness without offering development restarts', () => {
    const status = handleSupervisorRequest({
      raw: { token: 'secret', op: 'status' },
      token: 'secret',
      restartRequired: false,
      restartPaths: [],
      ownedPid: null,
      supervisorPid: 4,
      listening: true,
      mode: 'smoke',
    });
    expect(status).toMatchObject({ ok: true, ready: true, mode: 'smoke', restart: false });

    const restart = handleSupervisorRequest({
      raw: { token: 'secret', op: 'restart' },
      token: 'secret',
      restartRequired: true,
      restartPaths: ['apps/desktop/src/main/index.ts'],
      ownedPid: 10,
      supervisorPid: 4,
      listening: true,
      mode: 'smoke',
    });
    expect(restart.ok).toBe(false);
    expect(restart.restart).toBe(false);
    expect(restart.message).toMatch(/smoke/i);
  });
});
