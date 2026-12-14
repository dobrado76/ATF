/** Owner wording that means “put a case in Tests”, not “change ATF”. */
export function testAuthoringSubject(text: string): string | undefined {
  const match = /^(?:(?:can|could|would) you\s+)?(?:please\s+)?(?:add|create|write|draft|make)\b.{0,80}?\btests?(?:\s+cases?)?(?:\s+(?:for|of|on|to)\s+(.+)|[.?]?)$/is
    .exec(text.trim());
  return match ? match[1]?.trim().replace(/\?$/, '') || 'unspecified target' : undefined;
}

export function requestsDesktopExecutable(text: string): boolean {
  return /\.exe\b/i.test(text);
}
