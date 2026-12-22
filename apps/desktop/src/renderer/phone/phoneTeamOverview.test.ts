import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PhoneTeamOverview, type PhoneOrgDesk } from './PhoneTeamOverview';

const SAMPLE_DESK: PhoneOrgDesk = {
  snapshot: {
    units: [{ id: 'unit-eng', title: 'Engineering', sortOrder: 1 }],
    positions: [{ id: 'pos-se', title: 'Software Engineer', unitId: 'unit-eng' }],
    employees: [
      {
        id: 'emp-se',
        name: 'Alex',
        title: 'Software Engineer',
        status: 'active',
        actorKind: 'virtual',
        positionId: 'pos-se',
        preferredProviderId: 'copilot',
        preferredModelId: 'claude-sonnet',
      },
    ],
  },
  presence: [
    {
      employeeId: 'emp-se',
      presence: 'working',
      title: 'Working',
      sessionLine: 'Implementing compact phone view',
    },
  ],
  workload: [
    {
      employeeId: 'emp-se',
      openAssignments: [{ id: 'task-1', title: 'Compact org list' }],
    },
  ],
};

describe('PhoneTeamOverview minimal/full toggle', () => {
  it('defaults to minimal compact rows, hiding model/detail/meta lines and redundant role headers', () => {
    const html = renderToStaticMarkup(
      createElement(PhoneTeamOverview, {
        desk: SAMPLE_DESK,
        activeEmployeeId: 'emp-se',
        pendingReviews: [],
        totalQueued: 0,
        onSelectEmployee: () => {},
        onOpenReview: () => {},
        onOpenQueue: () => {},
      }),
    );
    expect(html).toContain('data-detail-mode="minimal"');
    expect(html).toContain('data-testid="phone-org-detail-toggle"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain('phone-org-person is-compact');
    expect(html).toContain('data-testid="phone-org-dept-toggle-unit-eng"');
    expect(html).not.toContain('phone-org-role-head');
    expect(html).not.toContain('GitHub Copilot · claude-sonnet');
    expect(html).not.toContain('Implementing compact phone view');
    expect(html).not.toContain('phone-org-person-meta');
  });

  it('shows full info (role headers, provider/backend line, detail line) without Virtual · Active chrome', () => {
    const html = renderToStaticMarkup(
      createElement(PhoneTeamOverview, {
        desk: SAMPLE_DESK,
        activeEmployeeId: 'emp-se',
        pendingReviews: [],
        totalQueued: 0,
        onSelectEmployee: () => {},
        onOpenReview: () => {},
        onOpenQueue: () => {},
        initialDetailMode: 'full',
      }),
    );
    expect(html).toContain('data-detail-mode="full"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).not.toContain('phone-org-person is-compact');
    expect(html).toContain('phone-org-role-head');
    expect(html).toContain('GitHub Copilot · claude-sonnet');
    expect(html).toContain('phone-org-person-model');
    expect(html).toContain('Implementing compact phone view');
    expect(html).toContain('phone-org-person-meta');
    expect(html).toContain('1 open');
    expect(html).not.toContain('>Virtual<');
    expect(html).not.toContain('Virtual · Active');
    expect(html).not.toContain('reports to');
  });

  it('renders explicit live engineering phase label and semantic class in the presence pill', () => {
    const deskWithPhase: PhoneOrgDesk = {
      ...SAMPLE_DESK,
      presence: [
        {
          employeeId: 'emp-se',
          presence: 'working',
          title: 'Working',
          assignmentTaskId: 'task-1',
          phase: 'checking',
          phaseLabel: 'Running checks',
          sessionLine: 'Running typecheck and tests',
        },
      ],
    };
    const html = renderToStaticMarkup(
      createElement(PhoneTeamOverview, {
        desk: deskWithPhase,
        activeEmployeeId: 'emp-se',
        pendingReviews: [],
        totalQueued: 0,
        onSelectEmployee: () => {},
        onOpenReview: () => {},
        onOpenQueue: () => {},
      }),
    );
    expect(html).toContain('Running checks');
    expect(html).toContain('workforce-presence-tag is-working is-phase-checking');
  });
});
