import { describe, it, expect } from 'vitest';
import { SemanticModel, semanticSearch, tokenize } from './semantic.js';

describe('semantic search', () => {
  const docs = [
    { id: 'a', text: 'Launch marketing campaign for the new science paper on machine learning' },
    { id: 'b', text: 'Cover art illustration commission for the fantasy novel' },
    { id: 'c', text: 'Machine learning model training pipeline and evaluation metrics' },
  ];

  it('tokenizes and drops stopwords', () => {
    expect(tokenize('The quick brown fox')).toEqual(['quick', 'brown', 'fox']);
  });

  it('ranks conceptually related documents above unrelated ones', () => {
    const hits = semanticSearch('machine learning training', docs);
    expect(hits[0]!.id).toBe('c');
    expect(hits.map((h) => h.id)).toContain('a');
    expect(hits.find((h) => h.id === 'b')).toBeUndefined();
  });

  it('returns scores in descending order and is reusable', () => {
    const model = new SemanticModel(docs);
    const hits = model.rank('illustration cover art', 5);
    expect(hits[0]!.id).toBe('b');
    for (let i = 1; i < hits.length; i++) {
      expect(hits[i - 1]!.score).toBeGreaterThanOrEqual(hits[i]!.score);
    }
  });

  it('handles empty query gracefully', () => {
    expect(semanticSearch('', docs)).toEqual([]);
  });
});
