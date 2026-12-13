import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  isBccPhoneShellHost,
  phoneFrameRootClassName,
  phoneShellHasSecureLoopback,
  phoneShellHomeBaseUrl,
  phoneSurfaceHomeAddress,
} from './phoneLocation';

const root = path.dirname(fileURLToPath(import.meta.url));

function readCss(): string {
  return readFileSync(path.resolve(root, '../styles/app.css'), 'utf8');
}

function readFrame(): string {
  return readFileSync(path.resolve(root, 'PhoneFrame.tsx'), 'utf8');
}

type ShellGlobals = typeof globalThis & {
  BccPhoneShell?: {
    shellCacheReady?: () => void;
    getHomeBaseUrl?: () => string;
    hasSecureLoopbackProxy?: () => boolean;
  };
};

describe('phone topbar clears BCC Phone shell ⋮', () => {
  afterEach(() => {
    delete (globalThis as ShellGlobals).BccPhoneShell;
  });

  it('detects BccPhoneShell and marks the phone-frame root', () => {
    expect(isBccPhoneShellHost()).toBe(false);
    expect(phoneFrameRootClassName()).toBe('phone-frame');

    (globalThis as ShellGlobals).BccPhoneShell = {
      shellCacheReady: () => undefined,
    };
    expect(isBccPhoneShellHost()).toBe(true);
    expect(phoneFrameRootClassName()).toBe('phone-frame is-bcc-phone-shell');
  });

  it('prefers shell home base URL over loopback origin for Connect', () => {
    expect(phoneShellHomeBaseUrl()).toBe('');
    expect(phoneShellHasSecureLoopback()).toBe(false);
    (globalThis as ShellGlobals).BccPhoneShell = {
      getHomeBaseUrl: () => 'http://100.64.0.1:47321',
      hasSecureLoopbackProxy: () => true,
    };
    expect(phoneShellHomeBaseUrl()).toBe('http://100.64.0.1:47321');
    expect(phoneShellHasSecureLoopback()).toBe(true);
    expect(phoneSurfaceHomeAddress()).toBe('http://100.64.0.1:47321');
  });

  it('CSS reserves ~60px end padding only for the shell host', () => {
    const css = readCss();
    expect(css).toMatch(
      /\.phone-frame\.is-bcc-phone-shell\s+\.phone-topbar\s*\{[^}]*padding-inline-end:\s*60px/s,
    );
    // Browser /#/phone must not get a blanket 60px inset on the base topbar rule.
    const baseTopbar = css.match(/\.phone-topbar\s*\{[^}]*\}/s)?.[0] ?? '';
    expect(baseTopbar).toBeTruthy();
    expect(baseTopbar).not.toMatch(/padding-inline-end:\s*60px/);
  });

  it('PhoneFrame uses phoneFrameRootClassName on every phone-frame root', () => {
    const frame = readFrame();
    expect(frame).toMatch(/phoneFrameRootClassName/);
    expect(frame).not.toMatch(/className="phone-frame"/);
    expect(frame).toMatch(/className=\{phoneFrameRootClassName\(\)\}/);
  });
});
