import fs from 'node:fs';
import path from 'node:path';
import { resultsRoot } from '../harness/env.js';
import { readHistory } from '../harness/history.js';
import { analyseHistory, renderCandidatesMarkdown } from '../harness/improvement.js';

const history = readHistory();
const candidates = analyseHistory(history);
const dir = path.join(resultsRoot, 'improvement');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'candidates.json'), `${JSON.stringify({ generatedFrom: path.join(resultsRoot, 'history.jsonl'), count: candidates.length, candidates }, null, 2)}\n`, 'utf8');
fs.writeFileSync(path.join(dir, 'candidates.md'), renderCandidatesMarkdown(candidates), 'utf8');
process.stdout.write(`Wrote ${candidates.length} candidate${candidates.length === 1 ? '' : 's'} to ${dir}\n`);
