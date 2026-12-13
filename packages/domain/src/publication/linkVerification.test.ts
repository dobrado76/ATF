import { describe, expect, it } from 'vitest';
import { assessArticleMatch, urlMatchesPlatform } from './linkVerification.js';

describe('urlMatchesPlatform', () => {
  it('accepts zenodo and doi hosts', () => {
    expect(urlMatchesPlatform('https://zenodo.org/record/123', 'zenodo')).toBe(true);
    expect(urlMatchesPlatform('https://doi.org/10.5281/zenodo.123', 'zenodo')).toBe(true);
    expect(urlMatchesPlatform('https://example.com/paper', 'zenodo')).toBe(false);
  });

  it('accepts academic platform hosts', () => {
    expect(urlMatchesPlatform('https://orcid.org/0000-0001', 'orcid')).toBe(true);
    expect(urlMatchesPlatform('https://www.researchgate.net/publication/1', 'researchgate')).toBe(
      true,
    );
    expect(urlMatchesPlatform('https://scholar.google.com/citations?user=abc', 'google_scholar')).toBe(
      true,
    );
  });
});

describe('assessArticleMatch', () => {
  it('matches when title tokens and doi appear', () => {
    const body =
      '<html><title>Minimal Model Paper</title><p>doi:10.5281/zenodo.999 minimal model paper results</p></html>';
    const result = assessArticleMatch({
      body,
      expectedTitle: 'Minimal Model Paper',
      expectedDoi: '10.5281/zenodo.999',
    });
    expect(result.articleMatch).toBe('match');
  });

  it('flags mismatch when overlap is low', () => {
    const result = assessArticleMatch({
      body: '<html><p>unrelated content about cooking recipes</p></html>',
      expectedTitle: 'Quantum Entanglement in Graph Neural Networks',
    });
    expect(result.articleMatch).toBe('mismatch');
  });
});
