import { createHash, randomBytes } from 'node:crypto';

export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function mintInvitationToken(): { token: string; hash: string; hint: string } {
  const token = `xcol_${randomBytes(24).toString('base64url')}`;
  return {
    token,
    hash: hashToken(token),
    hint: `${token.slice(0, 8)}…${token.slice(-4)}`,
  };
}

export function tokensMatch(token: string, hash: string): boolean {
  return hashToken(token) === hash;
}
