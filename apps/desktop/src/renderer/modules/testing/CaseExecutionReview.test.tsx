import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { TestCase, TestTarget } from '@mmg/domain/testing';
import { CaseExecutionReview } from './CaseExecutionReview';

const testCase: TestCase = {
  id: 'TC-REVIEW', title: 'Review command', folder: 'ATF', kind: 'cli', tier: 'algorithmic',
  priority: 'high', status: 'active', targetId: 'TGT-1', command: 'echo review',
  createdAt: '2026-01-01', updatedAt: '2026-01-02',
};
const target: TestTarget = {
  id: 'TGT-1', name: 'Local target', kind: 'cli', workingDirectory: 'C:/tests',
  env: { EXAMPLE_KEY: 'hidden-value' }, launchArgs: ['--token=hidden-argument'], createdAt: '2026-01-01', updatedAt: '2026-01-01',
};

describe('case execution review', () => {
  it('shows the command and target without disclosing environment values', () => {
    const html = renderToStaticMarkup(<CaseExecutionReview testCase={testCase} target={target} onRefresh={vi.fn()} onRun={vi.fn()} />);
    expect(html).toContain('echo review');
    expect(html).toContain('Local target');
    expect(html).toContain('EXAMPLE_KEY');
    expect(html).not.toContain('hidden-value');
    expect(html).not.toContain('hidden-argument');
    expect(html).toContain('1 configured (values hidden)');
    expect(html).toContain('not a snapshot-bound approval');
    expect(html).toContain('saved case and target records still match');
    expect(html).toContain('inherited environment');
    expect(html).toContain('Run this case');
  });

  it('explains that other test kinds do not have command-case consistency checks', () => {
    const html = renderToStaticMarkup(<CaseExecutionReview testCase={{ ...testCase, kind: 'manual' }} target={target} onRefresh={vi.fn()} onRun={vi.fn()} />);
    expect(html).toContain('does not have the command-case consistency check');
    expect(html).not.toContain('saved case and target records still match');
  });

  it('shows request errors and warns that execution may have started', () => {
    const html = renderToStaticMarkup(<CaseExecutionReview testCase={testCase} target={target} runError="Connection lost" onRefresh={vi.fn()} onRun={vi.fn()} />);
    expect(html).toContain('role="alert"');
    expect(html).toContain('Connection lost');
    expect(html).toContain('Check run history before retrying');
    expect(html).toContain('the request may have started a run');
  });

  it('disables running while review data is refreshing', () => {
    const html = renderToStaticMarkup(<CaseExecutionReview testCase={testCase} target={target} loading onRefresh={vi.fn()} onRun={vi.fn()} />);
    expect(html).toContain('Refreshing');
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Run this case/);
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Refresh review/);
  });

  it('disables running when the requested target is missing', () => {
    const html = renderToStaticMarkup(<CaseExecutionReview testCase={testCase} onRefresh={vi.fn()} onRun={vi.fn()} />);
    expect(html).toContain('Not found: TGT-1');
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Run this case/);
  });
});
