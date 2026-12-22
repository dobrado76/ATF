import { describe, expect, it } from 'vitest';
import { languageFromFileName, sourceDiagnostics } from './sourceLanguage';

describe('script source languages', () => {
  it('recognizes JavaScript and TypeScript and parses TypeScript syntax', () => {
    expect(languageFromFileName('case.mjs')).toBe('javascript');
    expect(languageFromFileName('case.ts')).toBe('typescript');
    expect(sourceDiagnostics('typescript', 'const count: number = 1;')).toEqual([]);
    expect(sourceDiagnostics('typescript', 'const count: = ;')).not.toEqual([]);
  });
});
