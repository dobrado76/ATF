import type { WebsiteFinding, WebsiteProperty } from './types.js';

export function createWebsiteProperty(input: {
  id: string;
  now: string;
  domain: string;
  title: string;
  owner?: string;
  stack?: string[];
  repository?: string;
  environment?: WebsiteProperty['environment'];
  monitoringPolicy?: string;
  evidence?: string[];
}): WebsiteProperty {
  return {
    id: input.id,
    domain: input.domain.trim().toLowerCase(),
    title: input.title.trim(),
    owner: input.owner,
    stack: input.stack ?? [],
    repository: input.repository,
    environment: input.environment ?? 'production',
    monitoringPolicy: input.monitoringPolicy ?? 'fixture_synthetic',
    status: 'active',
    evidence: input.evidence ?? [],
    createdAt: input.now,
    updatedAt: input.now,
  };
}

export function createWebsiteFinding(input: {
  id: string;
  now: string;
  propertyId: string;
  kind: WebsiteFinding['kind'];
  severity: WebsiteFinding['severity'];
  title: string;
  detail: string;
  url?: string;
  evidence?: string[];
}): WebsiteFinding {
  return {
    id: input.id,
    propertyId: input.propertyId,
    kind: input.kind,
    severity: input.severity,
    title: input.title,
    detail: input.detail,
    url: input.url,
    status: 'open',
    evidence: input.evidence ?? [],
    createdAt: input.now,
    updatedAt: input.now,
  };
}

/** Deterministic synthetic health pass over known fixture URLs — not a live crawl. */
export function runSyntheticWebsiteHealth(
  property: WebsiteProperty,
  now: string,
): WebsiteFinding[] {
  const findings: WebsiteFinding[] = [];
  const base = property.domain;
  if (base.includes('broken') || property.evidence.some((e) => e.includes('seed:broken'))) {
    findings.push(createWebsiteFinding({
      id: `wf-${property.id}-broken`,
      now,
      propertyId: property.id,
      kind: 'broken_link',
      severity: 'high',
      title: `Broken internal link on ${base}`,
      detail: 'Synthetic check: /docs/legacy-guide returns fixture 404. Prepare a development fix; do not auto-rewrite live content.',
      url: `https://${base}/docs/legacy-guide`,
      evidence: [`fixture:health:${property.id}`, 'synthetic:http:404'],
    }));
  }
  if (property.evidence.some((e) => e.includes('seed:cert'))) {
    findings.push(createWebsiteFinding({
      id: `wf-${property.id}-cert`,
      now,
      propertyId: property.id,
      kind: 'certificate_expiry',
      severity: 'medium',
      title: `TLS certificate renewal window for ${base}`,
      detail: 'Synthetic check: certificate expires within 21 days. Schedule renewal with hosting owner.',
      evidence: [`fixture:cert:${property.id}`],
    }));
  }
  if (property.evidence.some((e) => e.includes('seed:stale'))) {
    findings.push(createWebsiteFinding({
      id: `wf-${property.id}-stale`,
      now,
      propertyId: property.id,
      kind: 'content_freshness',
      severity: 'low',
      title: `Stale landing content on ${base}`,
      detail: 'Synthetic check: hero copy references a past campaign. Propose editorial update for approval.',
      evidence: [`fixture:freshness:${property.id}`],
    }));
  }
  if (!findings.length) {
    findings.push(createWebsiteFinding({
      id: `wf-${property.id}-ok`,
      now,
      propertyId: property.id,
      kind: 'availability',
      severity: 'info',
      title: `${base} synthetic health clear`,
      detail: 'No seeded issues. Live crawl / Search Console not connected in M2.',
      evidence: [`fixture:health:${property.id}:clear`],
    }));
  }
  return findings;
}
