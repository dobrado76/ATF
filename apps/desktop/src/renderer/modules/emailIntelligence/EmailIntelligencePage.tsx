import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Archive,
  CheckCircle2,
  Flag,
  Mail,
  Pause,
  Play,
  Plus,
  Radar,
  RefreshCw,
  Reply,
  Send,
  Server,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { ModalBackdrop, blockedDismissMessage } from '../../components/ModalBackdrop';
import { PageTitle } from '../../components/PageTitle';
import { flashStatus } from '../../state/statusBar';

type Account = {
  id: string;
  label: string;
  address: string;
  displayName?: string;
  provider: string;
  status: string;
  lastSyncAt?: string;
  lastTestAt?: string;
  lastTestResult?: string;
  lastTestMessage?: string;
  connection?: {
    imapHost: string;
    imapPort: number;
    imapTls: boolean;
    imapStartTls?: boolean;
    smtpHost: string;
    smtpPort: number;
    smtpTls: boolean;
    smtpStartTls?: boolean;
    username: string;
    mailboxFolder?: string;
    hasStoredCredentials?: boolean;
  };
};

type Message = {
  id: string;
  accountId: string;
  threadId?: string;
  direction?: 'inbound' | 'outbound';
  subject: string;
  from: string;
  fromName?: string;
  to: string[];
  snippet: string;
  bodyText: string;
  receivedAt: string;
  labels: string[];
  read: boolean;
  linkedLeadId?: string;
  classification?: { categories: string[]; priority: string; reasons: string[]; confidence: string };
};

type Draft = {
  id: string;
  accountId: string;
  kind: 'reply' | 'compose';
  to: string[];
  cc: string[];
  subject: string;
  bodyText: string;
  threadId?: string;
  leadId?: string;
  hitlActionId?: string;
  status: string;
  preparedBy: string;
  sentAt?: string;
  lastError?: string;
  updatedAt: string;
};

type Engagement = { id: string; title: string; kind: string; status: string; rationale: string };
type RadarEntry = { id: string; displayName: string; touchCount: number; recommendation?: string; platforms: string[] };
type SubTab = 'inbox' | 'mailboxes' | 'drafts' | 'radar';

export function EmailIntelligencePage() {
  const [honesty, setHonesty] = useState('');
  const [tab, setTab] = useState<SubTab>('inbox');
  const [filter, setFilter] = useState<'inbox' | 'important' | 'sent' | 'social' | 'research' | 'suspicious' | 'archived'>('inbox');
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [engagements, setEngagements] = useState<Engagement[]>([]);
  const [radar, setRadar] = useState<RadarEntry[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [detail, setDetail] = useState<{ threadMessages?: Message[]; socialEvents?: unknown[] } | null>(null);
  const [busy, setBusy] = useState(false);

  // Add / Edit Mailbox modal state
  const [acctModalOpen, setAcctModalOpen] = useState(false);
  const [acctDirty, setAcctDirty] = useState(false);
  const [acctForm, setAcctForm] = useState({
    id: '',
    label: '',
    address: '',
    displayName: '',
    imapHost: '',
    imapPort: '993',
    imapTls: true,
    imapStartTls: false,
    smtpHost: '',
    smtpPort: '465',
    smtpTls: true,
    smtpStartTls: false,
    username: '',
    password: '',
    mailboxFolder: 'INBOX',
  });

  // Compose / Reply modal state
  const [composeModal, setComposeModal] = useState<{
    open: boolean;
    mode: 'compose' | 'reply';
    replyMessageId?: string;
    accountId: string;
    to: string;
    cc: string;
    subject: string;
    bodyText: string;
    leadId: string;
  }>({
    open: false,
    mode: 'compose',
    accountId: '',
    to: '',
    cc: '',
    subject: '',
    bodyText: '',
    leadId: '',
  });
  const [composeDirty, setComposeDirty] = useState(false);

  const selected = messages.find((m) => m.id === selectedId) ?? null;

  const visible = useMemo(() => {
    return messages.filter((m) => {
      if (filter === 'inbox') return m.labels.includes('inbox');
      if (filter === 'sent') return m.labels.includes('sent') || m.direction === 'outbound';
      if (filter === 'archived') return m.labels.includes('archived');
      if (filter === 'suspicious') return m.classification?.priority === 'suspicious' || m.labels.includes('suspicious');
      if (filter === 'important') return m.classification?.priority === 'urgent' || m.classification?.priority === 'important';
      if (filter === 'social') return (m.classification?.categories ?? []).some((c) => c.includes('social') || c === 'new_follower');
      if (filter === 'research') return (m.classification?.categories ?? []).includes('research_scientific');
      return true;
    });
  }, [messages, filter]);

  async function reload() {
    const listed = await window.mmg.emailIntelligence.list();
    if (!listed.ok) return;
    setAccounts((listed.accounts as Account[]) ?? []);
    setMessages((listed.messages as Message[]) ?? []);
    setDrafts((listed.drafts as Draft[]) ?? []);
    setEngagements((listed.engagements as Engagement[]) ?? []);
    setRadar((listed.radar as RadarEntry[]) ?? []);
    if (listed.honesty) setHonesty(String(listed.honesty));
  }

  useEffect(() => {
    void (async () => {
      const caps = await window.mmg.emailIntelligence.capabilities();
      if (caps.ok) setHonesty(String(caps.honesty ?? ''));
      await reload();
    })();
  }, []);

  async function select(id: string) {
    setSelectedId(id);
    const got = await window.mmg.emailIntelligence.get(id);
    if (got.ok) setDetail(got as { threadMessages?: Message[]; socialEvents?: unknown[] });
  }

  async function run(action: () => Promise<Record<string, unknown>>, okMsg: string) {
    setBusy(true);
    try {
      const got = await action();
      if (!got.ok) {
        flashStatus(String(got.message ?? 'Action failed'), 'error');
        return;
      }
      flashStatus(okMsg, 'success');
      await reload();
      if (selectedId) await select(selectedId);
    } finally {
      setBusy(false);
    }
  }

  function openNewAccountModal() {
    setAcctForm({
      id: '',
      label: '',
      address: '',
      displayName: '',
      imapHost: '',
      imapPort: '993',
      imapTls: true,
      imapStartTls: false,
      smtpHost: '',
      smtpPort: '465',
      smtpTls: true,
      smtpStartTls: false,
      username: '',
      password: '',
      mailboxFolder: 'INBOX',
    });
    setAcctDirty(false);
    setAcctModalOpen(true);
  }

  function openEditAccountModal(acct: Account) {
    setAcctForm({
      id: acct.id,
      label: acct.label,
      address: acct.address,
      displayName: acct.displayName ?? '',
      imapHost: acct.connection?.imapHost ?? '',
      imapPort: String(acct.connection?.imapPort ?? 993),
      imapTls: acct.connection?.imapTls !== false,
      imapStartTls: Boolean(acct.connection?.imapStartTls),
      smtpHost: acct.connection?.smtpHost ?? '',
      smtpPort: String(acct.connection?.smtpPort ?? 465),
      smtpTls: acct.connection?.smtpTls !== false,
      smtpStartTls: Boolean(acct.connection?.smtpStartTls),
      username: acct.connection?.username ?? acct.address,
      password: '',
      mailboxFolder: acct.connection?.mailboxFolder ?? 'INBOX',
    });
    setAcctDirty(false);
    setAcctModalOpen(true);
  }

  async function saveAccountSubmit() {
    setBusy(true);
    try {
      const got = await window.mmg.emailIntelligence.saveAccount({
        id: acctForm.id || undefined,
        label: acctForm.label || acctForm.address,
        address: acctForm.address,
        displayName: acctForm.displayName || undefined,
        imapHost: acctForm.imapHost,
        imapPort: Number(acctForm.imapPort) || (acctForm.imapStartTls ? 143 : 993),
        imapTls: acctForm.imapTls,
        imapStartTls: acctForm.imapStartTls,
        smtpHost: acctForm.smtpHost,
        smtpPort: Number(acctForm.smtpPort) || (acctForm.smtpStartTls ? 587 : 465),
        smtpTls: acctForm.smtpTls,
        smtpStartTls: acctForm.smtpStartTls,
        username: acctForm.username || acctForm.address,
        password: acctForm.password || undefined,
        mailboxFolder: acctForm.mailboxFolder || 'INBOX',
      });
      if (!got.ok) {
        flashStatus(String(got.message ?? 'Could not save mailbox'), 'error');
        return;
      }
      flashStatus('Mailbox saved (credentials stored in OS encrypted storage).', 'success');
      setAcctDirty(false);
      setAcctModalOpen(false);
      await reload();
    } finally {
      setBusy(false);
    }
  }

  function openCompose(mode: 'compose' | 'reply', msg?: Message) {
    const defaultAcct = accounts.find((a) => a.provider === 'imap_smtp' && a.status === 'connected')?.id ?? accounts[0]?.id ?? '';
    setComposeModal({
      open: true,
      mode,
      replyMessageId: msg?.id,
      accountId: msg?.accountId ?? defaultAcct,
      to: msg ? msg.from : '',
      cc: '',
      subject: msg ? (/^\s*re:/i.test(msg.subject) ? msg.subject : `Re: ${msg.subject}`) : '',
      bodyText: '',
      leadId: msg?.linkedLeadId ?? '',
    });
    setComposeDirty(false);
  }

  async function submitDraft() {
    setBusy(true);
    try {
      const got = composeModal.mode === 'reply' && composeModal.replyMessageId
        ? await window.mmg.emailIntelligence.prepareReply({
            messageId: composeModal.replyMessageId,
            accountId: composeModal.accountId || undefined,
            to: composeModal.to ? composeModal.to.split(',').map((s) => s.trim()).filter(Boolean) : undefined,
            cc: composeModal.cc ? composeModal.cc.split(',').map((s) => s.trim()).filter(Boolean) : undefined,
            subject: composeModal.subject || undefined,
            bodyText: composeModal.bodyText,
            leadId: composeModal.leadId || undefined,
          })
        : await window.mmg.emailIntelligence.prepareCompose({
            accountId: composeModal.accountId || undefined,
            to: composeModal.to,
            cc: composeModal.cc || undefined,
            subject: composeModal.subject,
            bodyText: composeModal.bodyText,
            leadId: composeModal.leadId || undefined,
          });
      if (!got.ok) {
        flashStatus(String(got.message ?? 'Could not prepare draft'), 'error');
        return;
      }
      flashStatus('Draft prepared and submitted for HITL approval (not sent yet).', 'success');
      setComposeDirty(false);
      setComposeModal((prev) => ({ ...prev, open: false }));
      setTab('drafts');
      await reload();
    } finally {
      setBusy(false);
    }
  }

  async function createLeadFromMessage(msg: Message) {
    const isOutbound = msg.direction === 'outbound';
    const counterpartyEmail = isOutbound ? (msg.to[0] || msg.from) : msg.from;
    const counterpartyName = isOutbound
      ? counterpartyEmail.split('@')[0]
      : (msg.fromName || msg.from.split('@')[0]);
    await run(
      () =>
        window.mmg.businessOperations.prepareLeadCreate({
          partyDisplayName: counterpartyName,
          partyEmail: counterpartyEmail,
          title: msg.subject,
          threadId: msg.threadId,
          emailAccountId: msg.accountId,
          stage: isOutbound ? 'waiting_their_reply' : 'needs_our_reply',
          ballInCourt: isOutbound ? 'them' : 'us',
          summary: msg.snippet,
          linkedMessageId: msg.id,
          reason: 'Created from Email Intelligence message',
        }),
      'Lead created and linked to email thread.',
    );
  }

  const pendingDraftsCount = drafts.filter((d) => d.status === 'pending_approval' || d.status === 'draft').length;

  return (
    <div className="kf-root">
      <PageTitle hint="Multi-mailbox IMAP/SMTP + fixture accounts. Read-only IMAP sync never marks mail read. Outbound email requires HITL approval.">
        <Mail size={22} style={{ marginRight: 8, verticalAlign: 'middle' }} />
        Email Intelligence
      </PageTitle>
      <div className="kf-toolbar">
        <nav className="kf-subnav" aria-label="Email Intelligence views">
          <button type="button" className={`folio-mode-tab${tab === 'inbox' ? ' is-active' : ''}`} onClick={() => setTab('inbox')}>
            <Mail size={14} /> Inbox ({messages.length})
          </button>
          <button type="button" className={`folio-mode-tab${tab === 'mailboxes' ? ' is-active' : ''}`} onClick={() => setTab('mailboxes')}>
            <Server size={14} /> Mailboxes ({accounts.length})
          </button>
          <button type="button" className={`folio-mode-tab${tab === 'drafts' ? ' is-active' : ''}`} onClick={() => setTab('drafts')}>
            <Send size={14} /> Drafts &amp; Send ({pendingDraftsCount})
          </button>
          <button type="button" className={`folio-mode-tab${tab === 'radar' ? ' is-active' : ''}`} onClick={() => setTab('radar')}>
            <Radar size={14} /> Radar ({radar.length})
          </button>
        </nav>

        <div className="kf-toolbar-actions">
          <button
            type="button"
            className="kf-icon-btn is-accent"
            disabled={busy}
            title="Sync IMAP mailboxes (read-only)"
            aria-label="Sync IMAP mailboxes (read-only)"
            onClick={() => void run(() => window.mmg.emailIntelligence.syncMailbox({}), 'Read-only IMAP sync complete')}
          >
            <RefreshCw size={15} />
          </button>
          <button
            type="button"
            className="kf-icon-btn is-ok"
            disabled={busy}
            title="Compose new email draft (HITL)"
            aria-label="Compose new email draft"
            onClick={() => openCompose('compose')}
          >
            <Plus size={15} />
          </button>
          <button
            type="button"
            className="kf-icon-btn is-info"
            disabled={busy}
            title="Add IMAP/SMTP mailbox"
            aria-label="Add IMAP/SMTP mailbox"
            onClick={openNewAccountModal}
          >
            <Server size={15} />
          </button>
        </div>
      </div>

      {tab === 'inbox' ? (
        <div className="kf-browser">
          <div className="kf-browser-filters">
            {(['inbox', 'important', 'sent', 'social', 'research', 'suspicious', 'archived'] as const).map((key) => (
              <button
                key={key}
                type="button"
                className={filter === key ? 'btn' : 'btn btn-secondary'}
                onClick={() => setFilter(key)}
              >
                {key}
              </button>
            ))}
            <span className="kf-count">{visible.length} message(s)</span>
          </div>

          <div className="kf-browser-split">
            <section className="kf-entry-list" aria-label="Email list">
              {visible.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`kf-entry-row${selectedId === m.id ? ' is-selected' : ''}`}
                  onClick={() => void select(m.id)}
                >
                  <div className="kf-entry-row-top">
                    <span className="kf-entry-title">{m.subject}</span>
                    <span className={`kf-badge ${m.classification?.priority === 'urgent' ? 'is-danger' : m.classification?.priority === 'important' ? 'is-warn' : ''}`}>
                      {m.classification?.priority ?? (m.direction === 'outbound' ? 'sent' : 'unclassified')}
                    </span>
                  </div>
                  <div className="kf-entry-sub">{m.fromName ? `${m.fromName} <${m.from}>` : m.from}</div>
                  <div className="kf-entry-excerpt">{m.snippet}</div>
                </button>
              ))}
              {!visible.length ? <div className="kf-empty">No messages in this filter.</div> : null}
            </section>

            <section className="kf-entry-viewer">
              {selected ? (
                <>
                  <div className="kf-viewer-head">
                    <h3>{selected.subject}</h3>
                    <div className="kf-card-actions">
                      <button
                        type="button"
                        className="kf-icon-btn is-accent"
                        disabled={busy}
                        title="Prepare reply draft (HITL)"
                        aria-label="Prepare reply draft"
                        onClick={() => openCompose('reply', selected)}
                      >
                        <Reply size={15} />
                      </button>
                      <button
                        type="button"
                        className="kf-icon-btn is-ok"
                        disabled={busy}
                        title="Track as Lead in Business Operations"
                        aria-label="Track as Lead"
                        onClick={() => void createLeadFromMessage(selected)}
                      >
                        <Users size={15} />
                      </button>
                      <button
                        type="button"
                        className="kf-icon-btn is-info"
                        disabled={busy}
                        title="Classify (read state unchanged)"
                        aria-label="Classify message"
                        onClick={() => void run(() => window.mmg.emailIntelligence.classify(selected.id), 'Classified (read unchanged)')}
                      >
                        <Sparkles size={15} />
                      </button>
                      <button
                        type="button"
                        className="kf-icon-btn is-warn"
                        disabled={busy}
                        title="Flag for follow-up"
                        aria-label="Flag message"
                        onClick={() => void run(() => window.mmg.emailIntelligence.mailboxAction({ messageId: selected.id, action: 'flag' }), 'Flagged')}
                      >
                        <Flag size={15} />
                      </button>
                      <button
                        type="button"
                        className="kf-icon-btn"
                        disabled={busy}
                        title="Archive"
                        aria-label="Archive message"
                        onClick={() => void run(() => window.mmg.emailIntelligence.mailboxAction({ messageId: selected.id, action: 'archive' }), 'Archived')}
                      >
                        <Archive size={15} />
                      </button>
                      <button
                        type="button"
                        className="kf-icon-btn"
                        disabled={busy}
                        title="Propose follow-back (no auto-follow)"
                        aria-label="Propose follow-back"
                        onClick={() => void run(() => window.mmg.emailIntelligence.proposeFollow({ messageId: selected.id }), 'Follow-back proposed (not executed)')}
                      >
                        <UserPlus size={15} />
                      </button>
                      <button
                        type="button"
                        className="kf-icon-btn"
                        disabled={busy}
                        title="Propose Channel engagement opportunity"
                        aria-label="Propose Channel engagement opportunity"
                        onClick={() => void run(() => window.mmg.emailIntelligence.proposeEngagement({ messageId: selected.id }), 'Engagement opportunity proposed')}
                      >
                        <Radar size={15} />
                      </button>
                    </div>
                  </div>

                  <div className="kf-meta-strip">
                    <span>From: {selected.from}</span>
                    <span>To: {(selected.to ?? []).join(', ')}</span>
                    <span>Received: {selected.receivedAt.slice(0, 19)}</span>
                    {selected.threadId ? <span>Thread: {selected.threadId}</span> : null}
                    {selected.linkedLeadId ? <span className="kf-badge is-ok">Lead: {selected.linkedLeadId}</span> : null}
                    <span className="kf-badge is-warn">Untrusted email content</span>
                  </div>

                  <div className="kf-viewer-body">
                    <pre className="code-block" style={{ whiteSpace: 'pre-wrap' }}>{selected.bodyText || selected.snippet}</pre>
                  </div>

                  {(detail?.threadMessages?.length ?? 0) > 1 ? (
                    <div className="kf-section">
                      <strong>Thread ({detail?.threadMessages?.length} messages)</strong>
                      <ul style={{ listStyle: 'none', padding: 0, margin: '8px 0 0', display: 'grid', gap: 6 }}>
                        {detail!.threadMessages!.map((tm) => (
                          <li key={tm.id} className="kf-card" style={{ padding: 8 }}>
                            <div className="kf-entry-row-top">
                              <strong>{tm.direction === 'outbound' ? 'Sent' : 'Inbound'} · {tm.from}</strong>
                              <span className="muted">{tm.receivedAt.slice(0, 19)}</span>
                            </div>
                            <div className="muted">{tm.snippet}</div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {selected.classification ? (
                    <div className="kf-section">
                      <strong>Classification</strong>
                      <div className="muted">{selected.classification.categories.join(', ')} · {selected.classification.confidence}</div>
                      <ul>
                        {selected.classification.reasons.map((r) => <li key={r}>{r}</li>)}
                      </ul>
                    </div>
                  ) : null}
                </>
              ) : (
                <div className="kf-empty">Select a message to inspect its thread, classification, and lead/reply actions.</div>
              )}
            </section>
          </div>
        </div>
      ) : null}

      {tab === 'mailboxes' ? (
        <section className="kf-section">
          <div className="kf-toolbar">
            <div>
              <strong>Connected Mailboxes</strong>
              <p className="muted" style={{ margin: '4px 0 0' }}>
                Connect one or more IMAP/SMTP accounts (e.g. <code>meaningfulness.com.au</code>). Passwords live only in OS-encrypted <code>safeStorage</code>.
              </p>
            </div>
            <button type="button" className="btn primary" onClick={openNewAccountModal}>
              <Plus size={14} /> Add IMAP/SMTP Mailbox
            </button>
          </div>

          <div className="kf-package-grid">
            {accounts.map((acct) => (
              <article key={acct.id} className="kf-card">
                <div className="kf-card-head">
                  <div>
                    <div className="kf-card-title">{acct.label}</div>
                    <div className="kf-card-meta">{acct.address} · {acct.provider}</div>
                  </div>
                  <div className="kf-badges">
                    <span className={`kf-badge ${acct.status === 'connected' ? 'is-ok' : acct.status === 'error' ? 'is-danger' : 'is-warn'}`}>
                      {acct.status}
                    </span>
                    {acct.connection?.hasStoredCredentials ? (
                      <span className="kf-badge-icon is-ok" title="Credentials encrypted in OS safeStorage">
                        <ShieldCheck size={13} />
                      </span>
                    ) : null}
                  </div>
                </div>

                {acct.connection ? (
                  <div className="kf-card-desc">
                    <div>IMAP: {acct.connection.imapHost}:{acct.connection.imapPort} ({acct.connection.imapTls ? 'TLS' : 'Plain'})</div>
                    <div>SMTP: {acct.connection.smtpHost}:{acct.connection.smtpPort} ({acct.connection.smtpTls ? 'TLS' : acct.connection.smtpStartTls ? 'STARTTLS' : 'Plain'})</div>
                    {acct.lastSyncAt ? <div>Last sync: {acct.lastSyncAt.slice(0, 19)}</div> : null}
                    {acct.lastTestMessage ? <div className="muted">{acct.lastTestMessage}</div> : null}
                  </div>
                ) : (
                  <div className="kf-card-desc">Synthetic demo fixture mailbox.</div>
                )}

                <div className="kf-card-foot">
                  <div className="kf-card-action-bar">
                    <div className="kf-card-actions-left">
                      {acct.provider === 'imap_smtp' ? (
                        <>
                          <button
                            type="button"
                            className="kf-icon-btn is-accent"
                            disabled={busy}
                            title="Test IMAP & SMTP connection"
                            aria-label="Test connection"
                            onClick={() => void run(() => window.mmg.emailIntelligence.testAccount(acct.id), 'IMAP & SMTP connection verified')}
                          >
                            <CheckCircle2 size={15} />
                          </button>
                          <button
                            type="button"
                            className="kf-icon-btn is-info"
                            disabled={busy || acct.status === 'paused'}
                            title="Sync mailbox (read-only)"
                            aria-label="Sync mailbox"
                            onClick={() => void run(() => window.mmg.emailIntelligence.syncMailbox({ accountId: acct.id }), 'Mailbox synced (read-only)')}
                          >
                            <RefreshCw size={15} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            disabled={busy}
                            onClick={() => openEditAccountModal(acct)}
                          >
                            Edit
                          </button>
                        </>
                      ) : null}
                    </div>
                    <div className="kf-card-actions-right">
                      {acct.provider === 'imap_smtp' ? (
                        <>
                          <button
                            type="button"
                            className={`kf-icon-btn ${acct.status === 'paused' ? 'is-ok' : 'is-warn'}`}
                            disabled={busy}
                            title={acct.status === 'paused' ? 'Resume mailbox' : 'Pause mailbox'}
                            aria-label={acct.status === 'paused' ? 'Resume mailbox' : 'Pause mailbox'}
                            onClick={() => void run(() => window.mmg.emailIntelligence.pauseAccount({ accountId: acct.id, paused: acct.status !== 'paused' }), acct.status === 'paused' ? 'Mailbox resumed' : 'Mailbox paused')}
                          >
                            {acct.status === 'paused' ? <Play size={15} /> : <Pause size={15} />}
                          </button>
                          <button
                            type="button"
                            className="kf-icon-btn is-danger"
                            disabled={busy}
                            title="Remove mailbox & clear encrypted credentials"
                            aria-label="Remove mailbox"
                            onClick={() => void run(() => window.mmg.emailIntelligence.removeAccount(acct.id), 'Mailbox and credentials removed')}
                          >
                            <Trash2 size={15} />
                          </button>
                        </>
                      ) : null}
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {tab === 'drafts' ? (
        <section className="kf-section">
          <div className="kf-toolbar">
            <div>
              <strong>Outbound Drafts &amp; HITL Send Queue</strong>
              <p className="muted" style={{ margin: '4px 0 0' }}>
                Agents can only prepare drafts. Clicking <strong>Approve &amp; Send</strong> explicitly approves the bound payload and dispatches via SMTP.
              </p>
            </div>
            <button type="button" className="btn primary" onClick={() => openCompose('compose')}>
              <Plus size={14} /> Compose Draft
            </button>
          </div>

          <div className="kf-package-grid">
            {drafts.map((d) => (
              <article key={d.id} className="kf-card">
                <div className="kf-card-head">
                  <div>
                    <div className="kf-card-title">{d.subject}</div>
                    <div className="kf-card-meta">To: {d.to.join(', ')} · {d.kind} · by {d.preparedBy}</div>
                  </div>
                  <span className={`kf-badge ${d.status === 'sent' ? 'is-ok' : d.status === 'failed' ? 'is-danger' : 'is-warn'}`}>
                    {d.status}
                  </span>
                </div>
                <pre className="code-block" style={{ whiteSpace: 'pre-wrap', maxHeight: 140, overflow: 'auto' }}>{d.bodyText}</pre>
                {d.leadId ? <div className="muted">Linked lead: {d.leadId}</div> : null}
                {d.lastError ? <div className="kf-warn-text">{d.lastError}</div> : null}
                <div className="kf-card-foot">
                  <div className="kf-card-action-bar">
                    <div className="kf-card-actions-left">
                      {d.status !== 'sent' ? (
                        <button
                          type="button"
                          className="btn primary"
                          disabled={busy}
                          onClick={() => void run(() => window.mmg.emailIntelligence.sendApprovedDraft({ draftId: d.id, approveFirst: true }), 'Email approved and sent via SMTP')}
                        >
                          <Send size={14} /> {d.status === 'failed' ? 'Retry Approve & Send' : 'Approve & Send'}
                        </button>
                      ) : (
                        <span className="muted">Sent {d.sentAt?.slice(0, 19)}</span>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            ))}
            {!drafts.length ? <div className="kf-empty">No outbound drafts yet. Reply to a thread or compose a new email.</div> : null}
          </div>
        </section>
      ) : null}

      {tab === 'radar' ? (
        <section className="kf-section">
          <div className="kf-toolbar">
            <strong>Relationship Radar &amp; Engagement Candidates</strong>
            <Link to="/channels" className="btn btn-secondary">Channel opportunities</Link>
          </div>
          <div className="kf-package-grid">
            {radar.map((row) => (
              <article key={row.id} className="kf-card">
                <div className="kf-card-title">{row.displayName}</div>
                <div className="kf-card-meta">{row.touchCount} touches · {(row.platforms ?? []).join(', ')}</div>
                {row.recommendation ? <div className="kf-card-desc">{row.recommendation}</div> : null}
              </article>
            ))}
            {!radar.length ? <div className="kf-empty">No relationship touches yet.</div> : null}
          </div>
          {engagements.length ? (
            <div style={{ marginTop: 12 }}>
              <strong>Engagement candidates</strong>
              <ul style={{ paddingLeft: 18 }}>
                {engagements.slice(0, 10).map((e) => (
                  <li key={e.id}>{e.title} — <span className="muted">{e.kind} · {e.status}</span></li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}

      {acctModalOpen ? (
        <ModalBackdrop
          onClose={() => setAcctModalOpen(false)}
          allowBackdropDismiss={!acctDirty}
          onBlockedDismiss={() => flashStatus(blockedDismissMessage(), 'warning')}
        >
          <div className="modal-dialog" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>{acctForm.id ? 'Edit IMAP/SMTP Mailbox' : 'Add IMAP/SMTP Mailbox'}</h3>
            <p className="muted">Credentials are encrypted with OS <code>safeStorage</code> and never written to canonical library JSON.</p>
            <div className="kf-sdlc-form">
              <label>
                Label
                <input className="kf-input" value={acctForm.label} placeholder="Meaningfulness Business" onChange={(e) => { setAcctDirty(true); setAcctForm({ ...acctForm, label: e.target.value }); }} />
              </label>
              <label>
                Email Address
                <input className="kf-input" value={acctForm.address} placeholder="hello@meaningfulness.com.au" onChange={(e) => { setAcctDirty(true); setAcctForm({ ...acctForm, address: e.target.value }); }} />
              </label>
              <label>
                Display Name (optional)
                <input className="kf-input" value={acctForm.displayName} placeholder="Meaningfulness Media Group" onChange={(e) => { setAcctDirty(true); setAcctForm({ ...acctForm, displayName: e.target.value }); }} />
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1.3fr', gap: 8 }}>
                <label>
                  IMAP Host
                  <input className="kf-input" value={acctForm.imapHost} placeholder="mail.meaningfulness.com.au" onChange={(e) => { setAcctDirty(true); setAcctForm({ ...acctForm, imapHost: e.target.value }); }} />
                </label>
                <label>
                  IMAP Port
                  <input
                    className="kf-input"
                    value={acctForm.imapPort}
                    onChange={(e) => {
                      const port = e.target.value;
                      setAcctDirty(true);
                      if (port.trim() === '143') {
                        setAcctForm({ ...acctForm, imapPort: port, imapTls: false, imapStartTls: true });
                      } else if (port.trim() === '993') {
                        setAcctForm({ ...acctForm, imapPort: port, imapTls: true, imapStartTls: false });
                      } else {
                        setAcctForm({ ...acctForm, imapPort: port });
                      }
                    }}
                  />
                </label>
                <label>
                  IMAP Security
                  <select
                    className="kf-select"
                    value={acctForm.imapTls ? 'tls' : acctForm.imapStartTls ? 'starttls' : 'plain'}
                    onChange={(e) => {
                      const mode = e.target.value;
                      setAcctDirty(true);
                      if (mode === 'tls') {
                        setAcctForm({ ...acctForm, imapTls: true, imapStartTls: false, imapPort: acctForm.imapPort === '143' ? '993' : acctForm.imapPort });
                      } else if (mode === 'starttls') {
                        setAcctForm({ ...acctForm, imapTls: false, imapStartTls: true, imapPort: acctForm.imapPort === '993' ? '143' : acctForm.imapPort });
                      } else {
                        setAcctForm({ ...acctForm, imapTls: false, imapStartTls: false });
                      }
                    }}
                  >
                    <option value="tls">Implicit TLS (993)</option>
                    <option value="starttls">STARTTLS (143)</option>
                    <option value="plain">Plain (localhost)</option>
                  </select>
                </label>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1.3fr', gap: 8 }}>
                <label>
                  SMTP Host
                  <input className="kf-input" value={acctForm.smtpHost} placeholder="mail.meaningfulness.com.au" onChange={(e) => { setAcctDirty(true); setAcctForm({ ...acctForm, smtpHost: e.target.value }); }} />
                </label>
                <label>
                  SMTP Port
                  <input
                    className="kf-input"
                    value={acctForm.smtpPort}
                    onChange={(e) => {
                      const port = e.target.value;
                      setAcctDirty(true);
                      if (port.trim() === '587') {
                        setAcctForm({ ...acctForm, smtpPort: port, smtpTls: false, smtpStartTls: true });
                      } else if (port.trim() === '465') {
                        setAcctForm({ ...acctForm, smtpPort: port, smtpTls: true, smtpStartTls: false });
                      } else {
                        setAcctForm({ ...acctForm, smtpPort: port });
                      }
                    }}
                  />
                </label>
                <label>
                  SMTP Security
                  <select
                    className="kf-select"
                    value={acctForm.smtpTls ? 'tls' : acctForm.smtpStartTls ? 'starttls' : 'plain'}
                    onChange={(e) => {
                      const mode = e.target.value;
                      setAcctDirty(true);
                      if (mode === 'tls') {
                        setAcctForm({ ...acctForm, smtpTls: true, smtpStartTls: false, smtpPort: acctForm.smtpPort === '587' ? '465' : acctForm.smtpPort });
                      } else if (mode === 'starttls') {
                        setAcctForm({ ...acctForm, smtpTls: false, smtpStartTls: true, smtpPort: acctForm.smtpPort === '465' ? '587' : acctForm.smtpPort });
                      } else {
                        setAcctForm({ ...acctForm, smtpTls: false, smtpStartTls: false });
                      }
                    }}
                  >
                    <option value="tls">Implicit TLS (465)</option>
                    <option value="starttls">STARTTLS (587)</option>
                    <option value="plain">Plain (localhost)</option>
                  </select>
                </label>
              </div>
              <label>
                Username (defaults to email address)
                <input className="kf-input" value={acctForm.username} placeholder="hello@meaningfulness.com.au" onChange={(e) => { setAcctDirty(true); setAcctForm({ ...acctForm, username: e.target.value }); }} />
              </label>
              <label>
                Password / App-Password {acctForm.id ? '(leave blank to keep existing)' : ''}
                <input className="kf-input" type="password" value={acctForm.password} onChange={(e) => { setAcctDirty(true); setAcctForm({ ...acctForm, password: e.target.value }); }} />
              </label>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setAcctModalOpen(false)}>Cancel</button>
                <button type="button" className="btn primary" disabled={busy} onClick={() => void saveAccountSubmit()}>Save Mailbox</button>
              </div>
            </div>
          </div>
        </ModalBackdrop>
      ) : null}

      {composeModal.open ? (
        <ModalBackdrop
          onClose={() => setComposeModal((prev) => ({ ...prev, open: false }))}
          allowBackdropDismiss={!composeDirty}
          onBlockedDismiss={() => flashStatus(blockedDismissMessage(), 'warning')}
        >
          <div className="modal-dialog" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>{composeModal.mode === 'reply' ? 'Prepare Email Reply (HITL)' : 'Compose Email Draft (HITL)'}</h3>
            <div className="kf-sdlc-form">
              <label>
                From Mailbox
                <select className="kf-select" value={composeModal.accountId} onChange={(e) => { setComposeDirty(true); setComposeModal({ ...composeModal, accountId: e.target.value }); }}>
                  {accounts.map((a) => <option key={a.id} value={a.id}>{a.label} ({a.address})</option>)}
                </select>
              </label>
              <label>
                To
                <input className="kf-input" value={composeModal.to} placeholder="contact@partner.com" onChange={(e) => { setComposeDirty(true); setComposeModal({ ...composeModal, to: e.target.value }); }} />
              </label>
              <label>
                Subject
                <input className="kf-input" value={composeModal.subject} onChange={(e) => { setComposeDirty(true); setComposeModal({ ...composeModal, subject: e.target.value }); }} />
              </label>
              <label>
                Linked Lead ID (optional)
                <input className="kf-input" value={composeModal.leadId} placeholder="lead-..." onChange={(e) => { setComposeDirty(true); setComposeModal({ ...composeModal, leadId: e.target.value }); }} />
              </label>
              <label>
                Message Body
                <textarea className="kf-textarea" rows={6} value={composeModal.bodyText} onChange={(e) => { setComposeDirty(true); setComposeModal({ ...composeModal, bodyText: e.target.value }); }} />
              </label>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setComposeModal((prev) => ({ ...prev, open: false }))}>Cancel</button>
                <button type="button" className="btn primary" disabled={busy} onClick={() => void submitDraft()}>Prepare Draft for HITL</button>
              </div>
            </div>
          </div>
        </ModalBackdrop>
      ) : null}
    </div>
  );
}
