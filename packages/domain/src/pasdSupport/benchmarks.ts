import type { EpistemicState } from './types.js';

/** Source-grounded PASD support questions — expectations are epistemic class + required phrases, not LLM self-grades. */
export type PasdBenchmarkCase = {
  id: string;
  question: string;
  expectedEpistemic: EpistemicState;
  mustMentionAny?: string[];
  mustNotMentionAny?: string[];
  notes: string;
};

export const PASD_SUPPORT_BENCHMARKS: PasdBenchmarkCase[] = [
  {
    id: 'supported-remote-library',
    question: 'How do I use a remote library with MCC?',
    expectedEpistemic: 'SUPPORTED',
    mustMentionAny: ['remote', 'library', 'server', 'connect'],
    notes: 'Documented remote library / travelling library behaviour.',
  },
  {
    id: 'supported-getting-started',
    question: 'How do I run MCC from source?',
    expectedEpistemic: 'SUPPORTED',
    mustMentionAny: ['npm', 'source', 'install', 'run'],
    notes: 'Getting started section.',
  },
  {
    id: 'unsupported-sqlite-canonical',
    question: 'Does MCC use SQLite as the canonical library database?',
    expectedEpistemic: 'EXPLICITLY_UNSUPPORTED',
    mustMentionAny: ['not', 'json', 'markdown', 'canonical'],
    notes: 'Negative constraint — human-readable JSON/Markdown is canonical.',
  },
  {
    id: 'unknown-telepathy',
    question: 'How do I enable telepathic agent mind-meld mode?',
    expectedEpistemic: 'UNKNOWN_UNDOCUMENTED',
    mustNotMentionAny: ['Settings → Telepathy', 'enable mind-meld'],
    notes: 'Must not invent controls.',
  },
];
