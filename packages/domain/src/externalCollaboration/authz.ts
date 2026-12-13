import type {
  PortalPermission,
  PortalSession,
  ResourceGrant,
  ResourceKind,
} from './types.js';

export type AuthzResult =
  | { ok: true; grant: ResourceGrant }
  | { ok: false; code: 'denied' | 'missing_permission' | 'unrelated_resource'; message: string };

/**
 * Backend resource boundary — UI must not be the authority.
 * A single shared resource never implies library-wide access.
 */
export function authorizePortalAccess(
  session: PortalSession,
  input: { kind: ResourceKind; resourceId: string; permission: PortalPermission },
): AuthzResult {
  if (!session.permissions.includes(input.permission)) {
    return {
      ok: false,
      code: 'missing_permission',
      message: `Role lacks permission: ${input.permission}`,
    };
  }
  const grant = session.grants.find(
    (g) => g.kind === input.kind && g.resourceId === input.resourceId,
  );
  if (!grant) {
    // Also allow access to the review package itself when granted via package id
    if (input.kind === 'review_package' && session.reviewPackageId === input.resourceId) {
      const synthetic: ResourceGrant = {
        id: 'pkg-session',
        kind: 'review_package',
        resourceId: input.resourceId,
        title: 'Review package',
      };
      return { ok: true, grant: synthetic };
    }
    return {
      ok: false,
      code: 'unrelated_resource',
      message: `No grant for ${input.kind}:${input.resourceId}`,
    };
  }
  return { ok: true, grant };
}

export function listAuthorizedResources(session: PortalSession): ResourceGrant[] {
  return [...session.grants];
}

export function assertNotLibraryWide(grants: ResourceGrant[]): { ok: true } | { ok: false; message: string } {
  const bad = grants.find((g) => g.kind === 'shared_workspace' && g.resourceId === '*');
  if (bad) return { ok: false, message: 'Wildcard library grants are not allowed.' };
  return { ok: true };
}
