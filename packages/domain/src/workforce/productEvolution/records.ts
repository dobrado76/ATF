import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../../wiki/paths.js';
import type { ProductProposal } from './types.js';

export function productEvolutionRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'product-evolution');
}

export function writeProductProposal(libraryRoot: string, proposal: ProductProposal): ProductProposal {
  const dir = productEvolutionRoot(libraryRoot);
  fs.mkdirSync(dir, { recursive: true });
  writeAtomic(path.join(dir, `${proposal.id}.json`), Buffer.from(`${JSON.stringify(proposal, null, 2)}\n`, 'utf8'));
  return proposal;
}

export function readProductProposal(libraryRoot: string, id: string): ProductProposal | undefined {
  const file = path.join(productEvolutionRoot(libraryRoot), `${id}.json`);
  if (!fs.existsSync(file)) return undefined;
  return JSON.parse(fs.readFileSync(file, 'utf8')) as ProductProposal;
}

export function listProductProposals(libraryRoot: string): ProductProposal[] {
  const dir = productEvolutionRoot(libraryRoot);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')) as ProductProposal)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
