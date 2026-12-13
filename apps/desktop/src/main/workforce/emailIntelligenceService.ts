import path from 'node:path';
import { app, safeStorage } from 'electron';
import {
  deleteEmailAccount,
  emailDraftHitlMaterial,
  ensureDemoMailbox,
  getEmailMessage,
  getEmailThread,
  getRelationshipRadar,
  listEmailIntelligence,
  prepareEmailClassification,
  prepareEmailCompose,
  prepareEmailEngagementOpportunity,
  prepareEmailMailboxAction,
  prepareEmailReply,
  prepareSocialFollowProposal,
  readEmailIntelStore,
  recordOutboundSentMessage,
  recordSyncedMessages,
  searchEmailIntelligence,
  setEmailAccountStatus,
  updateEmailDraft,
  upsertImapSmtpAccount,
} from '@mmg/domain/emailIntelligence';
import { recordLeadInboundEmail, recordLeadOutboundEmail } from '@mmg/domain/businessOperations';
import {
  assertPublicationAllowed,
  readHitlStore,
  transitionHitl,
  upsertHitlAction,
  writeHitlStore,
  type HitlActor,
} from '@mmg/domain/hitl';
import { hitlService } from '../hitlService.js';
import { libraryService } from '../libraryService.js';
import { createEmailCredentialStore, type EmailCredentialPort } from './emailCredentials.js';
import { sendSmtpEmail, syncImapMailboxReadOnly, testImapSmtpConnection } from './emailTransport.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string; code?: string };

const OWNER_ACTOR: HitlActor = { kind: 'human', id: 'local-owner', label: 'Owner' };

export type EmailServiceDeps = {
  getLibraryContext: () => { root: string; libraryId: string; flavour: 'emberforge' | 'meridian' | 'watershed' } | null;
  credentials: EmailCredentialPort;
  submitHitlOutbound: typeof hitlService.submitOutbound;
  decideHitl: typeof hitlService.decide;
};

function defaultCredentialStore(): EmailCredentialPort {
  return createEmailCredentialStore({
    filePath: () => path.join(app.getPath('userData'), 'email-credentials.json'),
    secrets: safeStorage,
  });
}

function defaultLibraryContext(): { root: string; libraryId: string; flavour: 'emberforge' | 'meridian' | 'watershed' } | null {
  const root = libraryService.getRoot();
  if (!root) return null;
  const libraryId = libraryService.status().libraryId ?? path.basename(root);
  const lower = libraryId.toLowerCase();
  const flavour = lower.includes('meridian')
    ? 'meridian'
    : lower.includes('watershed')
      ? 'watershed'
      : 'emberforge';
  return { root, libraryId, flavour };
}

export function createEmailIntelligenceService(deps: EmailServiceDeps) {
  const ctx = () => deps.getLibraryContext();

  return {
    capabilities(): Result<{
      mailboxReady: true;
      imapSmtpReady: true;
      credentialEncryptionAvailable: boolean;
      gmailOauthReady: false;
      outlookOauthReady: false;
      liveSocialFollowReady: false;
      honesty: string;
    }> {
      return {
        ok: true,
        mailboxReady: true,
        imapSmtpReady: true,
        credentialEncryptionAvailable: deps.credentials.encryptionAvailable(),
        gmailOauthReady: false,
        outlookOauthReady: false,
        liveSocialFollowReady: false,
        honesty:
          'Email Intelligence: multi-mailbox IMAP/SMTP (credentials in OS safeStorage, read-only IMAP sync via EXAMINE/BODY.PEEK[]) + fixture accounts + deterministic triage + HITL-gated outbound send. Gmail/Outlook OAuth and live social follow APIs remain deferred.',
      };
    },

    list(): Result<Record<string, unknown>> {
      const opened = ctx();
      if (!opened) return { ok: false, message: 'Open a library first.' };
      ensureDemoMailbox(opened.root, { libraryId: opened.libraryId, flavour: opened.flavour });
      const listed = listEmailIntelligence(opened.root);
      const accounts = listed.accounts.map((acct) =>
        acct.connection
          ? {
              ...acct,
              connection: {
                ...acct.connection,
                hasStoredCredentials: deps.credentials.has(acct.connection.credentialRef),
              },
            }
          : acct,
      );
      return {
        ...listed,
        accounts,
        credentialEncryptionAvailable: deps.credentials.encryptionAvailable(),
        ok: true as const,
      };
    },

    get(messageId: string): Result<Record<string, unknown>> {
      const opened = ctx();
      if (!opened) return { ok: false, message: 'Open a library first.' };
      const got = getEmailMessage(opened.root, messageId);
      if (!got.ok) return got;
      return { ...got, ok: true as const };
    },

    getThread(threadId: string): Result<Record<string, unknown>> {
      const opened = ctx();
      if (!opened) return { ok: false, message: 'Open a library first.' };
      return { ...getEmailThread(opened.root, threadId), ok: true as const };
    },

    saveAccount(input: {
      id?: string;
      label: string;
      address: string;
      displayName?: string;
      imapHost: string;
      imapPort?: number;
      imapTls?: boolean;
      imapStartTls?: boolean;
      smtpHost: string;
      smtpPort?: number;
      smtpTls?: boolean;
      smtpStartTls?: boolean;
      username?: string;
      password?: string;
      smtpPassword?: string;
      mailboxFolder?: string;
      allowInsecureLocalhost?: boolean;
      status?: 'connected' | 'paused' | 'error' | 'demo';
    }): Result<Record<string, unknown>> {
      const opened = ctx();
      if (!opened) return { ok: false, message: 'Open a library first.' };

      const saved = upsertImapSmtpAccount(opened.root, {
        id: input.id,
        libraryId: opened.libraryId,
        label: input.label,
        address: input.address,
        displayName: input.displayName,
        imapHost: input.imapHost,
        imapPort: input.imapPort,
        imapTls: input.imapTls,
        imapStartTls: input.imapStartTls,
        smtpHost: input.smtpHost,
        smtpPort: input.smtpPort,
        smtpTls: input.smtpTls,
        smtpStartTls: input.smtpStartTls,
        username: input.username,
        mailboxFolder: input.mailboxFolder,
        allowInsecureLocalhost: input.allowInsecureLocalhost,
        status: input.status,
      });
      if (!saved.ok) return saved;

      const credRef = saved.account.connection?.credentialRef;
      if (credRef && input.password?.trim()) {
        try {
          deps.credentials.write(credRef, {
            username: saved.account.connection?.username || saved.account.address,
            password: input.password,
            ...(input.smtpPassword?.trim() ? { smtpPassword: input.smtpPassword } : {}),
          });
        } catch (err) {
          return {
            ok: false,
            message: err instanceof Error ? err.message : 'Failed to store encrypted credentials.',
          };
        }
        const refreshed = upsertImapSmtpAccount(opened.root, {
          id: saved.account.id,
          libraryId: opened.libraryId,
          label: saved.account.label,
          address: saved.account.address,
          displayName: saved.account.displayName,
          imapHost: saved.account.connection!.imapHost,
          imapPort: saved.account.connection!.imapPort,
          imapTls: saved.account.connection!.imapTls,
          imapStartTls: saved.account.connection!.imapStartTls,
          smtpHost: saved.account.connection!.smtpHost,
          smtpPort: saved.account.connection!.smtpPort,
          smtpTls: saved.account.connection!.smtpTls,
          smtpStartTls: saved.account.connection!.smtpStartTls,
          username: saved.account.connection!.username,
          mailboxFolder: saved.account.connection!.mailboxFolder,
          credentialRef: credRef,
          hasStoredCredentials: true,
          allowInsecureLocalhost: saved.account.connection!.allowInsecureLocalhost,
          status: saved.account.status,
        });
        if (refreshed.ok) {
          return { ok: true, account: refreshed.account, credentialsStoredInSafeStorage: true };
        }
      }

      return {
        ok: true,
        account: {
          ...saved.account,
          connection: saved.account.connection
            ? {
                ...saved.account.connection,
                hasStoredCredentials: credRef ? deps.credentials.has(credRef) : false,
              }
            : undefined,
        },
        credentialsStoredInSafeStorage: credRef ? deps.credentials.has(credRef) : false,
      };
    },

    async testAccount(accountId: string): Promise<Result<Record<string, unknown>>> {
      const opened = ctx();
      if (!opened) return { ok: false, message: 'Open a library first.' };
      const store = readEmailIntelStore(opened.root);
      const account = store.accounts.find((a) => a.id === accountId);
      if (!account) return { ok: false, message: `Account not found: ${accountId}` };
      if (account.provider === 'fixture' || !account.connection) {
        return { ok: true, imapOk: false, smtpOk: false, message: 'Fixture demo mailbox — no external IMAP/SMTP server.' };
      }
      const creds = deps.credentials.read(account.connection.credentialRef);
      if (!creds) {
        setEmailAccountStatus(opened.root, {
          accountId,
          status: 'error',
          lastTestResult: 'failed',
          lastTestMessage: 'Missing stored credentials in OS safeStorage.',
        });
        return { ok: false, message: 'No credentials stored for this mailbox. Edit the account and save its password / app-password.' };
      }
      const result = await testImapSmtpConnection({
        config: account.connection,
        credentials: creds,
        fromAddress: account.address,
      });
      setEmailAccountStatus(opened.root, {
        accountId,
        status: result.ok ? (account.status === 'paused' ? 'paused' : 'connected') : 'error',
        lastTestResult: result.ok ? 'ok' : 'failed',
        lastTestMessage: result.message,
      });
      if (!result.ok) {
        return { ok: false, message: result.message };
      }
      return { ...result, ok: true };
    },

    pauseAccount(accountId: string, paused: boolean): Result<Record<string, unknown>> {
      const opened = ctx();
      if (!opened) return { ok: false, message: 'Open a library first.' };
      const got = setEmailAccountStatus(opened.root, {
        accountId,
        status: paused ? 'paused' : 'connected',
      });
      if (!got.ok) return got;
      return { ...got, ok: true as const };
    },

    removeAccount(accountId: string): Result<Record<string, unknown>> {
      const opened = ctx();
      if (!opened) return { ok: false, message: 'Open a library first.' };
      const got = deleteEmailAccount(opened.root, accountId);
      if (!got.ok) return got;
      if (got.credentialRef) {
        deps.credentials.clear(got.credentialRef);
      }
      return { ...got, ok: true as const };
    },

    async syncMailbox(input?: { accountId?: string; limit?: number }): Promise<Result<Record<string, unknown>>> {
      const opened = ctx();
      if (!opened) return { ok: false, message: 'Open a library first.' };
      const store = readEmailIntelStore(opened.root);
      const targets = input?.accountId
        ? store.accounts.filter((a) => a.id === input.accountId)
        : store.accounts.filter((a) => (a.provider === 'imap_smtp' || a.provider === 'imap') && a.status !== 'paused');

      if (!targets.length) {
        return {
          ok: true,
          syncedCount: 0,
          accountsSynced: 0,
          updatedLeads: [],
          note: input?.accountId
            ? `No account found with id ${input.accountId}.`
            : 'No active IMAP/SMTP accounts to sync. Add or resume a mailbox first.',
        };
      }

      let syncedCount = 0;
      const updatedLeadIds = new Set<string>();
      const errors: string[] = [];
      const syncedAccountIds: string[] = [];

      for (const account of targets) {
        if (account.provider === 'fixture' || !account.connection) {
          continue;
        }
        if (account.status === 'paused') {
          errors.push(`${account.address}: paused`);
          continue;
        }
        const creds = deps.credentials.read(account.connection.credentialRef);
        if (!creds) {
          errors.push(`${account.address}: missing encrypted credentials`);
          setEmailAccountStatus(opened.root, {
            accountId: account.id,
            status: 'error',
            lastTestMessage: 'Missing stored credentials.',
          });
          continue;
        }
        const fetched = await syncImapMailboxReadOnly({
          config: account.connection,
          credentials: creds,
          sinceUid: account.lastSyncUid,
          limit: input?.limit ?? 50,
        });
        if (!fetched.ok) {
          errors.push(`${account.address}: ${fetched.message}`);
          setEmailAccountStatus(opened.root, {
            accountId: account.id,
            status: 'error',
            lastTestMessage: fetched.message,
          });
          continue;
        }
        const recorded = recordSyncedMessages(opened.root, {
          accountId: account.id,
          messages: fetched.messages,
        });
        if (!recorded.ok) {
          errors.push(`${account.address}: ${recorded.message}`);
          continue;
        }
        syncedAccountIds.push(account.id);
        syncedCount += recorded.syncedCount;
        // Propagate inbound signals to tracked leads in Business Operations.
        for (const msg of recorded.newMessages) {
          if (msg.direction === 'inbound') {
            const leadRes = recordLeadInboundEmail(opened.root, msg);
            if (leadRes.ok) {
              for (const lead of leadRes.updatedLeads) updatedLeadIds.add(lead.id);
            }
          }
        }
      }

      if (errors.length && !syncedAccountIds.length) {
        return { ok: false, message: errors.join('; ') };
      }

      return {
        ok: true,
        syncedCount,
        accountsSynced: syncedAccountIds.length,
        syncedAccountIds,
        updatedLeadIds: [...updatedLeadIds],
        examinedReadOnly: true,
        ...(errors.length ? { warnings: errors } : {}),
      };
    },

    prepareReply(input: {
      messageId: string;
      bodyText: string;
      subject?: string;
      to?: string[];
      cc?: string[];
      accountId?: string;
      leadId?: string;
      preparedBy?: string;
      requestingEmployeeId?: string;
    }): Result<Record<string, unknown>> {
      const opened = ctx();
      if (!opened) return { ok: false, message: 'Open a library first.' };
      const prepared = prepareEmailReply(opened.root, {
        messageId: input.messageId,
        bodyText: input.bodyText,
        subject: input.subject,
        to: input.to,
        cc: input.cc,
        accountId: input.accountId,
        leadId: input.leadId,
        preparedBy: input.preparedBy ?? input.requestingEmployeeId ?? 'local-owner',
      });
      if (!prepared.ok) return prepared;

      const store = readEmailIntelStore(opened.root);
      const account = store.accounts.find((a) => a.id === prepared.draft.accountId);
      const connectorMode = account?.provider === 'imap_smtp' ? 'api' : 'draft_only';
      const submitted = deps.submitHitlOutbound({
        actionType: 'email_send',
        targetSystem: account?.provider === 'imap_smtp' ? `smtp:${account.address}` : 'email-fixture',
        material: emailDraftHitlMaterial(prepared.draft),
        preview: {
          title: `Email reply: ${prepared.draft.subject}`,
          body: [
            `From: ${account?.address ?? prepared.draft.accountId}`,
            `To: ${prepared.draft.to.join(', ')}`,
            ...(prepared.draft.cc.length ? [`Cc: ${prepared.draft.cc.join(', ')}`] : []),
            ...(prepared.draft.inReplyTo ? [`In-Reply-To: ${prepared.draft.inReplyTo}`] : []),
            ...(prepared.draft.leadId ? [`Lead: ${prepared.draft.leadId}`] : []),
            '',
            prepared.draft.bodyText,
          ].join('\n'),
          reason: 'Outbound email reply prepared for human review and send approval.',
        },
        subjectEntityId: prepared.draft.id,
        subjectEntityType: 'email_draft',
        requestingEmployeeId: input.requestingEmployeeId,
        destination: prepared.draft.to.join(', '),
        connectorMode,
      });

      if (!submitted.ok) return submitted;
      const linked = updateEmailDraft(opened.root, {
        draftId: prepared.draft.id,
        hitlActionId: submitted.action.id,
        status: 'pending_approval',
      });
      return {
        ok: true,
        draft: linked.ok ? linked.draft : prepared.draft,
        hitlAction: submitted.action,
        requiresHitl: true,
        sent: false,
      };
    },

    prepareCompose(input: {
      accountId?: string;
      to: string[] | string;
      cc?: string[] | string;
      subject: string;
      bodyText: string;
      threadId?: string;
      inReplyTo?: string;
      references?: string[];
      leadId?: string;
      preparedBy?: string;
      requestingEmployeeId?: string;
    }): Result<Record<string, unknown>> {
      const opened = ctx();
      if (!opened) return { ok: false, message: 'Open a library first.' };
      const prepared = prepareEmailCompose(opened.root, {
        accountId: input.accountId,
        to: input.to,
        cc: input.cc,
        subject: input.subject,
        bodyText: input.bodyText,
        threadId: input.threadId,
        inReplyTo: input.inReplyTo,
        references: input.references,
        leadId: input.leadId,
        preparedBy: input.preparedBy ?? input.requestingEmployeeId ?? 'local-owner',
      });
      if (!prepared.ok) return prepared;

      const store = readEmailIntelStore(opened.root);
      const account = store.accounts.find((a) => a.id === prepared.draft.accountId);
      const connectorMode = account?.provider === 'imap_smtp' ? 'api' : 'draft_only';
      const submitted = deps.submitHitlOutbound({
        actionType: 'email_send',
        targetSystem: account?.provider === 'imap_smtp' ? `smtp:${account.address}` : 'email-fixture',
        material: emailDraftHitlMaterial(prepared.draft),
        preview: {
          title: `Email compose: ${prepared.draft.subject}`,
          body: [
            `From: ${account?.address ?? prepared.draft.accountId}`,
            `To: ${prepared.draft.to.join(', ')}`,
            ...(prepared.draft.cc.length ? [`Cc: ${prepared.draft.cc.join(', ')}`] : []),
            ...(prepared.draft.leadId ? [`Lead: ${prepared.draft.leadId}`] : []),
            '',
            prepared.draft.bodyText,
          ].join('\n'),
          reason: 'Outbound email draft prepared for human review and send approval.',
        },
        subjectEntityId: prepared.draft.id,
        subjectEntityType: 'email_draft',
        requestingEmployeeId: input.requestingEmployeeId,
        destination: prepared.draft.to.join(', '),
        connectorMode,
      });

      if (!submitted.ok) return submitted;
      const linked = updateEmailDraft(opened.root, {
        draftId: prepared.draft.id,
        hitlActionId: submitted.action.id,
        status: 'pending_approval',
      });
      return {
        ok: true,
        draft: linked.ok ? linked.draft : prepared.draft,
        hitlAction: submitted.action,
        requiresHitl: true,
        sent: false,
      };
    },

    /**
     * Send an outbound email draft through SMTP ONLY on explicit human action (`origin: 'human'`)
     * with a valid, payload-bound HITL authorisation.
     */
    async sendApprovedDraft(input: {
      draftId?: string;
      hitlActionId?: string;
      approveFirst?: boolean;
      origin: 'human' | 'automation';
      followUpDays?: number;
    }): Promise<Result<Record<string, unknown>>> {
      if (input.origin !== 'human') {
        return {
          ok: false,
          code: 'human_origin_required',
          message: 'Automated or agent callers cannot send email. Explicit human approval and click required.',
        };
      }
      const opened = ctx();
      if (!opened) return { ok: false, message: 'Open a library first.' };

      const store = readEmailIntelStore(opened.root);
      const draft = input.draftId
        ? (store.drafts ?? []).find((d) => d.id === input.draftId)
        : input.hitlActionId
          ? (store.drafts ?? []).find((d) => d.hitlActionId === input.hitlActionId)
          : undefined;
      if (!draft) return { ok: false, message: 'Email draft not found.' };
      if (draft.status === 'sent') {
        return { ok: false, message: `Draft ${draft.id} was already sent.` };
      }

      let hitlId = input.hitlActionId ?? draft.hitlActionId;
      if (!hitlId) {
        return { ok: false, code: 'not_approved', message: 'Draft has no HITL approval record.' };
      }

      const material = emailDraftHitlMaterial(draft);
      if (input.approveFirst) {
        const currentStore = readHitlStore(opened.root);
        const existingAction = currentStore.actions.find((a) => a.id === hitlId);
        if (existingAction?.state === 'failed') {
          // Re-submit a fresh HITL email_send action when the owner explicitly retries a failed SMTP send.
          const accountForRetry = store.accounts.find((a) => a.id === draft.accountId);
          const resubmitted = deps.submitHitlOutbound({
            actionType: 'email_send',
            targetSystem: accountForRetry?.provider === 'imap_smtp' ? `smtp:${accountForRetry.address}` : 'email-fixture',
            material,
            preview: {
              title: `Retry email send: ${draft.subject}`,
              body: `To: ${draft.to.join(', ')}\n\n${draft.bodyText.slice(0, 600)}`,
              reason: 'Owner retrying email delivery after a previous SMTP failure.',
            },
            subjectEntityId: draft.id,
            subjectEntityType: 'email_draft',
            destination: draft.to.join(', '),
            connectorMode: accountForRetry?.provider === 'imap_smtp' ? 'api' : 'draft_only',
          });
          if (!resubmitted.ok) return resubmitted;
          hitlId = resubmitted.action.id;
          updateEmailDraft(opened.root, { draftId: draft.id, status: 'pending_approval', hitlActionId: hitlId, lastError: '' });
          const decided = deps.decideHitl({ id: hitlId, transition: 'approve', material });
          if (!decided.ok) return decided;
        } else if (existingAction?.state === 'pending_approval') {
          const decided = deps.decideHitl({ id: hitlId, transition: 'approve', material });
          if (!decided.ok) return decided;
        }
      }

      const now = new Date().toISOString();
      let hitlStore = readHitlStore(opened.root, now);
      const action = hitlStore.actions.find((a) => a.id === hitlId);
      if (!action) return { ok: false, code: 'not_approved', message: `HITL action not found: ${hitlId}` };

      const gate = assertPublicationAllowed({
        action,
        material,
        now,
        requesterIsAutomated: false,
      });
      if (!gate.ok) {
        return { ok: false, code: gate.code, message: gate.message };
      }

      const account = store.accounts.find((a) => a.id === draft.accountId);
      if (!account || account.provider !== 'imap_smtp' || !account.connection) {
        return {
          ok: false,
          code: 'manual_required',
          message: 'This mailbox is a fixture/demo account without SMTP transport. Connect a real IMAP/SMTP mailbox to send.',
        };
      }
      if (account.status === 'paused') {
        return { ok: false, message: `Account ${account.address} is paused. Resume it before sending.` };
      }

      const creds = deps.credentials.read(account.connection.credentialRef);
      if (!creds) {
        return { ok: false, message: `Missing encrypted credentials for ${account.address}.` };
      }

      const executing = transitionHitl(gate.action, 'start_execute', { now, by: OWNER_ACTOR });
      if (!executing.ok) return executing;
      hitlStore = upsertHitlAction(hitlStore, executing.action, now);
      writeHitlStore(opened.root, hitlStore);

      const sent = await sendSmtpEmail({
        config: account.connection,
        credentials: creds,
        fromAddress: account.address,
        fromDisplayName: account.displayName || account.label,
        to: draft.to,
        cc: draft.cc,
        subject: draft.subject,
        bodyText: draft.bodyText,
        inReplyTo: draft.inReplyTo,
        references: draft.references,
      });

      const doneAt = new Date().toISOString();
      if (!sent.ok) {
        const failed = transitionHitl(executing.action, 'fail', { now: doneAt, by: OWNER_ACTOR, reason: sent.message });
        if (failed.ok) {
          failed.action.executionResult = { ok: false, message: sent.message };
          hitlStore = upsertHitlAction(readHitlStore(opened.root, doneAt), failed.action, doneAt);
          writeHitlStore(opened.root, hitlStore);
        }
        updateEmailDraft(opened.root, { draftId: draft.id, status: 'failed', lastError: sent.message, now: doneAt });
        return { ok: false, message: `SMTP send failed: ${sent.message}` };
      }

      const completed = transitionHitl(executing.action, 'complete', { now: doneAt, by: OWNER_ACTOR });
      if (completed.ok) {
        completed.action.executedAt = doneAt;
        completed.action.executionResult = { ok: true, remoteId: sent.messageIdHeader, message: sent.serverResponse };
        hitlStore = upsertHitlAction(readHitlStore(opened.root, doneAt), completed.action, doneAt);
        writeHitlStore(opened.root, hitlStore);
      }

      const recorded = recordOutboundSentMessage(opened.root, {
        draftId: draft.id,
        messageIdHeader: sent.messageIdHeader,
        sentAt: doneAt,
        actor: OWNER_ACTOR.id,
      });
      if (!recorded.ok) return recorded;

      const leadUpdate = recordLeadOutboundEmail(opened.root, {
        message: recorded.message,
        leadId: draft.leadId,
        draftId: draft.id,
        actor: OWNER_ACTOR.id,
        followUpDays: input.followUpDays,
        now: doneAt,
      });

      return {
        ok: true,
        draft: recorded.draft,
        message: recorded.message,
        messageIdHeader: sent.messageIdHeader,
        updatedLeads: leadUpdate.ok ? leadUpdate.updatedLeads : [],
        hitlAction: completed.ok ? completed.action : executing.action,
      };
    },

    classify(messageId: string): Result<Record<string, unknown>> {
      const opened = ctx();
      if (!opened) return { ok: false, message: 'Open a library first.' };
      const got = prepareEmailClassification(opened.root, messageId);
      if (!got.ok) return got;
      return { ...got, ok: true as const };
    },

    mailboxAction(input: { messageId: string; action: 'archive' | 'flag' | 'star' | 'mark_suspicious' | 'restore_inbox' }): Result<Record<string, unknown>> {
      const opened = ctx();
      if (!opened) return { ok: false, message: 'Open a library first.' };
      const got = prepareEmailMailboxAction(opened.root, input);
      if (!got.ok) return got;
      return { ...got, ok: true as const };
    },

    proposeFollow(input: { messageId: string; relevanceNote?: string }): Result<Record<string, unknown>> {
      const opened = ctx();
      if (!opened) return { ok: false, message: 'Open a library first.' };
      const got = prepareSocialFollowProposal(opened.root, input);
      if (!got.ok) return got;
      return { ...got, ok: true as const };
    },

    proposeEngagement(input: { messageId: string; topic?: string }): Result<Record<string, unknown>> {
      const opened = ctx();
      if (!opened) return { ok: false, message: 'Open a library first.' };
      const got = prepareEmailEngagementOpportunity(opened.root, input);
      if (!got.ok) return got;
      return { ...got, ok: true as const };
    },

    radar(): Result<Record<string, unknown>> {
      const opened = ctx();
      if (!opened) return { ok: false, message: 'Open a library first.' };
      ensureDemoMailbox(opened.root, { libraryId: opened.libraryId, flavour: opened.flavour });
      return { ...getRelationshipRadar(opened.root), ok: true as const };
    },

    search(query: string): Result<Record<string, unknown>> {
      const opened = ctx();
      if (!opened) return { ok: false, message: 'Open a library first.' };
      ensureDemoMailbox(opened.root, { libraryId: opened.libraryId, flavour: opened.flavour });
      return { ...searchEmailIntelligence(opened.root, query), ok: true as const };
    },
  };
}

export const emailIntelligenceService = createEmailIntelligenceService({
  getLibraryContext: defaultLibraryContext,
  credentials: defaultCredentialStore(),
  submitHitlOutbound: (input) => hitlService.submitOutbound(input),
  decideHitl: (input) => hitlService.decide(input),
});
