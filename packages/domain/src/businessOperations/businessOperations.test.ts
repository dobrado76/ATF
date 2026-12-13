import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildDemoEmailIntelStore } from '../emailIntelligence/fixtures.js';
import { writeEmailIntelStore } from '../emailIntelligence/records.js';
import {
  getBusinessParty,
  ingestEmailRelationships,
  listBusinessOperations,
  listPublications,
  listWebsites,
  prepareBusinessInteraction,
  prepareBusinessParty,
  prepareCrmOpportunity,
  prepareOperationalDeadline,
  preparePublication,
  preparePublicationStage,
  prepareWebsiteFindingHandoff,
  prepareWebsiteHealthCheck,
  searchBusinessRelationships,
} from './actions.js';
import { buildDemoBusinessOpsStore } from './fixtures.js';
import { writeBusinessOpsStore } from './records.js';

const NOW = '2026-11-15T12:00:00.000Z';

describe('businessOperations', () => {
  it('upserts parties and builds a relationship timeline', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bops-'));
    const party = prepareBusinessParty(root, {
      kind: 'person',
      displayName: 'Casey Ng',
      email: 'casey@example.com',
      relationshipTypes: ['collaborator'],
      topics: ['functional agency'],
    });
    expect(party.ok).toBe(true);
    if (!party.ok) return;
    const ix = prepareBusinessInteraction(root, {
      partyId: party.party.id,
      kind: 'note',
      title: 'Intro call',
      evidence: ['manual:note'],
    });
    expect(ix.ok).toBe(true);
    const got = getBusinessParty(root, party.party.id);
    expect(got.ok && got.timeline.length).toBe(1);
  });

  it('ingests email social events into CRM without duplicating fingerprints', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bops-'));
    writeEmailIntelStore(root, buildDemoEmailIntelStore({ libraryId: 'lib', now: NOW, flavour: 'watershed' }));
    const first = ingestEmailRelationships(root, NOW);
    expect(first.createdParties).toBeGreaterThan(0);
    expect(first.createdInteractions).toBeGreaterThan(0);
    const second = ingestEmailRelationships(root, NOW);
    expect(second.createdInteractions).toBe(0);
    expect(searchBusinessRelationships(root, 'Okonkwo').parties.length).toBeGreaterThan(0);
  });

  it('lists unified deadlines and CRM opportunities', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bops-'));
    writeBusinessOpsStore(root, buildDemoBusinessOpsStore({ libraryId: 'lib', now: NOW, flavour: 'meridian' }));
    const listed = listBusinessOperations(root, 'lib');
    expect(listed.deadlines.length).toBeGreaterThan(0);
    expect(listed.scaffolds.every((s) => s.phaseReady === false)).toBe(true);
    expect(listed.phasesReady.publishing).toBe(true);
    expect(listed.phasesReady.website).toBe(true);
    const dl = prepareOperationalDeadline(root, {
      title: 'Follow up Helix Components',
      kind: 'crm_follow_up',
      dueAt: NOW,
      partyId: 'party-mer-supplier',
    });
    expect(dl.ok).toBe(true);
    const opp = prepareCrmOpportunity(root, {
      partyId: 'party-priya-shah',
      title: 'Share machining note',
      rationale: 'Topic fit without mass outreach',
    });
    expect(opp.ok).toBe(true);
  });

  it('advances a publication stage and refuses invented DOIs', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bops-'));
    writeBusinessOpsStore(root, buildDemoBusinessOpsStore({ libraryId: 'lib', now: NOW, flavour: 'emberforge' }));
    const pubs = listPublications(root);
    expect(pubs.publications.length).toBeGreaterThan(0);
    const advanced = preparePublicationStage(root, {
      publicationId: pubs.publications[0].id,
      stage: 'revision',
    });
    expect(advanced.ok).toBe(true);
    const badDoi = preparePublication(root, {
      title: 'Fake DOI paper',
      identifiers: [{ system: 'doi', value: '10.9999/fake', authoritative: false }],
    });
    expect(badDoi.ok).toBe(false);
  });

  it('runs synthetic website health and prepares a handoff', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bops-'));
    writeBusinessOpsStore(root, buildDemoBusinessOpsStore({ libraryId: 'lib', now: NOW, flavour: 'watershed' }));
    const sites = listWebsites(root);
    expect(sites.websites.length).toBeGreaterThan(0);
    const health = prepareWebsiteHealthCheck(root, sites.websites[0].id);
    expect(health.ok).toBe(true);
    if (!health.ok) return;
    const open = health.findings.find((f) => f.severity === 'high' || f.kind === 'broken_link');
    expect(open).toBeTruthy();
    if (!open) return;
    const handoff = prepareWebsiteFindingHandoff(root, { findingId: open.id });
    expect(handoff.ok && handoff.finding.status).toBe('investigating');
  });
});
