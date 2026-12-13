import type { EmailCategory, EmailClassification, EmailMessage, EmailPriority } from './types.js';

type RuleHit = { ruleId: string; categories: EmailCategory[]; priority: EmailPriority; reason: string };

function hitsFor(message: EmailMessage): RuleHit[] {
  const subject = message.subject.toLowerCase();
  const body = `${message.snippet} ${message.bodyText}`.toLowerCase();
  const from = message.from.toLowerCase();
  const hits: RuleHit[] = [];

  if (/verify your account|password reset|unusual sign-in|wire transfer|gift card|click here immediately/.test(`${subject} ${body}`)) {
    hits.push({
      ruleId: 'phish-heuristics',
      categories: ['suspicious_spam'],
      priority: 'suspicious',
      reason: 'Credential or urgency phishing heuristics matched.',
    });
  }
  if (/bit\.ly\/|tinyurl\.com|login-secure-|account-verify\./i.test(body) || message.links.some((l) => l.kind === 'suspicious')) {
    hits.push({
      ruleId: 'suspicious-link',
      categories: ['suspicious_spam'],
      priority: 'suspicious',
      reason: 'Suspicious or tracking-like link patterns present — do not auto-open.',
    });
  }
  if (/followed you|new follower|started following/i.test(`${subject} ${body}`)) {
    hits.push({
      ruleId: 'social-follow',
      categories: ['social_notification', 'new_follower'],
      priority: 'interesting',
      reason: 'Looks like a new-follower notification.',
    });
  }
  if (/mentioned you|commented on|replied to your|tagged you/i.test(`${subject} ${body}`)) {
    hits.push({
      ruleId: 'social-mention',
      categories: ['social_notification', 'mention_discussion'],
      priority: 'interesting',
      reason: 'Looks like a mention or discussion notification.',
    });
  }
  if (/new paper|preprint|doi\.org|arxiv|research alert|publication alert/i.test(`${subject} ${body}`)) {
    hits.push({
      ruleId: 'research-alert',
      categories: ['research_scientific', 'ai_technology_news'],
      priority: 'interesting',
      reason: 'Research or preprint alert language detected.',
    });
  }
  if (/newsletter|digest|unsubscribe|weekly roundup|promotional/i.test(`${subject} ${body}`) || /noreply@|no-reply@|newsletter@/.test(from)) {
    hits.push({
      ruleId: 'newsletter',
      categories: ['newsletter_digest', 'promotional'],
      priority: 'low',
      reason: 'Newsletter / promotional patterns.',
    });
  }
  if (/invoice|payment received|receipt|statement/i.test(`${subject} ${body}`)) {
    hits.push({
      ruleId: 'financial',
      categories: ['financial_transactional'],
      priority: 'important',
      reason: 'Financial / transactional language.',
    });
  }
  if (/action required|please approve|deadline|urgent|asap|requires your/i.test(`${subject} ${body}`)) {
    hits.push({
      ruleId: 'urgent-action',
      categories: ['urgent_action', 'important_professional'],
      priority: 'urgent',
      reason: 'Action / approval / deadline language.',
    });
  }
  if (/client|project update|collaboration|meeting notes/i.test(`${subject} ${body}`)) {
    hits.push({
      ruleId: 'client-collab',
      categories: ['client_collaboration', 'important_professional'],
      priority: 'important',
      reason: 'Client / collaboration language.',
    });
  }
  if (!hits.length) {
    hits.push({
      ruleId: 'fallback-unknown',
      categories: ['unknown'],
      priority: 'informational',
      reason: 'No strong deterministic rule matched.',
    });
  }
  return hits;
}

const PRIORITY_RANK: Record<EmailPriority, number> = {
  suspicious: 0,
  urgent: 1,
  important: 2,
  interesting: 3,
  informational: 4,
  low: 5,
};

/** Deterministic classification — rules before any paid inference. Does not mark read. */
export function classifyEmailMessage(message: EmailMessage, now = new Date().toISOString()): EmailClassification {
  const hits = hitsFor(message);
  const categories = [...new Set(hits.flatMap((h) => h.categories))];
  const priority = hits.reduce(
    (best, hit) => (PRIORITY_RANK[hit.priority] < PRIORITY_RANK[best] ? hit.priority : best),
    hits[0]!.priority,
  );
  const confidence: EmailClassification['confidence'] =
    hits.some((h) => h.ruleId === 'fallback-unknown') && hits.length === 1
      ? 'low'
      : hits.some((h) => h.priority === 'suspicious' || h.priority === 'urgent')
        ? 'high'
        : 'medium';
  return {
    categories,
    priority,
    confidence,
    reasons: hits.map((h) => h.reason),
    ruleIds: hits.map((h) => h.ruleId),
    classifiedAt: now,
    marksRead: false,
  };
}
