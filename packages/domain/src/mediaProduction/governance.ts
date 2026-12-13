import type { HitlActionType } from '../hitl/types.js';
import type { MediaVisibility, PublicationPackage, PublicationRecord } from './types.js';

/**
 * Private/unlisted upload is still an external action.
 * Making content public is a separate consequential approval.
 */
export function hitlActionForVisibility(visibility: MediaVisibility): HitlActionType {
  if (visibility === 'public') return 'public_post';
  return 'external_disclosure';
}

export function isPublicVisibility(visibility: MediaVisibility): boolean {
  return visibility === 'public';
}

/** YouTube Data API defaults privacyStatus to public if omitted — MCC must never omit it. */
export function assertExplicitVisibility(
  visibility: MediaVisibility | undefined | null,
): { ok: true; visibility: MediaVisibility } | { ok: false; message: string } {
  if (!visibility) {
    return {
      ok: false,
      message:
        'Refusing upload without an explicit privacy/visibility setting. '
        + 'YouTube defaults omitted privacyStatus to public — MCC requires private, unlisted, or public to be chosen deliberately.',
    };
  }
  return { ok: true, visibility };
}

export function assertPrivateBeforePublic(
  current: MediaVisibility,
  next: MediaVisibility,
): { ok: true } | { ok: false; message: string } {
  if (current !== 'public' && next === 'public') {
    return {
      ok: false,
      message:
        'Changing visibility from private/unlisted to public requires a new Human-in-the-Loop approval of the exact content, account and metadata. Agents cannot quietly promote a private upload.',
    };
  }
  return { ok: true };
}

export type ApprovalBindingMaterial = {
  packageId: string;
  platform: string;
  mediaAssetId: string;
  mediaContentHash?: string;
  visibility: MediaVisibility;
  title: string;
  description?: string;
  targetAccount?: string;
  scheduledAt?: string;
};

export function publicationBindingCanonical(material: ApprovalBindingMaterial): string {
  return JSON.stringify({
    packageId: material.packageId,
    platform: material.platform,
    mediaAssetId: material.mediaAssetId,
    mediaContentHash: material.mediaContentHash ?? null,
    visibility: material.visibility,
    title: material.title,
    description: material.description ?? null,
    targetAccount: material.targetAccount ?? null,
    scheduledAt: material.scheduledAt ?? null,
  });
}

/** Content, visibility, account or schedule changes invalidate a prior approval binding. */
export function approvalStillValid(
  approved: ApprovalBindingMaterial,
  current: ApprovalBindingMaterial,
): { ok: true } | { ok: false; message: string } {
  if (publicationBindingCanonical(approved) !== publicationBindingCanonical(current)) {
    return {
      ok: false,
      message:
        'Approved publication payload no longer matches. Re-approve the exact media hash, visibility, account and metadata before distribution.',
    };
  }
  return { ok: true };
}

export function recordNeedsPublicApproval(record: PublicationRecord): boolean {
  return record.visibility === 'public' && record.status !== 'published';
}

export function packagePlatformVisibility(
  pkg: PublicationPackage,
  platform: PublicationPackage['platforms'][number],
  fallback: MediaVisibility = 'private',
): MediaVisibility {
  return pkg.overrides.find((row) => row.platform === platform)?.visibility ?? fallback;
}
