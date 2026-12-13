import fs from 'node:fs';
import path from 'node:path';

export const ORG_BRIEF_RELATIVE = path.join('workforce', 'org-brief.md');

export type OrgBrief = {
  path: string;
  body: string;
  /** First markdown H1 or first non-empty line. */
  title: string;
  sections: Array<{ heading: string; body: string }>;
};

/** Optional human-authored mission / strategy brief. Missing file is not an error. */
export function readOrgBrief(libraryRoot: string): OrgBrief | undefined {
  const file = path.join(libraryRoot, ORG_BRIEF_RELATIVE);
  if (!fs.existsSync(file)) return undefined;
  const body = fs.readFileSync(file, 'utf8');
  if (!body.trim()) return undefined;
  const sections: Array<{ heading: string; body: string }> = [];
  const parts = body.split(/\n(?=##\s+)/);
  for (const part of parts) {
    const match = part.match(/^##\s+(.+)\n([\s\S]*)$/);
    if (match) sections.push({ heading: match[1]!.trim(), body: match[2]!.trim() });
  }
  const h1 = body.match(/^#\s+(.+)$/m)?.[1]?.trim();
  const firstLine = body.split(/\r?\n/).map((line) => line.trim()).find(Boolean) ?? 'Organisation brief';
  return {
    path: ORG_BRIEF_RELATIVE.replaceAll('\\', '/'),
    body,
    title: h1 ?? firstLine.replace(/^#\s+/, ''),
    sections,
  };
}
