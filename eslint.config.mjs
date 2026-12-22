import js from '@eslint/js';
import tseslint from '@typescript-eslint/eslint-plugin';
import tsparser from '@typescript-eslint/parser';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

const browserCode = [
  'apps/desktop/src/renderer/**/*.{ts,tsx}',
  'apps/desktop/src/preload/**/*.{ts,tsx}',
  'apps/desktop/e2e/**/*.{ts,tsx}',
  'apps/phone-shell/**/*.{ts,tsx,js}',
];

export default [
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/coverage/**',
      '**/out/**',
      '**/release/**',
      '**/releases/**',
      '**/test-results/**',
      '**/playwright-report/**',
      'apps/desktop/dist-electron/**',
      '.tmp/**',
      '.cache/**',
      'fixtures/libraries/**',
    ],
  },
  js.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.node, ...globals.es2022 },
    },
  },
  {
    files: ['**/*.cjs'],
    languageOptions: { sourceType: 'commonjs' },
  },
  {
    files: browserCode,
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      parser: tsparser,
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: 'module',
        ecmaFeatures: { jsx: true },
      },
    },
    plugins: {
      '@typescript-eslint': tseslint,
      'react-hooks': reactHooks,
    },
    rules: {
      // tsc resolves identifiers, including type-only globals such as NodeJS and
      // RequestInit, more accurately than no-undef (typescript-eslint guidance).
      'no-undef': 'off',
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
  {
    // Playwright fixtures call `use(...)`, which is not a React hook.
    files: ['apps/desktop/e2e/**/*.{ts,tsx}'],
    rules: { 'react-hooks/rules-of-hooks': 'off' },
  },
];
