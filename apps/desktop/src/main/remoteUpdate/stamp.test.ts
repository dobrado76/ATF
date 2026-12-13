import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  computeSourceStamp,
  remoteUpdateAvailable,
  describeClientUpdate,
  resolvePublishedInstaller,
  writeBuildInfo,
} from './stamp.js';

const roots: string[] = [];

function sampleRepo(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-stamp-'));
  roots.push(root);
  fs.mkdirSync(path.join(root, 'apps', 'desktop', 'src'), { recursive: true });
  fs.mkdirSync(path.join(root, 'packages', 'domain', 'src'), { recursive: true });
  fs.writeFileSync(path.join(root, 'package.json'), '{"name":"mmg-control-centre"}\n');
  fs.writeFileSync(path.join(root, 'apps', 'desktop', 'package.json'), '{"name":"@mmg/desktop","version":"0.1.8"}\n');
  fs.writeFileSync(path.join(root, 'apps', 'desktop', 'src', 'main.ts'), 'export const screen = "Libraries";\n');
  fs.writeFileSync(path.join(root, 'packages', 'domain', 'src', 'note.ts'), 'export const note = 1;\n');
  return root;
}

afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('remote update stamp', () => {
  it('changes when source that a client would show changes', () => {
    const root = sampleRepo();
    const before = computeSourceStamp(root);
    fs.writeFileSync(path.join(root, 'apps', 'desktop', 'src', 'main.ts'), 'export const screen = "Atlas";\n');
    expect(computeSourceStamp(root)).not.toBe(before);
  });

  it('ignores the generated build info file', () => {
    const root = sampleRepo();
    const before = computeSourceStamp(root);
    writeBuildInfo(root, before);
    expect(computeSourceStamp(root)).toBe(before);
  });

  it('offers a packaged client a publish from different source and refuses a path escape', () => {
    const published = {
      version: '0.1.8',
      sourceStamp: 'abc',
      builtAt: '',
      fileName: 'MMG-Control-Centre-0.1.8-win-x64.exe',
      bytes: 10,
      sha256: 'ff',
    };
    expect(remoteUpdateAvailable({ packaged: true, sourceStamp: 'old' }, published)).toBe(true);
    expect(remoteUpdateAvailable({ packaged: true, sourceStamp: 'abc' }, published)).toBe(false);
    expect(remoteUpdateAvailable({ packaged: false, sourceStamp: 'development' }, published)).toBe(false);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-rel-'));
    roots.push(dir);
    expect(resolvePublishedInstaller(dir, published)).toBe(path.resolve(dir, published.fileName));
    expect(resolvePublishedInstaller(dir, { ...published, fileName: '..\\secret.exe' })).toBeNull();
    expect(
      describeClientUpdate({ packaged: true, sourceStamp: 'old' }, { phase: 'ready', message: '', update: published }).phase,
    ).toBe('available');
    expect(
      describeClientUpdate({ packaged: true, sourceStamp: 'abc' }, { phase: 'ready', message: '', update: published }).message,
    ).toBe('This installed app matches the home computer’s published build.');
    expect(describeClientUpdate({ packaged: false, sourceStamp: 'development' }, null).phase).toBe('idle');
  });

  it('marks outdated when home live stamp is ahead and no installable publish', () => {
    const described = describeClientUpdate(
      { packaged: true, sourceStamp: 'client-old' },
      {
        phase: 'idle',
        message: '',
        update: null,
        homeSourceStamp: 'home-new',
        homeVersion: '0.1.12',
      },
    );
    expect(described.phase).toBe('outdated');
    expect(described.canRequestPublish).toBe(true);
    expect(described.message).toMatch(/Request an update/i);
  });

  it('prefers available over outdated when a publish is ready', () => {
    const published = {
      version: '0.1.12',
      sourceStamp: 'home-new',
      builtAt: '',
      fileName: 'MMG-Control-Centre-0.1.12-win-x64.exe',
      bytes: 10,
      sha256: 'ff',
    };
    const described = describeClientUpdate(
      { packaged: true, sourceStamp: 'client-old' },
      {
        phase: 'ready',
        message: '',
        update: published,
        homeSourceStamp: 'home-new',
        homeVersion: '0.1.12',
      },
    );
    expect(described.phase).toBe('available');
    expect(described.canRequestPublish).toBe(false);
  });

  it('shows building while home publishes', () => {
    expect(
      describeClientUpdate(
        { packaged: true, sourceStamp: 'client-old' },
        { phase: 'building', message: 'Building…', update: null, homeSourceStamp: 'home-new' },
      ).phase,
    ).toBe('building');
  });
});
