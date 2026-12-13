import type { SkillRecord } from './skills.js';

type SkillWikiUpsert = (libraryRoot: string, record: SkillRecord) => void;

let registeredUpsert: SkillWikiUpsert | undefined;

/** Desktop/main (and tests) register the real wiki upsert so Skills Bank stays vault-free. */
export function registerSkillWikiUpsert(fn: SkillWikiUpsert | undefined): void {
  registeredUpsert = fn;
}

/**
 * Best-effort wiki page create/refresh after a skill install.
 * No-op until `registerSkillWikiUpsert` is called — keeps the workforce barrel free of the wiki vault graph.
 */
export function safeUpsertSkillWikiAfterInstall(libraryRoot: string, record: SkillRecord): void {
  if (!registeredUpsert) return;
  try {
    registeredUpsert(libraryRoot, record);
  } catch {
    // Install must succeed even if the vault page write fails.
  }
}
