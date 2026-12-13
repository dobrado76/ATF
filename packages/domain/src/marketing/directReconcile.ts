/**
 * Classify a remote lookup after a direct publish.
 * Never treats an ambiguous lookup as permission to publish again.
 */
export type DirectRemoteMatch = {
  remotePostId: string;
  remoteStatus?: string;
  url?: string;
  text?: string;
};

export type DirectRemoteLookup =
  | { kind: 'found'; match: DirectRemoteMatch }
  | { kind: 'absent'; message: string }
  | { kind: 'unauthorized'; message: string }
  | { kind: 'network'; message: string }
  | { kind: 'ambiguous'; matches: DirectRemoteMatch[]; message: string }
  | { kind: 'empty'; message: string };

export type DirectReconcileDecision =
  | { outcome: 'confirmed_published'; remotePostId: string; remoteStatus: string; url?: string; text?: string }
  | { outcome: 'confirmed_failed'; message: string; remotePostId?: string }
  | {
      outcome: 'indeterminate';
      message: string;
      candidates: DirectRemoteMatch[];
    };

export function decideDirectReconcile(input: {
  remotePostId?: string;
  lookup: DirectRemoteLookup;
}): DirectReconcileDecision {
  const lookup = input.lookup;
  if (lookup.kind === 'network' || lookup.kind === 'unauthorized') {
    return {
      outcome: 'indeterminate',
      message: lookup.message,
      candidates: [],
    };
  }
  if (lookup.kind === 'found') {
    return {
      outcome: 'confirmed_published',
      remotePostId: lookup.match.remotePostId,
      remoteStatus: lookup.match.remoteStatus ?? 'sent',
      ...(lookup.match.url ? { url: lookup.match.url } : {}),
      ...(lookup.match.text ? { text: lookup.match.text } : {}),
    };
  }
  if (input.remotePostId && lookup.kind === 'absent') {
    return {
      outcome: 'confirmed_failed',
      remotePostId: input.remotePostId,
      message: lookup.message,
    };
  }
  if (lookup.kind === 'ambiguous') {
    return {
      outcome: 'indeterminate',
      message: lookup.message,
      candidates: lookup.matches,
    };
  }
  return {
    outcome: 'indeterminate',
    message:
      lookup.kind === 'empty' || lookup.kind === 'absent'
        ? lookup.message
        : 'The remote post could not be confirmed. Do not publish again until it is reconciled.',
    candidates: [],
  };
}

export function parseAtUri(uri: string): { repo: string; collection: string; rkey: string } | null {
  const match = /^at:\/\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(uri.trim());
  if (!match) return null;
  return { repo: match[1]!, collection: match[2]!, rkey: match[3]! };
}
