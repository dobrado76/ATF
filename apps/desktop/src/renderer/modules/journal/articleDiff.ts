export type DiffPart = { text: string; mark: 'added' | 'removed' | null };

export type DiffRow = {
  kind: 'equal' | 'added' | 'removed' | 'changed';
  left: string;
  right: string;
  leftNumber: number | null;
  rightNumber: number | null;
  leftParts: DiffPart[];
  rightParts: DiffPart[];
};

type ArticleShape = {
  title?: string;
  slug?: string;
  author?: string;
  publishedAt?: string;
  updatedAt?: string;
  description?: string;
  categories?: string[];
  tags?: string[];
  featuredImage?: string;
  coverAlt?: string;
  contentStatus?: string;
  newsletterEdition?: string;
  imageSources?: string[];
  migrated?: boolean;
  wordCount?: number;
  markdown?: string;
  [key: string]: unknown;
};

const FIELDS: Array<[keyof ArticleShape, string]> = [
  ['title', 'Title'],
  ['slug', 'Slug'],
  ['author', 'Author'],
  ['publishedAt', 'Published'],
  ['updatedAt', 'Updated'],
  ['description', 'Description'],
  ['categories', 'Topics'],
  ['tags', 'Tags'],
  ['featuredImage', 'Featured image'],
  ['coverAlt', 'Cover alt'],
  ['contentStatus', 'Content status'],
  ['newsletterEdition', 'Newsletter edition'],
  ['imageSources', 'Image sources'],
  ['migrated', 'Migrated'],
  ['wordCount', 'Word count'],
];

const FIELD_KEYS = new Set<string>([...FIELDS.map(([key]) => String(key)), 'markdown', 'postId']);

export function articleDiffText(article: ArticleShape, other: ArticleShape = article): string {
  const extras = [...new Set([...Object.keys(article), ...Object.keys(other)])]
    .filter((key) => !FIELD_KEYS.has(key))
    .sort();
  const lines = [
    ...FIELDS.flatMap(([key, label]) => {
      const here = oneLine(article[key]);
      const there = oneLine(other[key]);
      if (!here && !there) return [];
      if (key === 'migrated' && here === there && here === 'false') return [];
      return [`${label}: ${here}`];
    }),
    ...extras.flatMap((key) => {
      const here = oneLine(article[key]);
      const there = oneLine(other[key]);
      if (!here && !there) return [];
      return [`${key}: ${here}`];
    }),
    '',
    article.markdown ?? '',
  ];
  return lines.join('\n');
}

export function diffArticles(base: ArticleShape, local: ArticleShape): DiffRow[] {
  return diffLines(articleDiffText(base, local), articleDiffText(local, base));
}

export function diffSummary(rows: DiffRow[]): string {
  const removed = rows.filter((row) => row.kind === 'removed').length;
  const added = rows.filter((row) => row.kind === 'added').length;
  const changed = rows.filter((row) => row.kind === 'changed').length;
  if (removed + added + changed === 0) return 'The local article matches the published revision.';
  const parts = [
    changed ? `${changed} changed` : '',
    added ? `${added} added` : '',
    removed ? `${removed} removed` : '',
  ].filter(Boolean);
  return parts.join(', ');
}

export function diffLines(base: string, local: string): DiffRow[] {
  const left = base.split('\n');
  const right = local.split('\n');
  const ops = editScript(left, right);
  const rows: DiffRow[] = [];
  let index = 0;
  while (index < ops.length) {
    if (ops[index].type !== 'remove') {
      rows.push(rowFrom(ops[index]));
      index += 1;
      continue;
    }
    let endRemoves = index;
    while (endRemoves < ops.length && ops[endRemoves].type === 'remove') endRemoves += 1;
    let endAdds = endRemoves;
    while (endAdds < ops.length && ops[endAdds].type === 'add') endAdds += 1;
    const removes = ops.slice(index, endRemoves);
    const adds = ops.slice(endRemoves, endAdds);
    const paired = Math.min(removes.length, adds.length);
    for (let pair = 0; pair < paired; pair += 1) {
      const parts = wordDiff(removes[pair].text, adds[pair].text);
      rows.push({
        kind: 'changed',
        left: removes[pair].text,
        right: adds[pair].text,
        leftNumber: removes[pair].leftNumber,
        rightNumber: adds[pair].rightNumber,
        leftParts: parts.left,
        rightParts: parts.right,
      });
    }
    for (const item of removes.slice(paired)) rows.push(rowFrom(item));
    for (const item of adds.slice(paired)) rows.push(rowFrom(item));
    index = endAdds;
  }
  return rows;
}

type Op = { type: 'equal' | 'remove' | 'add'; text: string; leftNumber: number | null; rightNumber: number | null };

function editScript(left: string[], right: string[]): Op[] {
  const scores = lcsScores(left, right);
  const ops: Op[] = [];
  let i = 0;
  let j = 0;
  let leftNumber = 1;
  let rightNumber = 1;
  while (i < left.length && j < right.length) {
    if (left[i] === right[j]) {
      ops.push({ type: 'equal', text: left[i], leftNumber, rightNumber });
      i += 1;
      j += 1;
      leftNumber += 1;
      rightNumber += 1;
    } else if (scores[i + 1][j] >= scores[i][j + 1]) {
      ops.push({ type: 'remove', text: left[i], leftNumber, rightNumber: null });
      i += 1;
      leftNumber += 1;
    } else {
      ops.push({ type: 'add', text: right[j], leftNumber: null, rightNumber });
      j += 1;
      rightNumber += 1;
    }
  }
  while (i < left.length) {
    ops.push({ type: 'remove', text: left[i], leftNumber, rightNumber: null });
    i += 1;
    leftNumber += 1;
  }
  while (j < right.length) {
    ops.push({ type: 'add', text: right[j], leftNumber: null, rightNumber });
    j += 1;
    rightNumber += 1;
  }
  return ops;
}

function lcsScores(left: string[], right: string[]): number[][] {
  const scores = Array.from({ length: left.length + 1 }, () => new Array<number>(right.length + 1).fill(0));
  for (let i = left.length - 1; i >= 0; i -= 1) {
    for (let j = right.length - 1; j >= 0; j -= 1) {
      scores[i][j] = left[i] === right[j] ? scores[i + 1][j + 1] + 1 : Math.max(scores[i + 1][j], scores[i][j + 1]);
    }
  }
  return scores;
}

function rowFrom(op: Op): DiffRow {
  if (op.type === 'add') {
    return { kind: 'added', left: '', right: op.text, leftNumber: null, rightNumber: op.rightNumber, leftParts: [], rightParts: [{ text: op.text, mark: 'added' }] };
  }
  if (op.type === 'remove') {
    return { kind: 'removed', left: op.text, right: '', leftNumber: op.leftNumber, rightNumber: null, leftParts: [{ text: op.text, mark: 'removed' }], rightParts: [] };
  }
  return { kind: 'equal', left: op.text, right: op.text, leftNumber: op.leftNumber, rightNumber: op.rightNumber, leftParts: [{ text: op.text, mark: null }], rightParts: [{ text: op.text, mark: null }] };
}

function wordDiff(left: string, right: string): { left: DiffPart[]; right: DiffPart[] } {
  const leftWords = tokenize(left);
  const rightWords = tokenize(right);
  const ops = editScript(leftWords, rightWords);
  return { left: partsFrom(ops, 'remove'), right: partsFrom(ops, 'add') };
}

function partsFrom(ops: Op[], side: 'remove' | 'add'): DiffPart[] {
  const parts: DiffPart[] = [];
  for (const op of ops) {
    if (op.type === 'equal') pushPart(parts, op.text, null);
    else if (op.type === side) pushPart(parts, op.text, side === 'remove' ? 'removed' : 'added');
  }
  return parts;
}

function pushPart(parts: DiffPart[], text: string, mark: DiffPart['mark']) {
  const previous = parts[parts.length - 1];
  if (previous && previous.mark === mark) previous.text += text;
  else parts.push({ text, mark });
}

function tokenize(value: string): string[] {
  return value.split(/(\s+|[,.;:])/).filter((part) => part.length > 0);
}

function oneLine(value: unknown): string {
  if (value == null) return '';
  const text = Array.isArray(value)
    ? value.map((item) => String(item)).join(', ')
    : typeof value === 'string'
      ? value
      : typeof value === 'number' || typeof value === 'boolean'
        ? String(value)
        : JSON.stringify(value);
  return text.replace(/\s*\n\s*/g, ' ');
}
