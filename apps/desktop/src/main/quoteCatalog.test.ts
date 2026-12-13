import { describe, expect, it } from 'vitest';
import { chooseQuoteCatalog, libraryQuotesPath, parseQuoteCatalog } from './quoteCatalog.js';

const bundled = [{ quote: 'Ship this one.', author: 'Sample', source: 'Sample quotes' }];
const personal = [{ quote: 'From the open library.', author: 'Ada', source: 'Field notes' }];

describe('quote catalog', () => {
  it('uses the library catalog when it has quotes', () => {
    expect(chooseQuoteCatalog({ libraryQuotes: personal, bundledQuotes: bundled })).toEqual({
      quotes: personal,
      origin: 'library',
    });
  });

  it('keeps the shipped catalog when the library has no quote file', () => {
    expect(chooseQuoteCatalog({ libraryQuotes: null, bundledQuotes: bundled })).toEqual({
      quotes: bundled,
      origin: 'bundled',
    });
  });

  it('keeps the shipped catalog when the library file has no usable quotes', () => {
    expect(chooseQuoteCatalog({ libraryQuotes: [], bundledQuotes: bundled }).origin).toBe('bundled');
  });

  it('reads quote, author, and source, and skips blank rows', () => {
    expect(
      parseQuoteCatalog([
        { quote: '  Keep me  ', author: '  Ada  ', source: '  Notes  ' },
        { quote: '   ', author: 'Skip' },
        { quote: 'No author' },
        null,
      ]),
    ).toEqual([
      { quote: 'Keep me', author: 'Ada', source: 'Notes' },
      { quote: 'No author', author: 'Unknown' },
    ]);
  });

  it('places the catalog at motivation/quotes.json inside the library', () => {
    expect(libraryQuotesPath('F:/libraries/harborlight').replaceAll('\\', '/')).toBe(
      'F:/libraries/harborlight/motivation/quotes.json',
    );
  });
});
