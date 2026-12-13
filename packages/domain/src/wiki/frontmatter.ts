import { parse, stringify } from 'yaml';

export function splitFrontmatter(markdown: string): { data: Record<string, unknown>; body: string } {
  const text = markdown.replace(/^\uFEFF/, '');
  if (!text.startsWith('---')) return { data: {}, body: markdown };
  const newline = text.indexOf('\n');
  if (newline < 0) return { data: {}, body: markdown };
  const end = text.indexOf('\n---', newline);
  if (end < 0) return { data: {}, body: markdown };
  let parsed: unknown;
  try {
    parsed = parse(text.slice(newline + 1, end));
  } catch {
    return { data: {}, body: markdown };
  }
  const after = text.slice(end + 4).replace(/^\r?\n/, '');
  return {
    data: parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {},
    body: after,
  };
}

export function joinFrontmatter(data: Record<string, unknown>, body: string): string {
  const yaml = stringify(data).trimEnd();
  return `---\n${yaml}\n---\n${body.replace(/^\n/, '')}`;
}

export function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

export function asScope(value: unknown): 'organization' | 'project' | 'restricted' {
  if (value === 'project' || value === 'restricted') return value;
  return 'organization';
}
