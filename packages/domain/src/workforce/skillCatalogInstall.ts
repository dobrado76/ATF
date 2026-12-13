import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { importSkillGithubUrl, importSkillZip } from './skillsBank.js';
import type { CatalogSkillHit } from './skillCatalog.js';
import type { SkillRecord } from './skills.js';

export async function installCatalogSkill(input: {
  libraryRoot: string;
  hit: CatalogSkillHit;
  replace?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: true; installed: SkillRecord[] } | { ok: false; message: string }> {
  if (input.hit.installKind === 'unavailable' || !input.hit.installRef) {
    return { ok: false, message: 'This catalog entry has no installable package reference.' };
  }
  if (input.hit.installKind === 'github') {
    const result = await importSkillGithubUrl({
      libraryRoot: input.libraryRoot,
      url: input.hit.installRef,
      replace: input.replace,
    });
    if (!result.ok) return result;
    return { ok: true, installed: result.installed };
  }

  // ClawHub: download published ZIP (or GitHub handoff JSON).
  const fetchImpl = input.fetchImpl ?? fetch;
  const slug = input.hit.installRef;
  const response = await fetchImpl(`https://clawhub.ai/api/v1/download?slug=${encodeURIComponent(slug)}`, {
    headers: {
      Accept: 'application/zip, application/json',
      'User-Agent': 'MMG-Control-Centre-skills-marketplace',
    },
  });
  if (!response.ok) {
    return { ok: false, message: `ClawHub download failed (HTTP ${response.status}).` };
  }
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('json')) {
    const handoff = await response.json() as { kind?: string; url?: string; repository?: string; path?: string };
    if (handoff.kind === 'public-github' || typeof handoff.url === 'string') {
      const url = handoff.url
        ?? (handoff.repository
          ? `https://github.com/${handoff.repository}${handoff.path ? `/tree/HEAD/${handoff.path}` : ''}`
          : undefined);
      if (!url) return { ok: false, message: 'ClawHub returned a GitHub handoff without a usable URL.' };
      const result = await importSkillGithubUrl({
        libraryRoot: input.libraryRoot,
        url,
        replace: input.replace,
      });
      if (!result.ok) return result;
      return { ok: true, installed: result.installed };
    }
    return { ok: false, message: 'ClawHub download returned JSON that is not an installable handoff.' };
  }

  const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-clawhub-'));
  const zipPath = path.join(staging, 'skill.zip');
  try {
    const buffer = Buffer.from(await response.arrayBuffer());
    fs.writeFileSync(zipPath, buffer);
    const result = importSkillZip({
      libraryRoot: input.libraryRoot,
      zipPath,
      replace: input.replace,
    });
    if (!result.ok) return result;
    return { ok: true, installed: result.installed };
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
}
