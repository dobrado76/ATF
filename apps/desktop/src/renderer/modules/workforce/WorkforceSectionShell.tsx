import type { ReactNode } from 'react';

export type WorkforceSectionTab = {
  id: string;
  label: string;
  title?: string;
};

type Props = {
  ariaLabel: string;
  tabs: readonly WorkforceSectionTab[];
  active: string;
  onChange: (id: string) => void;
  children: ReactNode;
  testId?: string;
};

/** Secondary section tabs for Institution / Work / Test & Autonomy — one panel visible at a time. */
export function WorkforceSectionShell({
  ariaLabel,
  tabs,
  active,
  onChange,
  children,
  testId,
}: Props) {
  return (
    <div className="workforce-section-shell" data-testid={testId}>
      <div className="documents-view-toggle workforce-section-tabs" role="tablist" aria-label={ariaLabel}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            data-testid={testId ? `${testId}-tab-${tab.id}` : undefined}
            className={`documents-view-toggle-btn${active === tab.id ? ' is-active' : ''}`}
            aria-selected={active === tab.id}
            title={tab.title}
            onClick={() => onChange(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div className="workforce-section-body" role="tabpanel">
        {children}
      </div>
    </div>
  );
}
