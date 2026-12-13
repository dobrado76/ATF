import fs from 'node:fs';
import http, { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { computeRevisionToken, initLibrary } from '@mmg/domain';
import { saveHumanPage } from '../packages/domain/src/wiki/vault.ts';
import { documentsService, writeTextFile } from '../apps/desktop/src/main/documentsService.js';
import { libraryService } from '../apps/desktop/src/main/libraryService.js';
import { rewriteDropboxOutbound, rewriteIncoming, rewriteOutgoing } from '../apps/desktop/src/main/libraryAccess/codec.js';
import { createLibraryClient, LibraryRemoteError } from '../apps/desktop/src/main/libraryAccess/client.js';
import { forgetMutation, mutationKey, rememberFailedMutation, resetMutationKeys } from '../apps/desktop/src/main/libraryAccess/idempotency.js';
import { acceptableListenHost, forwardDecision, phoneHostAllowsInvoke } from '../apps/desktop/src/main/libraryAccess/policy.js';
import {
  confineToRoot,
  isPrivateLibraryPeer,
  resolveScopedPath,
} from '../apps/desktop/src/main/libraryAccess/paths.js';
import {
  emptyLibraryAccessState,
  markServerOffline,
  mergeDiscoveredLibraries,
  selectLibrary,
  selectedLocation,
  upsertLocalLibrary,
  type PublicLibrary,
} from '../apps/desktop/src/main/libraryAccess/registry.js';
import { startLibraryServer, type LibraryHost } from '../apps/desktop/src/main/libraryAccess/server.js';
import { IPC } from '../apps/desktop/src/shared/contracts.js';

const tempDirs: string[] = [];

afterEach(() => {
  libraryService.close();
  resetMutationKeys();
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function tempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

describe('library path boundary', () => {
  it('rejects traversal and a junction that leaves the library root', () => {
    const root = tempDir('mmg-lib-root-');
    const outside = tempDir('mmg-lib-out-');
    fs.writeFileSync(path.join(outside, 'secret.txt'), 'secret');
    expect(() => confineToRoot(root, path.join(root, '..', 'secret.txt'))).toThrow(/escapes/i);

    const link = path.join(root, 'escape');
    try {
      fs.symlinkSync(outside, link, 'junction');
    } catch {
      return;
    }
    expect(() => confineToRoot(root, path.join(link, 'secret.txt'))).toThrow(/escapes/i);
    expect(() => resolveScopedPath([{ scope: 'library', root }], 'library', 'escape/secret.txt')).toThrow(/escapes/i);
  });

  it('keeps unicode nested files and refuses a public listen address', () => {
    const root = tempDir('mmg-lib-unicode-');
    const nested = path.join(root, 'notes', '名前');
    fs.mkdirSync(nested, { recursive: true });
    const file = path.join(nested, '添付.bin');
    fs.writeFileSync(file, Buffer.from([0, 255, 10]));
    expect(confineToRoot(root, file)).toBe(path.resolve(file));
    expect(acceptableListenHost('0.0.0.0')).toBe(false);
    expect(acceptableListenHost('192.168.1.20')).toBe(false);
    expect(acceptableListenHost('127.0.0.1')).toBe(true);
    expect(acceptableListenHost('100.64.0.2')).toBe(true);
    expect(acceptableListenHost('desktop.tailnet.ts.net')).toBe(true);
    expect(isPrivateLibraryPeer('8.8.8.8')).toBe(false);
    expect(isPrivateLibraryPeer('127.0.0.1')).toBe(true);
    expect(isPrivateLibraryPeer('100.100.1.2')).toBe(true);
  });
});

describe('library path codec', () => {
  it('replaces one absolute path and leaves document text alone', () => {
    const root = tempDir('mmg-lib-codec-');
    const scopes = [{ scope: 'library', root }];
    const absolute = path.join(root, 'wiki', 'page.md');
    const token = rewriteOutgoing(absolute, 'MMG-LIB-1', scopes);
    expect(String(token).startsWith('mmg-path:')).toBe(true);
    expect(rewriteIncoming(token, 'MMG-LIB-1', scopes)).toBe(path.resolve(absolute));
    const markdown = `See ${absolute}\nnext line`;
    expect(rewriteOutgoing(markdown, 'MMG-LIB-1', scopes)).toBe(markdown);
    expect(rewriteOutgoing({ bytes: Buffer.from([1, 2]) }, 'MMG-LIB-1', scopes)).toEqual({
      bytes: { $mmgBytes: Buffer.from([1, 2]).toString('base64') },
    });
  });
});

describe('library registry', () => {
  it('keeps same names distinct and does not publish a local library to the server list', () => {
    const local = { id: 'local-1', name: 'Field notes', root: 'D:\\Laptop\\Field notes', schemaVersion: '1' };
    const serverCopy = { id: 'home-1', name: 'Field notes', schemaVersion: '1' };
    let state = emptyLibraryAccessState(47321, 'laptop');
    const beforeRemote = state.remoteLibraries;
    state = upsertLocalLibrary(state, local, { select: true });
    expect(state.remoteLibraries).toBe(beforeRemote);
    state = {
      ...state,
      paired: {
        id: 'server-home',
        label: 'home',
        baseUrl: 'http://100.64.0.2:47321',
        token: 'secret',
        remoteInstanceId: 'home-instance',
        connected: true,
        message: null,
      },
    };
    state = mergeDiscoveredLibraries(state, { id: 'server-home', instanceId: 'home-instance', label: 'home' }, [serverCopy]);
    expect(state.localLibraries.map((item) => item.id)).toEqual(['local-1']);
    expect(state.remoteLibraries.map((item) => item.id)).toEqual(['home-1']);
    state = selectLibrary(state, 'home-1').state;
    state = markServerOffline(state, 'server-home', 'offline');
    expect(state.selectedLibraryId).toBe('home-1');
    expect(state.remoteLibraries[0]?.available).toBe(false);
    expect(state.localLibraries[0]?.available).toBe(true);
    state = selectLibrary(state, 'local-1').state;
    expect(selectedLocation(state)).toBe('local');
    state = selectLibrary(state, 'home-1').state;
    expect(selectedLocation(state)).toBe('remote');
  });

  it('renames a discovered library without changing its id', () => {
    let state = emptyLibraryAccessState(47321, 'laptop');
    const server = { id: 'server-home', instanceId: 'home-instance', label: 'home' };
    const first: PublicLibrary = { id: 'home-1', name: 'Old', schemaVersion: '1' };
    state = mergeDiscoveredLibraries(state, server, [first]);
    state = selectLibrary(state, 'home-1').state;
    state = mergeDiscoveredLibraries(state, server, [{ ...first, name: 'New' }]);
    expect(state.remoteLibraries).toHaveLength(1);
    expect(state.remoteLibraries[0]).toMatchObject({ id: 'home-1', name: 'New', available: true });
    expect(state.selectedLibraryId).toBe('home-1');
  });
});

describe('library access routing', () => {
  it('forwards library operations only while a remote library is selected', () => {
    expect(forwardDecision(IPC.wikiCommand, 'local')).toBe('local');
    expect(forwardDecision(IPC.wikiCommand, 'remote')).toBe('forward');
    expect(forwardDecision(IPC.librarySelect, 'remote')).toBe('local');
    expect(forwardDecision(IPC.importScanFolder, 'remote')).toBe('blocked');
    expect(forwardDecision(IPC.settingsGet, 'remote')).toBe('local');
    expect(forwardDecision(IPC.appCheckRemoteUpdate, 'remote')).toBe('local');
    expect(forwardDecision(IPC.appInstallRemoteUpdate, 'remote')).toBe('local');
    expect(forwardDecision(IPC.telegramStatus, 'remote')).toBe('local');
    expect(forwardDecision(IPC.telegramSetEnabled, 'remote')).toBe('local');
    expect(forwardDecision(IPC.globalTrackerLibrarySlice, 'remote')).toBe('forward');
    expect(forwardDecision(IPC.documentsGet, 'remote')).toBe('forward');
    expect(forwardDecision(IPC.workforceChatAttachmentsStageClipboard, 'remote')).toBe('forward');
    expect(forwardDecision(IPC.workforceChatAttachmentsGetDraft, 'remote')).toBe('forward');
    expect(forwardDecision(IPC.workforceChatAttachmentsStagePaths, 'remote')).toBe('local');
    expect(forwardDecision(IPC.workforceChatAttachmentsOpenPreview, 'remote')).toBe('local');
    // Phone Attach after home restart: host must accept clipboard/draft staging.
    expect(phoneHostAllowsInvoke(IPC.workforceChatAttachmentsStageClipboard)).toBe(true);
    expect(phoneHostAllowsInvoke(IPC.workforceChatAttachmentsGetDraft)).toBe(true);
    expect(phoneHostAllowsInvoke(IPC.workforceChatAttachmentsRemove)).toBe(true);
    expect(phoneHostAllowsInvoke(IPC.workforceChatAttachmentsStagePaths)).toBe(false);
    expect(phoneHostAllowsInvoke(IPC.workforceChatAttachmentsOpenPreview)).toBe(false);
    // Phone one-tap screenshot upload → Desktop Screenshots + OS clipboard
    expect(forwardDecision(IPC.screenshotUploadFromPhone, 'remote')).toBe('forward');
    expect(phoneHostAllowsInvoke(IPC.screenshotUploadFromPhone)).toBe(true);
    expect(phoneHostAllowsInvoke(IPC.screenshotCapture)).toBe(false);
    expect(phoneHostAllowsInvoke(IPC.screenshotOpenComposer)).toBe(false);
    // Phone Media Manager read/browse/actions are allowed; local disk import stays refused.
    expect(phoneHostAllowsInvoke(IPC.mediaManagerList)).toBe(true);
    expect(phoneHostAllowsInvoke(IPC.mediaManagerGet)).toBe(true);
    expect(phoneHostAllowsInvoke(IPC.mediaManagerCollection)).toBe(true);
    expect(phoneHostAllowsInvoke(IPC.mediaManagerCreateCollection)).toBe(true);
    expect(phoneHostAllowsInvoke(IPC.mediaManagerUpdateAsset)).toBe(true);
    expect(phoneHostAllowsInvoke(IPC.mediaManagerReadDataUrl)).toBe(true);
    expect(phoneHostAllowsInvoke(IPC.mediaManagerRunAction)).toBe(true);
    expect(phoneHostAllowsInvoke(IPC.mediaManagerRebuild)).toBe(true);
    expect(phoneHostAllowsInvoke(IPC.mediaManagerImport)).toBe(false);
    expect(rewriteDropboxOutbound('C:\\Users\\epic\\Dropbox\\Legal\\a.pdf', 'C:\\Users\\epic\\Dropbox')).toBe(
      '${DropboxRoot}/Legal/a.pdf',
    );
    expect(rewriteDropboxOutbound('Keep this sentence.', 'C:\\Users\\epic\\Dropbox')).toBe('Keep this sentence.');
  });

  it('reuses a mutation key after a dropped response and retires it after success', () => {
    const identity = 'lib\nmmg:wiki:command\nabc';
    const first = mutationKey(identity, () => 'key-1');
    rememberFailedMutation(identity, first);
    expect(mutationKey(identity, () => 'key-2')).toBe('key-1');
    forgetMutation(identity);
    expect(mutationKey(identity, () => 'key-3')).toBe('key-3');
  });
});

describe('home library server', () => {
  it('authenticates, discovers libraries, confines files, and dedupes a retry', async () => {
    const root = tempDir('mmg-lib-server-');
    const outside = tempDir('mmg-lib-server-out-');
    fs.writeFileSync(path.join(outside, 'secret.txt'), 'nope');
    const created = initLibrary({ root, name: 'Field notes' });
    const relative = 'notes/名前/添付.bin';
    const bytes = Buffer.from([0, 1, 2, 255, 10]);
    fs.mkdirSync(path.dirname(path.join(root, ...relative.split('/'))), { recursive: true });
    fs.writeFileSync(path.join(root, ...relative.split('/')), bytes);
    const libraries: PublicLibrary[] = [{ id: created.libraryId, name: 'Field notes', schemaVersion: '1' }];
    let writes = 0;
    const host: LibraryHost = {
      instanceId: 'home-instance',
      label: 'home',
      token: 'pair-token',
      listLibraries: () => libraries.map((item) => ({ id: item.id, name: item.name, schemaVersion: item.schemaVersion })),
      createLibrary: (name) => {
        const library = { id: 'home-created', name, schemaVersion: '1' };
        libraries.push(library);
        return library;
      },
      renameLibrary: (id, name) => {
        const library = libraries.find((item) => item.id === id);
        if (!library) throw new Error('missing');
        library.name = name;
        return library;
      },
      deleteLibrary: () => undefined,
      libraryStatus: (id) => {
        const library = libraries.find((item) => item.id === id);
        return library ? { id, name: library.name, entityCount: 0, schemaVersion: library.schemaVersion } : null;
      },
      libraryStamp: (id) => (libraries.some((item) => item.id === id) ? { entityCount: 0, indexMtimeMs: 1 } : null),
      invoke: async (_libraryId, channel) => {
        if (channel !== 'mmg:wiki:command') throw new Error('unexpected channel');
        writes += 1;
        return { ok: true, message: 'Saved.' };
      },
      readBlob: (_libraryId, scope, relativePath) => ({ file: resolveScopedPath([{ scope: 'library', root }], scope, relativePath) }),
      readMedia: async () => null,
    };
    const running = await startLibraryServer('127.0.0.1', 0, host);
    const baseUrl = `http://127.0.0.1:${running.port}`;
    try {
      const refused = await fetch(`${baseUrl}/v1/libraries`);
      expect(refused.status).toBe(401);
      expect(refused.headers.get('access-control-allow-origin')).toBe('*');
      const preflight = await fetch(`${baseUrl}/v1/invoke`, {
        method: 'OPTIONS',
        headers: {
          origin: 'http://127.0.0.1:5199',
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'authorization,content-type,idempotency-key',
        },
      });
      expect(preflight.status).toBe(204);
      expect(preflight.headers.get('access-control-allow-headers')).toContain('authorization');
      const updateRefused = await fetch(`${baseUrl}/v1/app-update`);
      expect(updateRefused.status).toBe(401);
      const client = createLibraryClient({ baseUrl, token: 'pair-token' });
      const offer = await client.appUpdate();
      expect(offer.phase).toBe('idle');
      expect(offer.update).toBeNull();
      const probe = await client.probe();
      expect(probe.ok).toBe(true);
      if (!probe.ok) return;
      expect(probe.libraries.map((item) => item.name)).toEqual(['Field notes']);
      expect(JSON.stringify(probe.libraries)).not.toContain(root);

      const renamed = await client.renameLibrary(created.libraryId, 'Renamed notes');
      expect(renamed).toMatchObject({ id: created.libraryId, name: 'Renamed notes' });
      const createdRemote = await client.createLibrary('Travel');
      expect(createdRemote.id).not.toBe(created.libraryId);
      const again = await client.probe();
      expect(again.ok && again.libraries.map((item) => item.name).sort()).toEqual(['Renamed notes', 'Travel']);

      const downloaded = await client.blob(created.libraryId, 'library', relative);
      expect(Buffer.compare(downloaded, bytes)).toBe(0);
      await expect(client.blob(created.libraryId, 'library', '../secret.txt')).rejects.toBeInstanceOf(LibraryRemoteError);

      const saved = await client.invoke(created.libraryId, 'mmg:wiki:command', [{ action: 'savePage' }]);
      expect(saved).toMatchObject({ ok: true });
      expect(writes).toBe(1);
      const retry = await fetch(`${baseUrl}/v1/invoke`, {
        method: 'POST',
        headers: {
          authorization: 'Bearer pair-token',
          'content-type': 'application/json',
          'idempotency-key': 'same-save',
        },
        body: JSON.stringify({ libraryId: created.libraryId, channel: 'mmg:wiki:command', args: [{ action: 'savePage', text: 'a' }] }),
      });
      const duplicate = await fetch(`${baseUrl}/v1/invoke`, {
        method: 'POST',
        headers: {
          authorization: 'Bearer pair-token',
          'content-type': 'application/json',
          'idempotency-key': 'same-save',
        },
        body: JSON.stringify({ libraryId: created.libraryId, channel: 'mmg:wiki:command', args: [{ action: 'savePage', text: 'a' }] }),
      });
      expect(retry.status).toBe(200);
      const firstBody = await retry.json();
      const secondBody = await duplicate.json();
      expect(secondBody).toEqual(firstBody);
      expect(writes).toBe(2);
    } finally {
      await running.close();
    }
  });

  it('reports a dropped connection without confirming the save', async () => {
    const client = createLibraryClient({ baseUrl: 'http://127.0.0.1:9', token: 'pair-token', timeoutMs: 500 });
    await expect(client.invoke('MMG-LIB-1', 'mmg:wiki:command', [{ action: 'savePage', markdown: 'draft' }])).rejects.toThrow(
      /did not confirm|offline/i,
    );
  });
});

function bareHost(): LibraryHost {
  return {
    instanceId: 'home',
    label: 'home',
    token: 'pair-token',
    listLibraries: () => [],
    createLibrary: (name) => ({ id: 'created', name, schemaVersion: '1' }),
    renameLibrary: (id, name) => ({ id, name, schemaVersion: '1' }),
    deleteLibrary: () => undefined,
    libraryStatus: () => null,
    libraryStamp: () => null,
    invoke: async () => ({ ok: true }),
    readBlob: () => null,
    readMedia: async () => null,
  };
}

describe('phone page on the home server', () => {
  it('serves the phone layout without a token and still locks the API', async () => {
    const root = tempDir('mmg-phone-page-');
    fs.writeFileSync(path.join(root, 'index.html'), '<!doctype html><head></head><body>Phone</body>');
    fs.mkdirSync(path.join(root, 'assets'));
    fs.writeFileSync(path.join(root, 'assets', 'app.js'), 'console.log(1)');
    fs.writeFileSync(path.join(root, 'assets', 'index-a1b2c3d4.js'), 'console.log(2)');
    const running = await startLibraryServer('127.0.0.1', 0, { ...bareHost(), phonePage: { directory: root } });
    const base = `http://127.0.0.1:${running.port}`;
    try {
      const page = await fetch(`${base}/`);
      expect(page.status).toBe(200);
      expect(page.headers.get('cache-control')).toBe('private, no-cache');
      expect(page.headers.get('etag')).toBeTruthy();
      const html = await page.text();
      expect(html).toContain('name="mmg-surface" content="phone"');
      expect(html).toContain('id="mmg-phone-boot"');
      expect(html).toContain('Opening Business Control Centre');
      expect(html).toContain('id="mmg-phone-sw-register"');
      expect(html).not.toContain('navigator.serviceWorker.register');
      expect(html).toContain('unregister');
      expect(html).toContain('#0b1220');
      expect(html).toContain('Phone');
      const sw = await fetch(`${base}/phone-sw.js`);
      expect(sw.status).toBe(200);
      expect(sw.headers.get('cache-control')).toBe('no-cache');
      const swBody = await sw.text();
      expect(swBody).toContain('online-only');
      expect(swBody).toContain('unregister');
      expect(swBody).not.toContain('MMG_PHONE_PRECACHE');
      expect(html).toContain('mmg.phone.bootAutoRecovered');
      expect(html).toContain('clearShellCaches');
      expect(html).toContain('online-only');
      const script = await fetch(`${base}/assets/app.js`);
      expect(await script.text()).toContain('console.log');
      expect(script.headers.get('cache-control')).toBe('public, max-age=300');
      const hashed = await fetch(`${base}/assets/index-a1b2c3d4.js`);
      expect(hashed.status).toBe(200);
      expect(hashed.headers.get('cache-control')).toBe('public, max-age=86400, immutable');
      const escaped = await new Promise<number>((resolve, reject) => {
        const req = http.request({
          hostname: '127.0.0.1',
          port: running.port,
          path: '/%2e%2e/secret.txt',
        }, (res) => {
          res.resume();
          res.on('end', () => resolve(res.statusCode ?? 0));
        });
        req.on('error', reject);
        req.end();
      });
      expect(escaped).toBe(404);
      const api = await fetch(`${base}/v1/libraries`);
      expect(api.status).toBe(401);
    } finally {
      await running.close();
    }
  });

  it('publishes the dev page on the home address', async () => {
    const upstream = createServer((req, res) => {
      res.setHeader('content-type', 'text/html; charset=utf-8');
      const host = req.headers.host ?? '';
      res.end(`<html><head></head><body>dev ${req.url} from http://${host}</body></html>`);
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', () => resolve()));
    const address = upstream.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const running = await startLibraryServer('127.0.0.1', 0, {
      ...bareHost(),
      phonePage: { devOrigin: `http://127.0.0.1:${port}` },
    });
    try {
      const page = await fetch(`http://127.0.0.1:${running.port}/`);
      const html = await page.text();
      expect(page.status).toBe(200);
      expect(html).toContain('name="mmg-surface" content="phone"');
      expect(html).toContain('id="mmg-phone-boot"');
      expect(html).toContain('Opening Business Control Centre');
      expect(html).toContain('id="mmg-phone-sw-register"');
      expect(html).not.toContain('navigator.serviceWorker.register');
      expect(html).toContain('dev /');
      expect(html).not.toContain(`127.0.0.1:${port}`);
      const sw = await fetch(`http://127.0.0.1:${running.port}/phone-sw.js`);
      expect(sw.status).toBe(200);
      const swBody = await sw.text();
      expect(swBody).toContain('online-only');
      expect(swBody).not.toContain('MMG_PHONE_PRECACHE');
    } finally {
      await running.close();
      await new Promise<void>((resolve, reject) => upstream.close((error) => (error ? reject(error) : resolve())));
    }
  });

  it('proxies hashed asset cache headers from the request path', async () => {
    const upstream = createServer((req, res) => {
      res.setHeader('content-type', 'text/javascript; charset=utf-8');
      res.end('export default 1');
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', () => resolve()));
    const address = upstream.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const running = await startLibraryServer('127.0.0.1', 0, {
      ...bareHost(),
      phonePage: { devOrigin: `http://127.0.0.1:${port}` },
    });
    try {
      const hashed = await fetch(`http://127.0.0.1:${running.port}/assets/index-deadbeef.js`);
      expect(hashed.status).toBe(200);
      expect(hashed.headers.get('cache-control')).toBe('public, max-age=86400, immutable');
      const plain = await fetch(`http://127.0.0.1:${running.port}/main.tsx`);
      expect(plain.status).toBe(200);
      expect(plain.headers.get('cache-control')).toBe('public, max-age=300');
    } finally {
      await running.close();
      await new Promise<void>((resolve, reject) => upstream.close((error) => (error ? reject(error) : resolve())));
    }
  });
});

describe('stale library writes', () => {
  it('refuses a wiki save and a document save when the file changed underneath', () => {
    const root = tempDir('mmg-lib-stale-');
    initLibrary({ root, name: 'Stale' });
    const vault = path.join(root, 'wiki');
    fs.mkdirSync(vault, { recursive: true });
    const page = path.join(vault, 'page.md');
    fs.writeFileSync(page, '# One\n', 'utf8');
    const first = saveHumanPage(root, vault, 'page.md', '# Two\n');
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    fs.writeFileSync(page, '# Other side\n', 'utf8');
    const stale = saveHumanPage(root, vault, 'page.md', '# Mine\n', first.hash);
    expect(stale.ok).toBe(false);
    expect(fs.readFileSync(page, 'utf8')).toBe('# Other side\n');

    const opened = libraryService.open(root);
    expect(opened.ok).toBe(true);
    const notes = path.join(root, 'notes');
    fs.mkdirSync(notes, { recursive: true });
    const textFile = path.join(notes, 'note.txt');
    fs.writeFileSync(textFile, 'one', 'utf8');
    const savedCatalogue = documentsService.save({
      $schema: 'mmg://schemas/documents-catalogue/2.0.0',
      schemaVersion: '2.0.0',
      categories: [{ id: 'notes', title: 'Notes', rootFolder: notes, entries: [] }],
    });
    expect(savedCatalogue.ok).toBe(true);
    const revision = computeRevisionToken(textFile);
    fs.writeFileSync(textFile, 'other', 'utf8');
    const rejected = writeTextFile(textFile, 'mine', revision);
    expect(rejected).toMatchObject({ ok: false, code: 'stale_revision' });
    expect(fs.readFileSync(textFile, 'utf8')).toBe('other');
    const fresh = computeRevisionToken(textFile);
    const accepted = writeTextFile(textFile, 'mine', fresh);
    expect(accepted.ok).toBe(true);
    expect(fs.readFileSync(textFile, 'utf8')).toBe('mine');
  });
});
