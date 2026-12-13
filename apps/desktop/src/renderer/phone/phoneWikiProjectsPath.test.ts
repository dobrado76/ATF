import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { phoneSurfaceByModuleId } from '@mmg/domain/libraryProfile';
import { IPC } from '../../shared/contracts';
import { phoneInvokeAllowed } from './phoneBridgePolicy';

const root = path.dirname(fileURLToPath(import.meta.url));

function read(rel: string): string {
  return readFileSync(path.resolve(root, rel), 'utf8');
}

describe('phone Wiki + Projects/IPs lazy payload path', () => {
  it('allows wiki status/command and typed entity queries on the phone bridge', () => {
    expect(phoneInvokeAllowed(IPC.wikiStatus, [{ mode: 'list' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.wikiCommand, [{ action: 'getPage', path: 'topics/A.md' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.wikiCommand, [{ action: 'search', query: 'alpha' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.entitiesQuery, [{ entityType: 'ip' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.entitiesQuery, [{ entityType: 'project' }])).toBe(true);
    expect(phoneInvokeAllowed(IPC.entitiesQuery, [{ entityType: 'asset' }])).toBe(true);
    expect(read('phoneBridgePolicy.ts')).toMatch(/'getPage'/);
  });

  it('wires /phone/wiki and /phone/projects routes plus More tiles', () => {
    const frame = read('PhoneFrame.tsx');
    expect(frame).toMatch(/path="\/phone\/wiki"/);
    expect(frame).toMatch(/path="\/phone\/projects"/);
    expect(frame).toMatch(/PhoneWiki/);
    expect(frame).toMatch(/PhoneProjectsIps/);
    // More tiles come from PHONE_MODULE_SURFACES (openFromDrawer(tile.phoneRoute)).
    expect(frame).toMatch(/phonePrimarySurfaces/);
    expect(frame).toMatch(/openFromDrawer\(tile\.phoneRoute\)/);
    expect(frame).toMatch(/data-testid=\{`phone-more-tile-\$\{tile\.moduleId\}`\}/);
    expect(phoneSurfaceByModuleId('wiki')?.phoneRoute).toBe('/phone/wiki');
    expect(phoneSurfaceByModuleId('projects')?.phoneRoute).toBe('/phone/projects');
  });

  it('Phone Wiki requests list status, loads body via getPage, and does not cache bodies', () => {
    const wiki = read('PhoneWiki.tsx');
    expect(wiki).toMatch(/status\?\.\(\{\s*mode:\s*'list'\s*\}\)/);
    expect(wiki).toMatch(/action:\s*'getPage'/);
    expect(wiki).toMatch(/PHONE_CACHE_WIKI/);
    expect(wiki).toMatch(/readPhoneCachePayloadIfFresh/);
    expect(wiki).toMatch(/PHONE_HOME_RECOVERED_EVENT/);
    expect(wiki).toMatch(/flashStatus/);
    expect(wiki).toMatch(/body:\s*undefined/);
    expect(wiki).toMatch(/markdown:\s*undefined/);
    // Must not treat ancient empty cache as live without a refresh attempt.
    expect(wiki).toMatch(/Ancient or empty cache is not painted as live truth/);
    expect(wiki).toMatch(/Loading vault…/);
    expect(wiki).toMatch(/data-testid="phone-wiki"/);
    expect(wiki).toMatch(/data-testid="phone-wiki-page"/);
  });

  it('Phone Projects/IPs queries ip/project/asset only and caches under PHONE_CACHE_PROJECTS', () => {
    const projects = read('PhoneProjectsIps.tsx');
    expect(projects).toMatch(/PHONE_CACHE_PROJECTS/);
    expect(projects).toMatch(/entityType:\s*'ip'|entityType\)/);
    expect(projects).toMatch(/PROJECT_ENTITY_TYPES/);
    expect(projects).toMatch(/readPhoneCachePayloadIfFresh/);
    expect(projects).toMatch(/PHONE_HOME_RECOVERED_EVENT/);
    expect(projects).toMatch(/flashStatus/);
    expect(projects).not.toMatch(/entities\?\.query\?\.\(\{\}\)/);
    expect(projects).not.toMatch(/query\?\.\(\s*\{\s*\}\s*\)/);
    expect(projects).toMatch(/data-testid="phone-projects"/);
  });

  it('phone bridge defaults wiki.status to list mode', () => {
    const bridge = read('phoneBridge.ts');
    expect(bridge).toMatch(/IPC\.wikiStatus/);
    expect(bridge).toMatch(/mode:\s*'list'/);
  });

  it('cache exports PHONE_CACHE_PROJECTS beside PHONE_CACHE_WIKI', () => {
    const cache = read('phoneCache.ts');
    expect(cache).toMatch(/PHONE_CACHE_WIKI\s*=\s*'wiki'/);
    expect(cache).toMatch(/PHONE_CACHE_PROJECTS\s*=\s*'projects-ips'/);
  });

  it('main wiki transport + getPage are wired for Desktop/Phone parity', () => {
    const transport = readFileSync(path.resolve(root, '../../main/wikiStatusTransport.ts'), 'utf8');
    expect(transport).toMatch(/projectWikiStatusForTransport/);
    expect(transport).toMatch(/resolveWikiStatusMode/);

    const service = readFileSync(path.resolve(root, '../../main/wikiService.ts'), 'utf8');
    expect(service).toMatch(/fullStatus\(/);
    expect(service).toMatch(/action === 'getPage'/);
    expect(service).toMatch(/projectWikiStatusForTransport/);

    const ipc = readFileSync(path.resolve(root, '../../main/ipc.ts'), 'utf8');
    expect(ipc).toMatch(/wikiService\.status/);
    expect(ipc).toMatch(/mode === 'list'/);

    const preload = readFileSync(path.resolve(root, '../../preload/index.ts'), 'utf8');
    expect(preload).toMatch(/status:\s*\(input\)\s*=>\s*ipcRenderer\.invoke\(IPC\.wikiStatus,\s*input\)/);

    const desktopWiki = read('../modules/wiki/WikiPage.tsx');
    expect(desktopWiki).toMatch(/wiki\.status\(\)/);
  });
});
