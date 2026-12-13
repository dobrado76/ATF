import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useModuleMemory, usePersistedTab } from '../../hooks/useModuleMemory';
import { Link } from 'react-router-dom';
import {
  Building2,
  CalendarClock,
  Edit3,
  FileText,
  Globe,
  Mail,
  Plus,
  Reply,
  Target,
  Users,
} from 'lucide-react';
import { ModalBackdrop, blockedDismissMessage } from '../../components/ModalBackdrop';
import { PageTitle } from '../../components/PageTitle';
import { flashStatus } from '../../state/statusBar';

type Party = {
  id: string;
  displayName: string;
  kind: string;
  email?: string;
  organisationName?: string;
  relationshipTypes: string[];
  topics: string[];
  status: string;
  identityConfidence: string;
};
type Deadline = { id: string; title: string; kind: string; dueAt: string; status: string; domain: string; leadId?: string };
type Opportunity = { id: string; partyId: string; title: string; rationale: string; status: string };
type Scaffold = { id: string; domain: string; title: string; summary: string; phaseReady: false };
type Interaction = { id: string; title: string; kind: string; at: string; evidence: string[] };
type Publication = { id: string; title: string; kind: string; stage: string; partyIds: string[]; channels: string[] };
type Website = { id: string; domain: string; title: string; status: string; stack: string[] };
type Finding = {
  id: string;
  propertyId: string;
  kind: string;
  severity: string;
  title: string;
  detail: string;
  status: string;
  workProposal?: string;
};
type LeadStageDef = { id: string; label: string; category: string; custom?: boolean };
type LeadTransition = {
  id: string;
  at: string;
  fromStage?: string;
  toStage: string;
  toSubState?: string;
  toRoundLabel?: string;
  toBallInCourt?: string;
  reason: string;
  actor: string;
  linkedMessageId?: string;
};
type Lead = {
  id: string;
  partyId: string;
  title: string;
  opportunityId?: string;
  threadIds: string[];
  emailAccountIds: string[];
  stage: string;
  subState?: string;
  roundLabel?: string;
  ballInCourt: 'us' | 'them' | 'mutual' | 'none';
  ownerEmployeeId?: string;
  nextFollowUpAt?: string;
  lastInboundAt?: string;
  lastOutboundAt?: string;
  lastMessageId?: string;
  summary: string;
  tags: string[];
  stateHistory: LeadTransition[];
  updatedAt: string;
};
type ThreadMsg = { id: string; direction?: string; from: string; subject: string; snippet: string; receivedAt: string };

type Tab = 'leads' | 'relationships' | 'deadlines' | 'opportunities' | 'publishing' | 'websites' | 'roadmap';
const BIZ_OPS_TABS = ['leads', 'relationships', 'deadlines', 'opportunities', 'publishing', 'websites', 'roadmap'] as const;

export function BusinessOperationsPage() {
  const [honesty, setHonesty] = useState('');
  const [tab, setTab] = usePersistedTab<Tab>('businessOperations', 'tab', BIZ_OPS_TABS, 'leads');
  const [bizMemory, updateBizMemory] = useModuleMemory('businessOperations', {
    selectedId: '',
    selectedLeadId: '',
  });
  const [parties, setParties] = useState<Party[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [leadStages, setLeadStages] = useState<LeadStageDef[]>([]);
  const [deadlines, setDeadlines] = useState<Deadline[]>([]);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [publications, setPublications] = useState<Publication[]>([]);
  const [websites, setWebsites] = useState<Website[]>([]);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [scaffolds, setScaffolds] = useState<Scaffold[]>([]);
  const selectedId = bizMemory.selectedId;
  const setSelectedId = useCallback((next: string) => updateBizMemory({ selectedId: next }), [updateBizMemory]);
  const [timeline, setTimeline] = useState<Interaction[]>([]);
  const [busy, setBusy] = useState(false);

  // Lead Pipeline filters & selection
  const [leadQuery, setLeadQuery] = useState('');
  const [leadStageFilter, setLeadStageFilter] = useState('all');
  const [leadBallFilter, setLeadBallFilter] = useState<'all' | 'us' | 'them' | 'mutual' | 'none'>('all');
  const selectedLeadId = bizMemory.selectedLeadId;
  const setSelectedLeadId = useCallback((next: string) => updateBizMemory({ selectedLeadId: next }), [updateBizMemory]);
  const [leadDetail, setLeadDetail] = useState<{ threadMessages?: ThreadMsg[]; party?: Party } | null>(null);

  // Create Lead modal
  const [createLeadOpen, setCreateLeadOpen] = useState(false);
  const [createLeadDirty, setCreateLeadDirty] = useState(false);
  const [newLeadForm, setNewLeadForm] = useState({
    partyDisplayName: '',
    partyEmail: '',
    title: '',
    stage: 'initiating',
    subState: '',
    roundLabel: '',
    ballInCourt: 'us' as Lead['ballInCourt'],
    nextFollowUpAt: '',
    summary: '',
  });

  // Update Lead State modal
  const [editLeadOpen, setEditLeadOpen] = useState(false);
  const [editLeadDirty, setEditLeadDirty] = useState(false);
  const [editLeadForm, setEditLeadForm] = useState({
    leadId: '',
    stage: '',
    customStage: '',
    subState: '',
    roundLabel: '',
    ballInCourt: 'us' as Lead['ballInCourt'],
    nextFollowUpAt: '',
    reason: '',
  });

  async function reload() {
    const listed = await window.mmg.businessOperations.list();
    if (!listed.ok) return;
    setParties((listed.parties as Party[]) ?? []);
    setLeads((listed.leads as Lead[]) ?? []);
    setLeadStages((listed.leadStages as LeadStageDef[]) ?? []);
    setDeadlines((listed.deadlines as Deadline[]) ?? []);
    setOpportunities((listed.crmOpportunities as Opportunity[]) ?? []);
    setPublications((listed.publications as Publication[]) ?? []);
    setWebsites((listed.websites as Website[]) ?? []);
    setFindings((listed.websiteFindings as Finding[]) ?? []);
    setScaffolds((listed.scaffolds as Scaffold[]) ?? []);
    if (listed.honesty) setHonesty(String(listed.honesty));
  }

  useEffect(() => {
    void (async () => {
      const caps = await window.mmg.businessOperations.capabilities();
      if (caps.ok) setHonesty(String(caps.honesty ?? ''));
      await reload();
    })();
  }, []);

  const partyById = useMemo(() => new Map(parties.map((p) => [p.id, p])), [parties]);
  const selectedLead = leads.find((l) => l.id === selectedLeadId) ?? null;

  const filteredLeads = useMemo(() => {
    const q = leadQuery.trim().toLowerCase();
    return leads.filter((l) => {
      if (leadStageFilter !== 'all' && l.stage !== leadStageFilter) return false;
      if (leadBallFilter !== 'all' && l.ballInCourt !== leadBallFilter) return false;
      if (q) {
        const party = partyById.get(l.partyId);
        const hay = `${l.title} ${l.stage} ${l.subState ?? ''} ${l.roundLabel ?? ''} ${party?.displayName ?? ''} ${party?.organisationName ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [leads, leadQuery, leadStageFilter, leadBallFilter, partyById]);

  async function selectLead(id: string) {
    setSelectedLeadId(id);
    const got = await window.mmg.businessOperations.getLead(id);
    if (got.ok) {
      setLeadDetail(got as { threadMessages?: ThreadMsg[]; party?: Party });
    }
  }

  async function selectParty(id: string) {
    setSelectedId(id);
    const got = await window.mmg.businessOperations.getParty(id);
    if (got.ok) setTimeline(((got as { timeline?: Interaction[] }).timeline) ?? []);
  }

  async function ingestEmail() {
    setBusy(true);
    try {
      const got = await window.mmg.businessOperations.ingestEmail();
      if (!got.ok) {
        flashStatus(String(got.message ?? 'Ingest failed'), 'error');
        return;
      }
      flashStatus(`Ingested +${got.createdParties ?? 0} parties / +${got.createdInteractions ?? 0} interactions`, 'success');
      await reload();
    } finally {
      setBusy(false);
    }
  }

  async function submitCreateLead() {
    setBusy(true);
    try {
      const got = await window.mmg.businessOperations.prepareLeadCreate({
        partyDisplayName: newLeadForm.partyDisplayName,
        partyEmail: newLeadForm.partyEmail || undefined,
        title: newLeadForm.title,
        stage: newLeadForm.stage,
        subState: newLeadForm.subState || undefined,
        roundLabel: newLeadForm.roundLabel || undefined,
        ballInCourt: newLeadForm.ballInCourt,
        nextFollowUpAt: newLeadForm.nextFollowUpAt ? new Date(newLeadForm.nextFollowUpAt).toISOString() : undefined,
        summary: newLeadForm.summary || newLeadForm.title,
      });
      if (!got.ok) {
        flashStatus(String(got.message ?? 'Could not create lead'), 'error');
        return;
      }
      flashStatus('Lead created.', 'success');
      setNewLeadForm({
        partyDisplayName: '',
        partyEmail: '',
        title: '',
        stage: 'initiating',
        subState: '',
        roundLabel: '',
        ballInCourt: 'us',
        nextFollowUpAt: '',
        summary: '',
      });
      setCreateLeadDirty(false);
      setCreateLeadOpen(false);
      await reload();
    } finally {
      setBusy(false);
    }
  }

  function openEditLead(lead: Lead) {
    setEditLeadForm({
      leadId: lead.id,
      stage: lead.stage,
      customStage: '',
      subState: lead.subState ?? '',
      roundLabel: lead.roundLabel ?? '',
      ballInCourt: lead.ballInCourt,
      nextFollowUpAt: lead.nextFollowUpAt ? lead.nextFollowUpAt.slice(0, 10) : '',
      reason: '',
    });
    setEditLeadDirty(false);
    setEditLeadOpen(true);
  }

  async function submitEditLead() {
    setBusy(true);
    try {
      const stageToUse = editLeadForm.customStage.trim() || editLeadForm.stage;
      const got = await window.mmg.businessOperations.prepareLeadStateUpdate({
        leadId: editLeadForm.leadId,
        stage: stageToUse,
        customStageLabel: editLeadForm.customStage.trim() || undefined,
        subState: editLeadForm.subState,
        roundLabel: editLeadForm.roundLabel,
        ballInCourt: editLeadForm.ballInCourt,
        nextFollowUpAt: editLeadForm.nextFollowUpAt ? new Date(`${editLeadForm.nextFollowUpAt}T09:00:00.000Z`).toISOString() : null,
        reason: editLeadForm.reason || `Updated to ${stageToUse}`,
      });
      if (!got.ok) {
        flashStatus(String(got.message ?? 'Could not update lead'), 'error');
        return;
      }
      flashStatus('Lead state updated.', 'success');
      setEditLeadDirty(false);
      setEditLeadOpen(false);
      await reload();
      if (selectedLeadId) await selectLead(selectedLeadId);
    } finally {
      setBusy(false);
    }
  }

  async function quickPrepareReply(lead: Lead) {
    const msgs = leadDetail?.threadMessages ?? [];
    const last = msgs[msgs.length - 1];
    if (!last) {
      flashStatus('No linked email message found on this lead yet.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const got = await window.mmg.emailIntelligence.prepareReply({
        messageId: last.id,
        leadId: lead.id,
        bodyText: `Hi ${leadDetail?.party?.displayName ?? 'there'},\n\nFollowing up on ${lead.title}.\n\nBest regards,`,
      });
      if (!got.ok) {
        flashStatus(String(got.message ?? 'Could not prepare reply'), 'error');
        return;
      }
      flashStatus('Reply draft prepared for HITL approval in Email Intelligence.', 'success');
    } finally {
      setBusy(false);
    }
  }

  async function advancePub(id: string, stage: string) {
    setBusy(true);
    try {
      const got = await window.mmg.businessOperations.preparePublicationStage({ publicationId: id, stage });
      if (!got.ok) {
        flashStatus(String(got.message ?? 'Stage failed'), 'error');
        return;
      }
      flashStatus(got.honesty ? String(got.honesty) : `Stage → ${stage}`, got.requiresHitl ? 'warning' : 'success');
      await reload();
    } finally {
      setBusy(false);
    }
  }

  async function runHealth(propertyId: string) {
    setBusy(true);
    try {
      const got = await window.mmg.businessOperations.prepareWebsiteHealth(propertyId);
      if (!got.ok) {
        flashStatus(String(got.message ?? 'Health check failed'), 'error');
        return;
      }
      flashStatus(String(got.honesty ?? 'Synthetic health complete'), 'warning');
      await reload();
    } finally {
      setBusy(false);
    }
  }

  async function handoff(findingId: string) {
    setBusy(true);
    try {
      const got = await window.mmg.businessOperations.prepareWebsiteHandoff({ findingId });
      if (!got.ok) {
        flashStatus(String(got.message ?? 'Handoff failed'), 'error');
        return;
      }
      flashStatus('Development handoff prepared (no auto-deploy)', 'success');
      await reload();
    } finally {
      setBusy(false);
    }
  }

  const tabs: Array<{ id: Tab; label: string; icon?: ReactNode }> = [
    { id: 'leads', label: `Leads (${leads.length})`, icon: <Target size={14} /> },
    { id: 'relationships', label: 'Relationships', icon: <Users size={14} /> },
    { id: 'deadlines', label: 'Deadlines', icon: <CalendarClock size={14} /> },
    { id: 'opportunities', label: 'CRM opportunities' },
    { id: 'publishing', label: 'Publishing', icon: <FileText size={14} /> },
    { id: 'websites', label: 'Websites', icon: <Globe size={14} /> },
    { id: 'roadmap', label: 'Later phases' },
  ];

  const needsUsCount = leads.filter((l) => l.ballInCourt === 'us').length;
  const waitingThemCount = leads.filter((l) => l.ballInCourt === 'them').length;
  const activeDebateCount = leads.filter((l) => ['negotiating', 'proposal_review', 'executing'].includes(l.stage)).length;

  return (
    <div className="kf-root">
      <PageTitle hint="CRM, lead-following, publishing, and website operations.">
        <Building2 size={22} style={{ marginRight: 8, verticalAlign: 'middle' }} />
        Business Operations
      </PageTitle>

      <div className="kf-toolbar">
        <nav className="kf-subnav" aria-label="Business Operations sections">
          {tabs.map((t) => (
            <button key={t.id} type="button" className={`folio-mode-tab${tab === t.id ? ' is-active' : ''}`} onClick={() => setTab(t.id)}>
              {t.icon} {t.label}
            </button>
          ))}
        </nav>
        <div className="kf-toolbar-actions">
          <button
            type="button"
            className="kf-icon-btn is-ok"
            disabled={busy}
            title="New Lead"
            aria-label="New Lead"
            onClick={() => { setCreateLeadDirty(false); setCreateLeadOpen(true); }}
          >
            <Plus size={15} />
          </button>
          <button
            type="button"
            className="kf-icon-btn is-info"
            disabled={busy}
            title="Ingest email relationships"
            aria-label="Ingest email relationships"
            onClick={() => void ingestEmail()}
          >
            <Mail size={15} />
          </button>
        </div>
      </div>

      {tab === 'leads' ? (
        <div className="kf-browser">
          <div className="kf-stats-row">
            <div className="kf-stat"><strong>{leads.length}</strong><span>Total leads</span></div>
            <div className="kf-stat"><strong>{needsUsCount}</strong><span>Ball in our court</span></div>
            <div className="kf-stat"><strong>{waitingThemCount}</strong><span>Waiting their reply</span></div>
            <div className="kf-stat"><strong>{activeDebateCount}</strong><span>Negotiating / Executing</span></div>
          </div>

          <div className="kf-browser-filters">
            <input
              type="search"
              className="kf-input"
              placeholder="Filter leads, parties, rounds..."
              value={leadQuery}
              onChange={(e) => setLeadQuery(e.target.value)}
            />
            <select className="kf-select" value={leadStageFilter} onChange={(e) => setLeadStageFilter(e.target.value)}>
              <option value="all">All stages</option>
              {leadStages.map((s) => <option key={s.id} value={s.id}>{s.label}{s.custom ? ' (custom)' : ''}</option>)}
            </select>
            <select className="kf-select" value={leadBallFilter} onChange={(e) => setLeadBallFilter(e.target.value as typeof leadBallFilter)}>
              <option value="all">Ball: all</option>
              <option value="us">Ball: us</option>
              <option value="them">Ball: them</option>
              <option value="mutual">Ball: mutual</option>
              <option value="none">Ball: none</option>
            </select>
            <span className="kf-count">{filteredLeads.length} lead(s)</span>
          </div>

          <div className="kf-browser-split">
            <section className="kf-entry-list" aria-label="Lead pipeline">
              {filteredLeads.map((l) => {
                const party = partyById.get(l.partyId);
                return (
                  <button
                    key={l.id}
                    type="button"
                    className={`kf-entry-row${selectedLeadId === l.id ? ' is-selected' : ''}`}
                    onClick={() => void selectLead(l.id)}
                  >
                    <div className="kf-entry-row-top">
                      <span className="kf-entry-title">{l.title}</span>
                      <span className={`kf-badge ${l.ballInCourt === 'us' ? 'is-warn' : l.ballInCourt === 'them' ? 'is-accent' : l.ballInCourt === 'mutual' ? 'is-ok' : ''}`}>
                        ball: {l.ballInCourt}
                      </span>
                    </div>
                    <div className="kf-entry-sub">
                      {party?.displayName ?? l.partyId}{party?.organisationName ? ` · ${party.organisationName}` : ''} · <strong>{l.stage}</strong>
                    </div>
                    {l.roundLabel || l.subState ? (
                      <div className="kf-entry-excerpt">{l.roundLabel || l.subState}</div>
                    ) : null}
                    <div className="kf-entry-sub">
                      {l.nextFollowUpAt ? `Follow-up ${l.nextFollowUpAt.slice(0, 10)}` : 'No follow-up set'}
                      {l.threadIds.length ? ` · ${l.threadIds.length} thread(s)` : ''}
                    </div>
                  </button>
                );
              })}
              {!filteredLeads.length ? <div className="kf-empty">No leads match this filter.</div> : null}
            </section>

            <section className="kf-entry-viewer">
              {selectedLead ? (
                <>
                  <div className="kf-viewer-head">
                    <div>
                      <h3>{selectedLead.title}</h3>
                      <div className="muted">
                        {partyById.get(selectedLead.partyId)?.displayName ?? selectedLead.partyId}
                        {selectedLead.ownerEmployeeId ? ` · owner ${selectedLead.ownerEmployeeId}` : ''}
                      </div>
                    </div>
                    <div className="kf-card-actions">
                      <button
                        type="button"
                        className="kf-icon-btn is-accent"
                        disabled={busy}
                        title="Update stage, sub-state, round, or follow-up"
                        aria-label="Update lead state"
                        onClick={() => openEditLead(selectedLead)}
                      >
                        <Edit3 size={15} />
                      </button>
                      <button
                        type="button"
                        className="kf-icon-btn is-ok"
                        disabled={busy || !(leadDetail?.threadMessages?.length)}
                        title="Prepare reply draft (HITL)"
                        aria-label="Prepare reply draft"
                        onClick={() => void quickPrepareReply(selectedLead)}
                      >
                        <Reply size={15} />
                      </button>
                      <Link
                        to="/email-intelligence"
                        className="kf-icon-btn is-info"
                        title="Inspect in Email Intelligence"
                        aria-label="Inspect in Email Intelligence"
                      >
                        <Mail size={15} />
                      </Link>
                    </div>
                  </div>

                  <div className="kf-meta-strip">
                    <span className="kf-badge is-accent">Stage: {selectedLead.stage}</span>
                    <span className={`kf-badge ${selectedLead.ballInCourt === 'us' ? 'is-warn' : 'is-ok'}`}>Ball: {selectedLead.ballInCourt}</span>
                    {selectedLead.roundLabel ? <span className="kf-badge">{selectedLead.roundLabel}</span> : null}
                    {selectedLead.subState ? <span className="kf-badge">{selectedLead.subState}</span> : null}
                    {selectedLead.nextFollowUpAt ? <span>Next follow-up: {selectedLead.nextFollowUpAt.slice(0, 10)}</span> : null}
                  </div>

                  <p>{selectedLead.summary}</p>

                  <div className="kf-section">
                    <strong>Linked Email Thread ({leadDetail?.threadMessages?.length ?? 0})</strong>
                    {(leadDetail?.threadMessages?.length ?? 0) > 0 ? (
                      <ul style={{ listStyle: 'none', padding: 0, margin: '8px 0 0', display: 'grid', gap: 6 }}>
                        {leadDetail!.threadMessages!.map((m) => (
                          <li key={m.id} className="kf-card" style={{ padding: 8 }}>
                            <div className="kf-entry-row-top">
                              <strong>{m.direction === 'outbound' ? 'Sent' : 'Inbound'} · {m.subject}</strong>
                              <span className="muted">{m.receivedAt.slice(0, 19)}</span>
                            </div>
                            <div className="muted">{m.from} — {m.snippet}</div>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="muted">No synced messages linked to this lead’s thread yet.</p>
                    )}
                  </div>

                  <div className="kf-section">
                    <strong>State History ({selectedLead.stateHistory.length})</strong>
                    <ul style={{ paddingLeft: 18, margin: '8px 0 0' }}>
                      {[...selectedLead.stateHistory].reverse().map((h) => (
                        <li key={h.id}>
                          <strong>{h.fromStage ? `${h.fromStage} → ${h.toStage}` : h.toStage}</strong>
                          {h.toRoundLabel ? ` (${h.toRoundLabel})` : ''}
                          <div className="muted">{h.at.slice(0, 19)} · {h.actor} · {h.reason}</div>
                        </li>
                      ))}
                    </ul>
                  </div>
                </>
              ) : (
                <div className="kf-empty">Select a lead to inspect its stage, sub-state/round, linked email thread, and state history.</div>
              )}
            </section>
          </div>
        </div>
      ) : null}

      {tab === 'relationships' ? (
        <div className="kf-browser-split">
          <section className="kf-entry-list">
            {parties.map((p) => (
              <button key={p.id} type="button" className={`kf-entry-row${selectedId === p.id ? ' is-selected' : ''}`} onClick={() => void selectParty(p.id)}>
                <span className="kf-entry-title">{p.displayName}</span>
                <div className="kf-entry-sub">{p.kind} · {(p.relationshipTypes ?? []).join(', ')} · {p.identityConfidence}</div>
                {p.organisationName ? <div className="kf-entry-sub">{p.organisationName}</div> : null}
              </button>
            ))}
          </section>
          <section className="kf-entry-viewer">
            <h3 style={{ marginTop: 0 }}>Timeline</h3>
            {!selectedId ? <p className="muted">Select a party.</p> : null}
            <ul style={{ paddingLeft: 18 }}>
              {timeline.map((i) => (
                <li key={i.id}>
                  <strong>{i.title}</strong>
                  <div className="muted">{i.kind} · {i.at.slice(0, 19)}</div>
                  <div className="muted" style={{ fontSize: 12 }}>{(i.evidence ?? []).join(', ')}</div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      ) : null}

      {tab === 'deadlines' ? (
        <section className="kf-section">
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {deadlines.map((d) => (
              <li key={d.id} className="kf-card" style={{ padding: 10 }}>
                <strong>{d.title}</strong>
                <div className="muted">{d.kind} · {d.domain} · {d.status} · due {d.dueAt.slice(0, 10)}{d.leadId ? ` · lead ${d.leadId}` : ''}</div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {tab === 'opportunities' ? (
        <section className="kf-section">
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {opportunities.map((o) => (
              <li key={o.id} className="kf-card" style={{ padding: 10 }}>
                <strong>{o.title}</strong>
                <div className="muted">{o.status} · party {o.partyId}</div>
                <p style={{ margin: '4px 0' }}>{o.rationale}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {tab === 'publishing' ? (
        <section className="kf-section">
          <p className="muted">Lifecycle tracking linked to CRM parties. Public distribution still needs HITL. DOIs are never invented.</p>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 }}>
            {publications.map((p) => (
              <li key={p.id} className="kf-card" style={{ padding: 10 }}>
                <strong>{p.title}</strong>
                <div className="muted">{p.kind} · {p.stage} · parties {(p.partyIds ?? []).join(', ') || '—'}</div>
                <div className="muted">channels: {(p.channels ?? []).join(', ') || '—'}</div>
                <div style={{ display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void advancePub(p.id, 'revision')}>→ revision</button>
                  <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void advancePub(p.id, 'submission')}>→ submission</button>
                  <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void advancePub(p.id, 'published')}>→ published (HITL)</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {tab === 'websites' ? (
        <div style={{ display: 'grid', gap: 12 }}>
          <section className="kf-section">
            <p className="muted">Synthetic health only — not a live crawl. Findings create deadlines and development handoffs.</p>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 }}>
              {websites.map((w) => (
                <li key={w.id} className="kf-card" style={{ padding: 10 }}>
                  <strong>{w.title}</strong>
                  <div className="muted">{w.domain} · {w.status} · {(w.stack ?? []).join(', ')}</div>
                  <button type="button" className="btn btn-secondary" disabled={busy} style={{ marginTop: 6 }} onClick={() => void runHealth(w.id)}>
                    Run synthetic health
                  </button>
                </li>
              ))}
            </ul>
          </section>
          <section className="kf-section">
            <h3 style={{ marginTop: 0 }}>Findings</h3>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
              {findings.map((f) => (
                <li key={f.id} className="kf-card" style={{ padding: 10 }}>
                  <strong>{f.title}</strong>
                  <div className="muted">{f.severity} · {f.kind} · {f.status}</div>
                  <p style={{ margin: '4px 0' }}>{f.detail}</p>
                  {f.workProposal ? <div className="muted">Handoff: {f.workProposal}</div> : null}
                  {f.status === 'open' ? (
                    <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void handoff(f.id)}>
                      Prepare development handoff
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        </div>
      ) : null}

      {tab === 'roadmap' ? (
        <section className="kf-section">
          <p className="muted">Remaining I41 phases share this store — not separate apps.</p>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {scaffolds.map((s) => (
              <li key={s.id} className="kf-card" style={{ padding: 10 }}>
                <strong>{s.title}</strong>
                <div className="muted">{s.domain} · phaseReady=false</div>
                <p style={{ margin: '4px 0' }}>{s.summary}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {createLeadOpen ? (
        <ModalBackdrop
          onClose={() => setCreateLeadOpen(false)}
          allowBackdropDismiss={!createLeadDirty}
          onBlockedDismiss={() => flashStatus(blockedDismissMessage(), 'warning')}
        >
          <div className="modal-dialog" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>New Lead</h3>
            <div className="kf-sdlc-form">
              <label>
                Lead Title
                <input className="kf-input" value={newLeadForm.title} placeholder="Partnership proposal with Acme" onChange={(e) => { setCreateLeadDirty(true); setNewLeadForm({ ...newLeadForm, title: e.target.value }); }} />
              </label>
              <label>
                Contact / Party Name
                <input className="kf-input" value={newLeadForm.partyDisplayName} placeholder="Jordan Lee" onChange={(e) => { setCreateLeadDirty(true); setNewLeadForm({ ...newLeadForm, partyDisplayName: e.target.value }); }} />
              </label>
              <label>
                Contact Email (optional)
                <input className="kf-input" value={newLeadForm.partyEmail} placeholder="jordan@partner.com" onChange={(e) => { setCreateLeadDirty(true); setNewLeadForm({ ...newLeadForm, partyEmail: e.target.value }); }} />
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <label>
                  Stage
                  <select className="kf-select" value={newLeadForm.stage} onChange={(e) => { setCreateLeadDirty(true); setNewLeadForm({ ...newLeadForm, stage: e.target.value }); }}>
                    {leadStages.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                  </select>
                </label>
                <label>
                  Ball in Court
                  <select className="kf-select" value={newLeadForm.ballInCourt} onChange={(e) => { setCreateLeadDirty(true); setNewLeadForm({ ...newLeadForm, ballInCourt: e.target.value as Lead['ballInCourt'] }); }}>
                    <option value="us">Us</option>
                    <option value="them">Them</option>
                    <option value="mutual">Mutual</option>
                    <option value="none">None</option>
                  </select>
                </label>
              </div>
              <label>
                Round / Sub-state (optional)
                <input className="kf-input" value={newLeadForm.roundLabel} placeholder="Round 1 — feature proposal debate" onChange={(e) => { setCreateLeadDirty(true); setNewLeadForm({ ...newLeadForm, roundLabel: e.target.value }); }} />
              </label>
              <label>
                Summary
                <textarea className="kf-textarea" rows={3} value={newLeadForm.summary} onChange={(e) => { setCreateLeadDirty(true); setNewLeadForm({ ...newLeadForm, summary: e.target.value }); }} />
              </label>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setCreateLeadOpen(false)}>Cancel</button>
                <button type="button" className="btn primary" disabled={busy} onClick={() => void submitCreateLead()}>Create Lead</button>
              </div>
            </div>
          </div>
        </ModalBackdrop>
      ) : null}

      {editLeadOpen ? (
        <ModalBackdrop
          onClose={() => setEditLeadOpen(false)}
          allowBackdropDismiss={!editLeadDirty}
          onBlockedDismiss={() => flashStatus(blockedDismissMessage(), 'warning')}
        >
          <div className="modal-dialog" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Update Lead State</h3>
            <div className="kf-sdlc-form">
              <label>
                Stage
                <select className="kf-select" value={editLeadForm.stage} onChange={(e) => { setEditLeadDirty(true); setEditLeadForm({ ...editLeadForm, stage: e.target.value }); }}>
                  {leadStages.map((s) => <option key={s.id} value={s.id}>{s.label}{s.custom ? ' (custom)' : ''}</option>)}
                </select>
              </label>
              <label>
                Or New Custom Stage (optional)
                <input className="kf-input" value={editLeadForm.customStage} placeholder="e.g. legal_review or pilot_trial" onChange={(e) => { setEditLeadDirty(true); setEditLeadForm({ ...editLeadForm, customStage: e.target.value }); }} />
              </label>
              <label>
                Round Label
                <input className="kf-input" value={editLeadForm.roundLabel} placeholder="Round 2 — pricing & milestones" onChange={(e) => { setEditLeadDirty(true); setEditLeadForm({ ...editLeadForm, roundLabel: e.target.value }); }} />
              </label>
              <label>
                Sub-state
                <input className="kf-input" value={editLeadForm.subState} onChange={(e) => { setEditLeadDirty(true); setEditLeadForm({ ...editLeadForm, subState: e.target.value }); }} />
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <label>
                  Ball in Court
                  <select className="kf-select" value={editLeadForm.ballInCourt} onChange={(e) => { setEditLeadDirty(true); setEditLeadForm({ ...editLeadForm, ballInCourt: e.target.value as Lead['ballInCourt'] }); }}>
                    <option value="us">Us</option>
                    <option value="them">Them</option>
                    <option value="mutual">Mutual</option>
                    <option value="none">None</option>
                  </select>
                </label>
                <label>
                  Next Follow-up Date
                  <input className="kf-input" type="date" value={editLeadForm.nextFollowUpAt} onChange={(e) => { setEditLeadDirty(true); setEditLeadForm({ ...editLeadForm, nextFollowUpAt: e.target.value }); }} />
                </label>
              </div>
              <label>
                Transition Reason
                <input className="kf-input" value={editLeadForm.reason} placeholder="Moved to negotiating after Round 1 call" onChange={(e) => { setEditLeadDirty(true); setEditLeadForm({ ...editLeadForm, reason: e.target.value }); }} />
              </label>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setEditLeadOpen(false)}>Cancel</button>
                <button type="button" className="btn primary" disabled={busy} onClick={() => void submitEditLead()}>Save Transition</button>
              </div>
            </div>
          </div>
        </ModalBackdrop>
      ) : null}
    </div>
  );
}
