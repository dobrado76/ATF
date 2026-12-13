import { describe, expect, it } from 'vitest';
import {
  branchPreviewMountPath,
  branchPreviewPhoneUrl,
  homePhoneUrl,
  isBranchPreviewPhonePath,
  matchBranchPreviewRequest,
  phonePreviewState,
  phonePreviewStatusCopy,
  rewriteBranchPreviewRootPaths,
  rewriteProxiedPreviewText,
  taskIdFromBranchPreviewPath,
} from './phoneBranchPreview';

describe('phoneBranchPreview', () => {
  it('builds mount and phone URLs for Open on this phone / Stop → home', () => {
    expect(branchPreviewMountPath('TASK-1')).toBe('/branch-preview/TASK-1/');
    expect(branchPreviewPhoneUrl('http://100.1.2.3:47321', 'TASK-1')).toBe(
      'http://100.1.2.3:47321/branch-preview/TASK-1/#/phone',
    );
    expect(homePhoneUrl('http://100.1.2.3:47321/')).toBe('http://100.1.2.3:47321/#/phone');
    expect(isBranchPreviewPhonePath('/branch-preview/TASK-1/')).toBe(true);
    expect(isBranchPreviewPhonePath('/')).toBe(false);
    expect(taskIdFromBranchPreviewPath('/branch-preview/TASK-1/assets/x.js')).toBe('TASK-1');
  });

  it('matches library-access preview requests and leaves /v1 paths alone when rewriting', () => {
    expect(matchBranchPreviewRequest('/branch-preview/TASK-9/src/main.tsx')).toEqual({
      taskId: 'TASK-9',
      restPath: '/src/main.tsx',
    });
    expect(matchBranchPreviewRequest('/phone')).toBeNull();

    const html = '<script src="/src/main.tsx"></script><script src="/v1/invoke"></script>';
    const rewritten = rewriteBranchPreviewRootPaths(html, '/branch-preview/TASK-9/');
    expect(rewritten).toContain('src="/branch-preview/TASK-9/src/main.tsx"');
    expect(rewritten).toContain('src="/v1/invoke"');

    const fromOrigin = rewriteProxiedPreviewText(
      'import "http://127.0.0.1:5173/assets/app.js"; fetch("/v1/invoke")',
      'http://127.0.0.1:5173',
      '/branch-preview/TASK-9/',
    );
    expect(fromOrigin).toContain('/branch-preview/TASK-9/assets/app.js');
    expect(fromOrigin).toContain('fetch("/v1/invoke")');
    expect(fromOrigin).not.toContain('127.0.0.1:5173');
  });

  it('exposes Launching / ready / orphaned copy for Verify', () => {
    expect(phonePreviewState({ previewing: true, previewPhoneReady: false })).toBe('launching');
    expect(phonePreviewState({ previewing: true, previewPhoneReady: true })).toBe('ready');
    expect(phonePreviewState({ orphaned: true, previewing: true })).toBe('idle');
    expect(phonePreviewStatusCopy('launching')).toMatch(/Launching/);
    expect(phonePreviewStatusCopy('idle', true)).toMatch(/No Preview/);
    expect(phonePreviewStatusCopy('ready')).toMatch(/Open on this phone/);
  });
});
