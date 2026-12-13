import { tokenize } from '../search/semantic.js';
import type { SeedPassage } from './types.js';

export type LexicalHit = {
  passageId: string;
  score: number;
  exactMatch: boolean;
  matchedTerms: string[];
};

const ID_OR_SYMBOL = /\b(?:[A-Z]{1,6}-\d{1,5}(?:-[A-Z0-9]+)?|[A-Z]{2,8}\d{1,4}|REL-\d+|EV-[A-Z0-9-]+|TR-\d{3}|TCL-[A-Z0-9]+|TOA-\d+|VI\d+)\b/g;

export function extractExactIdentifiers(text: string): string[] {
  const out = new Set<string>();
  for (const match of text.matchAll(ID_OR_SYMBOL)) {
    out.add(match[0]);
  }
  for (const match of text.matchAll(/"([^"]{2,80})"/g)) {
    out.add(match[1]!.trim());
  }
  return [...out];
}

export type LexicalIndex = {
  avgLen: number;
  docCount: number;
  df: Map<string, number>;
  tokensByPassage: Map<string, string[]>;
};

export function buildLexicalIndex(passages: readonly SeedPassage[]): LexicalIndex {
  const df = new Map<string, number>();
  const tokensByPassage = new Map<string, string[]>();
  let totalLen = 0;
  for (const passage of passages) {
    const tokens = tokenize(`${passage.heading} ${passage.domain} ${passage.relativePath} ${passage.text}`);
    tokensByPassage.set(passage.id, tokens);
    totalLen += tokens.length;
    for (const term of new Set(tokens)) {
      df.set(term, (df.get(term) ?? 0) + 1);
    }
  }
  return {
    avgLen: passages.length ? totalLen / passages.length : 1,
    docCount: Math.max(1, passages.length),
    df,
    tokensByPassage,
  };
}

/**
 * Exact symbol / quotation + BM25 lexical search over scoped passages.
 */
export function searchLexicalPassages(input: {
  query: string;
  passages: readonly SeedPassage[];
  lexicalIndex?: LexicalIndex;
  limit?: number;
}): LexicalHit[] {
  const q = input.query.trim();
  if (!q) return [];
  const index = input.lexicalIndex ?? buildLexicalIndex(input.passages);
  const qTokens = tokenize(q);
  const exactNeedles = extractExactIdentifiers(q);
  const qLower = q.toLowerCase();
  const k1 = 1.4;
  const b = 0.72;
  const hits: LexicalHit[] = [];

  for (const passage of input.passages) {
    const hay = `${passage.heading}\n${passage.relativePath}\n${passage.text}`;
    const hayLower = hay.toLowerCase();
    const tokens = index.tokensByPassage.get(passage.id) ?? tokenize(hay);
    const tf = new Map<string, number>();
    for (const token of tokens) tf.set(token, (tf.get(token) ?? 0) + 1);

    let bm25 = 0;
    const matchedTerms: string[] = [];
    for (const term of new Set(qTokens)) {
      const freq = tf.get(term) ?? 0;
      if (freq === 0) continue;
      matchedTerms.push(term);
      const docFreq = index.df.get(term) ?? 0;
      const idf = Math.log(1 + (index.docCount - docFreq + 0.5) / (docFreq + 0.5));
      const denom = freq + k1 * (1 - b + b * (tokens.length / index.avgLen));
      bm25 += idf * ((freq * (k1 + 1)) / denom);
    }

    let exactBoost = 0;
    let exactMatch = false;
    for (const needle of exactNeedles) {
      if (hayLower.includes(needle.toLowerCase())) {
        exactMatch = true;
        exactBoost += 8;
        if (!matchedTerms.includes(needle)) matchedTerms.push(needle);
      }
    }
    if (qLower.length >= 4 && hayLower.includes(qLower)) {
      exactMatch = true;
      exactBoost += 6;
    }
    if (passage.heading.toLowerCase().includes(qLower) && qLower.length >= 3) {
      exactBoost += 3;
    }

    const total = bm25 + exactBoost;
    if (total <= 0) continue;
    hits.push({
      passageId: passage.id,
      score: Number(total.toFixed(6)),
      exactMatch,
      matchedTerms,
    });
  }

  hits.sort((a, bHit) => bHit.score - a.score || a.passageId.localeCompare(bHit.passageId));
  return hits.slice(0, input.limit ?? 50);
}
