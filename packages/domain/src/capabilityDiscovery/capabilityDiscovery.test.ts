import { describe, expect, it } from 'vitest';
import {
  analyseCapabilityReadiness,
  listOrganisationalCapabilities,
  prepareCapabilityCompositionAction,
  prepareCapabilityGapReportAction,
  searchOrganisationalCapabilities,
} from './actions.js';
import { ORGANISATIONAL_CAPABILITY_CATALOGUE } from './catalogue.js';

describe('capabilityDiscovery', () => {
  it('lists implemented and planned capabilities without a second registry store', () => {
    const listed = listOrganisationalCapabilities();
    expect(listed.capabilities.length).toBeGreaterThan(20);
    expect(listed.capabilities.some((c) => c.implementationStatus === 'planned')).toBe(true);
    expect(listed.capabilities.some((c) => c.implementationStatus === 'verified')).toBe(true);
    expect(ORGANISATIONAL_CAPABILITY_CATALOGUE.every((c) => c.id.startsWith('cap.'))).toBe(true);
  });

  it('discovers publication-family capabilities without naming modules in the prompt', () => {
    const got = searchOrganisationalCapabilities('We have just completed a new research paper. What should we do with it?');
    const ids = got.discoveries.map((d) => d.id);
    expect(ids.some((id) => id.includes('publishing') || id.includes('research'))).toBe(true);
    expect(ids.some((id) => id.includes('preservation') || id.includes('marketing') || id.includes('citation'))).toBe(true);
    expect(got.byAttention.execute.length + got.byAttention.prepare_for_approval.length + got.byAttention.keep_under_consideration.length)
      .toBe(got.discoveries.length);
  });

  it('does not mark planned commerce as executable', () => {
    const ready = analyseCapabilityReadiness('cap.commerce.fulfilil');
    expect(ready.ok).toBe(true);
    if (!ready.ok) return;
    expect(ready.readiness.implemented).toBe(false);
    expect(ready.operations.every((o) => o.executable === false)).toBe(true);
  });

  it('composes a plan and reports gaps for unavailable functions', () => {
    const plan = prepareCapabilityCompositionAction('Version 2.0 is ready to ship.');
    expect(plan.steps.length).toBeGreaterThan(0);
    expect(plan.honesty).toMatch(/not automatic execution/i);
    const gap = prepareCapabilityGapReportAction('We need to sell the new ebook through a storefront.');
    expect(gap.missing.length + gap.partial.length).toBeGreaterThan(0);
  });
});
