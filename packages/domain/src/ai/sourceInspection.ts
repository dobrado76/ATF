import fs from 'node:fs';
import path from 'node:path';

export type SourceInspection = {
  path: string;
  name: string;
  kind: 'file' | 'directory' | 'missing';
  sizeBytes?: number;
  extension?: string;
  /** Truncated UTF-8 text when the file looks textual. */
  textExcerpt?: string;
  /** Top-level child names for directories. */
  childNames?: string[];
  notes: string[];
};

const TEXT_EXTENSIONS = new Set([
  '.md',
  '.markdown',
  '.txt',
  '.json',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.py',
  '.html',
  '.htm',
  '.css',
  '.scss',
  '.yaml',
  '.yml',
  '.toml',
  '.csv',
  '.xml',
  '.rst',
  '.tex',
  '.ini',
  '.cfg',
  '.env',
  '.gitignore',
  '.dockerignore',
]);

const MAX_FILES = 16;
const MAX_EXCERPT_CHARS = 2_500;
const MAX_TOTAL_EXCERPT_CHARS = 18_000;

/**
 * Inspect absolute paths for an add_new_asset proposal. Domain-owned so prompts stay
 * filesystem-adapter free of Electron; callers pass absolute paths from privileged IPC.
 */
export function inspectSourcePaths(absolutePaths: string[]): SourceInspection[] {
  const unique = [...new Set(absolutePaths.map((p) => path.normalize(p.trim())).filter(Boolean))];
  const selected = unique.slice(0, MAX_FILES);
  const inspections: SourceInspection[] = [];
  let budget = MAX_TOTAL_EXCERPT_CHARS;

  for (const abs of selected) {
    if (!fs.existsSync(abs)) {
      inspections.push({
        path: abs,
        name: path.basename(abs),
        kind: 'missing',
        notes: ['Path does not exist'],
      });
      continue;
    }

    const stat = fs.statSync(abs);
    if (stat.isDirectory()) {
      let childNames: string[] = [];
      try {
        childNames = fs
          .readdirSync(abs, { withFileTypes: true })
          .slice(0, 40)
          .map((d) => (d.isDirectory() ? `${d.name}/` : d.name));
      } catch {
        childNames = [];
      }
      const readme = findReadme(abs);
      let textExcerpt: string | undefined;
      const notes = [`Directory with ${childNames.length} listed entries`];
      if (readme && budget > 0) {
        const excerpt = readTextExcerpt(readme, Math.min(MAX_EXCERPT_CHARS, budget));
        if (excerpt) {
          textExcerpt = excerpt;
          budget -= excerpt.length;
          notes.push(`Included ${path.basename(readme)}`);
        }
      }
      inspections.push({
        path: abs,
        name: path.basename(abs),
        kind: 'directory',
        childNames,
        textExcerpt,
        notes,
      });
      continue;
    }

    const extension = path.extname(abs).toLowerCase();
    const notes: string[] = [];
    let textExcerpt: string | undefined;
    if (TEXT_EXTENSIONS.has(extension) || extension === '') {
      if (budget > 0) {
        textExcerpt = readTextExcerpt(abs, Math.min(MAX_EXCERPT_CHARS, budget)) ?? undefined;
        if (textExcerpt) budget -= textExcerpt.length;
        else notes.push('Could not read as text');
      } else {
        notes.push('Excerpt budget exhausted');
      }
    } else {
      notes.push('Binary or non-text file — metadata only');
    }

    inspections.push({
      path: abs,
      name: path.basename(abs),
      kind: 'file',
      sizeBytes: stat.size,
      extension: extension || undefined,
      textExcerpt,
      notes,
    });
  }

  if (unique.length > MAX_FILES) {
    inspections.push({
      path: '',
      name: '(truncated)',
      kind: 'missing',
      notes: [`Only the first ${MAX_FILES} of ${unique.length} paths were inspected`],
    });
  }

  return inspections;
}

function findReadme(dir: string): string | null {
  const names = ['README.md', 'README.txt', 'README', 'readme.md'];
  for (const name of names) {
    const candidate = path.join(dir, name);
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  return null;
}

function readTextExcerpt(file: string, maxChars: number): string | null {
  try {
    const buf = fs.readFileSync(file);
    // Skip obvious binary (NUL in first 512 bytes).
    const sample = buf.subarray(0, Math.min(512, buf.length));
    if (sample.includes(0)) return null;
    const text = buf.toString('utf8');
    if (!text.trim()) return null;
    return text.length > maxChars ? `${text.slice(0, maxChars)}\n…[truncated]` : text;
  } catch {
    return null;
  }
}

export function formatInspectionsForPrompt(inspections: SourceInspection[]): string {
  return inspections
    .map((row) => {
      const lines = [
        `--- source: ${row.path || row.name} ---`,
        `kind: ${row.kind}`,
        row.extension ? `extension: ${row.extension}` : '',
        row.sizeBytes != null ? `sizeBytes: ${row.sizeBytes}` : '',
        row.childNames?.length ? `children: ${row.childNames.join(', ')}` : '',
        row.notes.length ? `notes: ${row.notes.join('; ')}` : '',
        row.textExcerpt ? `excerpt:\n${row.textExcerpt}` : '',
      ].filter(Boolean);
      return lines.join('\n');
    })
    .join('\n\n');
}
