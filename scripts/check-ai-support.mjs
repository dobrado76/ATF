import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SUPPORT_SOURCES, normalizeNewlines, renderAiSupport } from './build-ai-support.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];

function fail(message) {
  failures.push(message);
}

for (const rel of SUPPORT_SOURCES) {
  if (!fs.existsSync(path.join(root, rel))) fail(`Missing source ${rel}`);
}

const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
if (!readme.includes('## Need help? Ask an AI assistant')) {
  fail('README.md is missing the "Need help? Ask an AI assistant" section.');
}
if (!readme.includes('](AI-SUPPORT.md)') && !readme.includes('](./AI-SUPPORT.md)')) {
  fail('README.md does not link directly to AI-SUPPORT.md.');
}

const llmsPath = path.join(root, 'llms.txt');
if (!fs.existsSync(llmsPath)) fail('Missing llms.txt');
else {
  const llms = fs.readFileSync(llmsPath, 'utf8');
  if (!llms.includes('AI-SUPPORT.md')) fail('llms.txt does not reference AI-SUPPORT.md');
  if (llms.split(/\r?\n/).length > 40) fail('llms.txt is too long to be a discovery pointer');
}
if (fs.existsSync(path.join(root, 'llms-full.txt'))) fail('llms-full.txt must not exist');

const committed = normalizeNewlines(fs.readFileSync(path.join(root, 'AI-SUPPORT.md'), 'utf8'));
const fresh = renderAiSupport();
if (committed !== fresh) {
  const scratch = path.join(os.tmpdir(), `AI-SUPPORT-${process.pid}.md`);
  fs.writeFileSync(scratch, fresh);
  fail(`AI-SUPPORT.md is stale. Run npm run docs:support. A fresh copy was written only to ${scratch} for comparison.`);
}

for (const rel of SUPPORT_SOURCES) {
  const begin = `<!-- BEGIN ${rel} -->`;
  const end = `<!-- END ${rel} -->`;
  const start = committed.indexOf(begin);
  const stop = committed.indexOf(end);
  if (start < 0 || stop < start) {
    fail(`AI-SUPPORT.md is missing the bundle markers for ${rel}`);
    continue;
  }
  const bundled = committed.slice(start + begin.length, stop).trim();
  const source = normalizeNewlines(fs.readFileSync(path.join(root, rel), 'utf8')).trim();
  if (bundled !== source) fail(`Bundled copy of ${rel} does not match the source file.`);
}

const faq = fs.readFileSync(path.join(root, 'docs/FAQ.md'), 'utf8');
const questions = faq.split('\n').filter((line) => /^### \d+\. /.test(line)).length;
if (questions < 40) fail(`FAQ has only ${questions} numbered questions.`);

if (failures.length > 0) {
  for (const message of failures) process.stderr.write(`${message}\n`);
  process.exit(1);
}
process.stdout.write(`AI-SUPPORT.md matches ${SUPPORT_SOURCES.length} sources.\n`);
