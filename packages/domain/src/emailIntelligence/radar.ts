import type {
  EmailIntelligenceStore,
  RelationshipRadarEntry,
  RelationshipTouch,
  SocialPlatform,
} from './types.js';

function actorKey(name: string, platform?: SocialPlatform, profileUrl?: string): string {
  return (profileUrl || `${platform ?? 'other'}:${name}`).toLowerCase();
}

/** Relationship Radar — view over engagement history, not a standalone social DB. */
export function buildRelationshipRadar(store: EmailIntelligenceStore): RelationshipRadarEntry[] {
  const byActor = new Map<string, RelationshipRadarEntry>();

  const ensure = (key: string, displayName: string, platform?: SocialPlatform) => {
    let row = byActor.get(key);
    if (!row) {
      row = {
        id: `radar-${key.replace(/[^a-z0-9]+/gi, '-').slice(0, 40)}`,
        actorKey: key,
        displayName,
        platforms: platform ? [platform] : [],
        touches: [],
        touchCount: 0,
        lastTouchAt: '',
      };
      byActor.set(key, row);
    } else if (platform && !row.platforms.includes(platform)) {
      row.platforms.push(platform);
    }
    return row;
  };

  for (const event of store.socialEvents) {
    const key = actorKey(event.actorName, event.platform, event.profileUrl);
    const row = ensure(key, event.actorName, event.platform);
    const touch: RelationshipTouch = {
      at: event.extractedAt,
      kind: event.eventType,
      messageId: event.messageId,
      socialEventId: event.id,
      note: `${event.eventType} on ${event.platform}`,
    };
    row.touches.push(touch);
  }

  for (const engagement of store.engagements) {
    const event = store.socialEvents.find((e) => e.id === engagement.socialEventId);
    const name = event?.actorName ?? engagement.title;
    const key = actorKey(name, engagement.platform ?? event?.platform, engagement.profileUrl ?? event?.profileUrl);
    const row = ensure(key, name, engagement.platform ?? event?.platform);
    row.touches.push({
      at: engagement.updatedAt,
      kind: engagement.kind,
      messageId: engagement.messageId,
      socialEventId: engagement.socialEventId,
      engagementId: engagement.id,
      note: engagement.title,
    });
  }

  for (const row of byActor.values()) {
    row.touches.sort((a, b) => b.at.localeCompare(a.at));
    row.touchCount = row.touches.length;
    row.lastTouchAt = row.touches[0]?.at ?? '';
    if (row.touchCount >= 2) {
      row.recommendation =
        'Multiple touches recorded. Review related work before reciprocal follow or comment — prefer substantive response over mechanical engagement.';
    } else if (row.touches.some((t) => t.kind === 'new_follower')) {
      row.recommendation = 'Single follow notification. Assess profile relevance before follow-back.';
    }
  }

  return [...byActor.values()].sort((a, b) => b.touchCount - a.touchCount || b.lastTouchAt.localeCompare(a.lastTouchAt));
}
