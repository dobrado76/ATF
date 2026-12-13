import { createHash } from 'node:crypto';
import type { EmailLink, EmailMessage, SocialEvent, SocialEventType, SocialPlatform } from './types.js';

function fingerprint(parts: string[]): string {
  return createHash('sha256').update(parts.join('|'), 'utf8').digest('hex').slice(0, 24);
}

function detectPlatform(text: string): SocialPlatform {
  const t = text.toLowerCase();
  if (t.includes('researchgate')) return 'researchgate';
  if (t.includes('linkedin')) return 'linkedin';
  if (t.includes('medium.com') || t.includes('medium ')) return 'medium';
  if (t.includes('substack')) return 'substack';
  if (t.includes('github')) return 'github';
  if (t.includes('bsky') || t.includes('bluesky')) return 'bluesky';
  if (t.includes('mastodon')) return 'mastodon';
  return 'other';
}

function extractActor(subject: string, body: string): { name: string; handle?: string } {
  const follow = /(?:^|\n)([A-Z][\w .'-]{1,60})\s+(?:followed you|started following)/i.exec(`${subject}\n${body}`);
  if (follow?.[1]) return { name: follow[1].trim() };
  const mentioned = /([A-Z][\w .'-]{1,60})\s+(?:mentioned you|commented on|replied)/i.exec(`${subject}\n${body}`);
  if (mentioned?.[1]) return { name: mentioned[1].trim() };
  const fromName = /"([^"]+)"/.exec(subject);
  if (fromName?.[1]) return { name: fromName[1] };
  return { name: 'Unknown actor' };
}

function eventType(subject: string, body: string): SocialEventType {
  const t = `${subject} ${body}`.toLowerCase();
  if (/followed you|new follower|started following/.test(t)) return 'new_follower';
  if (/connection request|wants to connect/.test(t)) return 'connection_request';
  if (/mentioned you|tagged you/.test(t)) return 'mention';
  if (/replied to|commented on/.test(t)) return 'reply';
  if (/liked your|reacted to/.test(t)) return 'like';
  if (/new paper|published|preprint|research alert/.test(t)) return 'new_publication';
  if (/discussion|thread|community/.test(t)) return 'discussion';
  return 'other';
}

function pickProfile(links: EmailLink[]): string | undefined {
  return links.find((l) => l.kind === 'profile')?.href ?? links.find((l) => /profile|author|people\//i.test(l.href))?.href;
}

function pickArticle(links: EmailLink[], subject: string, body: string): { title?: string; url?: string } {
  const article = links.find((l) => l.kind === 'article') ?? links.find((l) => /doi\.org|arxiv|paper|article|post/i.test(l.href));
  const titleMatch = /new paper[:\s]+(.+)$/i.exec(subject) || /“([^”]+)”|"([^"]+)"/.exec(body);
  return {
    title: titleMatch?.[1] ?? titleMatch?.[2] ?? article?.text,
    url: article?.href,
  };
}

/** Extract social/research events from a message. Does not fetch links. */
export function extractSocialEvents(message: EmailMessage, now = new Date().toISOString()): SocialEvent[] {
  const text = `${message.subject}\n${message.snippet}\n${message.bodyText}`;
  const type = eventType(message.subject, text);
  const looksSocial =
    type !== 'other'
    || /followed you|researchgate|linkedin|mastodon|bluesky|substack|github|new paper|discussion/i.test(text);
  if (!looksSocial) return [];

  const platform = detectPlatform(text);
  const actor = extractActor(message.subject, text);
  const article = pickArticle(message.links, message.subject, text);
  const profileUrl = pickProfile(message.links);
  const fp = fingerprint([message.id, platform, type, actor.name, profileUrl ?? '', article.url ?? '']);
  return [{
    id: `sev-${fp.slice(0, 12)}`,
    messageId: message.id,
    platform,
    eventType: type,
    actorName: actor.name,
    actorHandle: actor.handle,
    profileUrl,
    articleTitle: article.title,
    articleUrl: article.url,
    extractedAt: now,
    fingerprint: fp,
  }];
}

export function normaliseEmailLinks(raw: Array<{ href: string; text?: string }>): EmailLink[] {
  return raw.map((link) => {
    const href = link.href.trim();
    let kind: EmailLink['kind'] = 'other';
    if (/bit\.ly|tinyurl|login-secure|account-verify|credential/i.test(href)) kind = 'suspicious';
    else if (/utm_|tracking|click\./i.test(href)) kind = 'tracking';
    else if (/profile|people\/|author|@/.test(href)) kind = 'profile';
    else if (/doi\.org|arxiv|paper|article|post|publication/i.test(href)) kind = 'article';
    return { href, text: link.text, kind, fetchStatus: 'not_fetched' as const };
  });
}
