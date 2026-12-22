import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_WORKSPACE_VIEW } from '../../hooks/usePersistedView';
import {
  RAIL_WIDTH_DEFAULT,
  RAIL_WIDTH_MAX,
  RAIL_WIDTH_MIN,
  assignmentBadgeTone,
  assignmentBadgeTooltip,
  clampRailWidth,
  compactEmployeeDisplay,
  normalizeSidebarDetail,
  providerDisplayName,
  providerModelLine,
  shouldShowPositionHeader,
  sidebarDetailTooltip,
  toggleCollapsedUnit,
  toggleSidebarDetailMode,
} from './compactSidebar';
import { presenceWord } from './workforceLabels';

describe('compactSidebar helpers', () => {
  it('hides position header when single holder title matches position title or is empty', () => {
    expect(shouldShowPositionHeader('Software Engineer', [{ title: 'Software Engineer' }])).toBe(false);
    expect(shouldShowPositionHeader('Chief of Staff', [{ name: 'Cosner', title: 'Chief of Staff' }])).toBe(false);
    expect(shouldShowPositionHeader('Audience Review Analyst', [{ title: 'audience review analyst' }])).toBe(false);
    expect(shouldShowPositionHeader('Software Engineer', [{ name: 'Alex', title: '' }])).toBe(false);
    expect(shouldShowPositionHeader('Software Engineer', [{}])).toBe(false);
  });

  it('shows position header when position differs from title, is vacant, or has multiple holders', () => {
    expect(shouldShowPositionHeader('Knowledge Curator', [{ name: 'Knorator', title: 'Wiki Manager' }])).toBe(true);
    expect(shouldShowPositionHeader('Quality Assurance Engineer', [{ name: 'Quade', title: 'QA Engineer' }])).toBe(true);
    expect(shouldShowPositionHeader('Software Engineer', [])).toBe(true);
    expect(shouldShowPositionHeader('Software Engineer', [{ title: 'Software Engineer' }, { title: 'Software Engineer' }])).toBe(true);
  });

  it('clamps resizable sidebar width within bounds', () => {
    expect(clampRailWidth(undefined)).toBe(RAIL_WIDTH_DEFAULT);
    expect(clampRailWidth(90)).toBe(RAIL_WIDTH_MIN);
    expect(clampRailWidth(800)).toBe(RAIL_WIDTH_MAX);
    expect(clampRailWidth(312.4)).toBe(312);
  });

  it('toggles collapsed department IDs cleanly', () => {
    expect(toggleCollapsedUnit([], 'unit-1')).toEqual(['unit-1']);
    expect(toggleCollapsedUnit(['unit-1', 'unit-2'], 'unit-1')).toEqual(['unit-2']);
  });

  it('returns single-line display and full title for tooltip', () => {
    expect(compactEmployeeDisplay({ name: 'Knorator', title: 'Wiki Manager' }, 'Knowledge Curator')).toEqual({
      display: 'Knorator · Wiki Manager',
      full: 'Knorator · Wiki Manager',
    });
  });

  it('wires truncation, collapsible departments, and resizable rail in WorkforcePage and CSS', () => {
    const page = fs.readFileSync(path.resolve('apps/desktop/src/renderer/modules/workforce/WorkforcePage.tsx'), 'utf8');
    const css = fs.readFileSync(path.resolve('apps/desktop/src/renderer/styles/app.css'), 'utf8');
    expect(page).toMatch(/workforce-dept-toggle-/);
    expect(page).toMatch(/workforce-rail-resizer/);
    expect(page).toMatch(/shouldShowPositionHeader/);
    expect(page).toMatch(/workforce-person-title/);
    expect(css).toMatch(/\.workforce-person-title\s*\{[^}]*text-overflow:\s*ellipsis/);
    expect(css).toMatch(/\.workforce-rail-resizer\s*\{/);
    expect(page).toMatch(/workforce-open-badge-/);
    expect(page).toMatch(/assignmentBadgeTone/);
    expect(page).toMatch(/assignmentBadgeTooltip/);
    expect(css).toMatch(/\.workforce-open-badge\.is-amber\s*\{/);
    expect(css).toMatch(/\.workforce-open-badge\.is-red\s*\{/);
    expect(css).toMatch(/\.workforce-open-badge\.is-neutral\s*\{/);
    expect(page).toMatch(/workforce-sidebar-detail-toggle/);
    expect(page).toMatch(/aria-pressed=\{sidebarDetail === 'full'\}/);
    expect(page).toMatch(/shouldShowPositionHeader\(position\.title,\s*holders,\s*sidebarDetail\)/);
    expect(page).toMatch(/sidebarDetail === 'full'\s*\?\s*\(\s*<small>\{providerModelLine\(employee\)\}<\/small>/);
    expect(page).not.toMatch(/sidebarDetail === 'full'[\s\S]{0,120}actorLabel\(employee\.actorKind\)/);
    expect(page).not.toMatch(/sidebarDetail === 'full'[\s\S]{0,160}reports to/);
    expect(page).toMatch(/personStatusLine\(employee\.actorKind/);
    expect(css).toMatch(/\.workforce-rail-header\s*\{/);
    expect(css).toMatch(/\.workforce-person\s*\{[^}]*align-items:\s*center/);

    const org = fs.readFileSync(path.resolve('apps/desktop/src/renderer/modules/workforce/OrganizationPanel.tsx'), 'utf8');
    expect(org).toMatch(/<small>\{providerModelLine\(employee\)\}<\/small>/);
    expect(org).not.toMatch(/actorLabel\(employee\.actorKind\)\s*·\s*\{statusLabel\(employee\.status\)\}/);
    expect(org).not.toMatch(/reports to \$\{personLabel\(boss\)\}/);
  });

  it('formats provider/backend lines for full-detail secondary chrome', () => {
    expect(providerModelLine({ preferredProviderId: 'copilot', preferredModelId: 'claude-sonnet' })).toBe('GitHub Copilot · claude-sonnet');
    expect(providerModelLine({ preferredProviderId: 'copilot' })).toBe('GitHub Copilot · auto');
    expect(providerModelLine({ preferredProviderId: 'openai', preferredModelId: 'gpt-4o' })).toBe('OpenAI · gpt-4o');
    expect(providerModelLine({ preferredProviderId: 'anthropic' })).toBe('Anthropic');
    expect(providerModelLine({ preferredProviderId: 'lm_studio', preferredModelId: 'qwen' })).toBe('Lm Studio · qwen');
    expect(providerModelLine({ preferredProviderId: 'copilot', modelSelection: 'router' })).toBe('GitHub Copilot · JEV');
    expect(providerModelLine({ preferredProviderId: 'openai', preferredModelId: 'gpt-5.1-codex', modelSelection: 'router' })).toBe('OpenAI · JEV (gpt-5.1-codex)');
    expect(providerModelLine({ preferredProviderId: 'lm_studio', modelSelection: 'router' })).toBe('Lm Studio · JEV');
    expect(providerModelLine({})).toBe('No provider');
    expect(providerDisplayName('openai')).toBe('OpenAI');
    expect(providerDisplayName('claude_code')).toBe('Claude Code');
  });

  it('defaults sidebarDetail to minimal, toggles cleanly, and shows position headers in full mode', () => {
    expect(DEFAULT_WORKSPACE_VIEW.sidebarDetail).toBe('minimal');
    expect(normalizeSidebarDetail(undefined)).toBe('minimal');
    expect(normalizeSidebarDetail('minimal')).toBe('minimal');
    expect(normalizeSidebarDetail('full')).toBe('full');
    expect(normalizeSidebarDetail('other')).toBe('minimal');

    expect(toggleSidebarDetailMode('minimal')).toBe('full');
    expect(toggleSidebarDetailMode('full')).toBe('minimal');

    expect(sidebarDetailTooltip('minimal')).toBe(
      'Sidebar: minimal info — click to show full info (provider, model, positions)',
    );
    expect(sidebarDetailTooltip('full')).toBe(
      'Sidebar: full info — click to switch to minimal single-line rows',
    );

    expect(shouldShowPositionHeader('Software Engineer', [{ title: 'Software Engineer' }], 'minimal')).toBe(false);
    expect(shouldShowPositionHeader('Software Engineer', [{ title: 'Software Engineer' }], 'full')).toBe(true);
    expect(shouldShowPositionHeader('Chief of Staff', [{ name: 'Cosner', title: 'Chief of Staff' }], 'full')).toBe(true);
  });

  it('maps presence states to semantic sidebar badge colours and tooltips', () => {
    expect(assignmentBadgeTone('awaiting_your_approval')).toBe('amber');
    expect(assignmentBadgeTone('awaiting_approval')).toBe('amber');
    expect(assignmentBadgeTone('blocked')).toBe('red');
    expect(assignmentBadgeTone('stalled')).toBe('red');
    expect(assignmentBadgeTone('failed')).toBe('red');
    expect(assignmentBadgeTone('working')).toBe('neutral');
    expect(assignmentBadgeTone('queued')).toBe('neutral');
    expect(assignmentBadgeTone('waiting_for_dependency')).toBe('neutral');

    expect(presenceWord('awaiting_your_approval')).toBe('Awaiting you');
    expect(presenceWord('queued')).toBe('Queued');
    expect(presenceWord('stalled')).toBe('Stalled');

    expect(assignmentBadgeTooltip(1, 'awaiting_your_approval', 'Waiting on Verify.')).toBe(
      '1 open assignment (Awaiting you). Waiting on Verify.',
    );
    expect(assignmentBadgeTooltip(3, 'queued')).toBe('3 open assignments (Queued)');
  });
});
