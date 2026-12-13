import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { vi } from 'vitest';
import {
  INSTALL_AUTH_FILENAME,
  encodeAuthFile,
  fingerprintFromBindingMaterial,
  makeTestLicence,
} from '@mmg/domain/installAuth';

/**
 * Desktop main-process tests mock `app.getPath('userData')` to the OS temp
 * directory. Provision a test-purpose licence there under a synthetic machine
 * identity, exactly as the Electron E2E harness does. Production builds reject
 * test-purpose licences, so this never authorises a packaged install.
 */
const SYNTHETIC = 'mmg-vitest-install-auth';

process.env.MMG_INSTALL_AUTH_SYNTHETIC = SYNTHETIC;

/** For tests that mock `userData` to their own directory. */
export function provisionTestInstallAuth(userDataDir: string): void {
  const file = path.join(userDataDir, INSTALL_AUTH_FILENAME);
  const record = makeTestLicence({ fingerprint: fingerprintFromBindingMaterial(SYNTHETIC), purpose: 'test' });
  const encoded = encodeAuthFile(record);
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === encoded) return;
  fs.mkdirSync(userDataDir, { recursive: true });
  fs.writeFileSync(file, encoded, 'utf8');
}

provisionTestInstallAuth(os.tmpdir());

/**
 * Outside Electron, `import { app } from 'electron'` is undefined. Tests that
 * construct main-process services without their own `electron` mock get an
 * unpackaged app whose userData holds the licence above. A file-level
 * `vi.mock('electron')` still takes precedence.
 */
vi.mock('electron', () => ({
  ...Object.fromEntries(
    [
      'BrowserWindow', 'Menu', 'MessageChannelMain', 'Notification', 'Tray', 'autoUpdater', 'clipboard',
      'contextBridge', 'crashReporter', 'desktopCapturer', 'dialog', 'globalShortcut', 'ipcMain', 'ipcRenderer',
      'nativeImage', 'nativeTheme', 'net', 'powerMonitor', 'powerSaveBlocker', 'protocol', 'safeStorage',
      'screen', 'session', 'shell', 'systemPreferences', 'utilityProcess', 'webContents',
    ].map((name) => [name, undefined]),
  ),
  app: {
    isPackaged: false,
    getPath: () => os.tmpdir(),
    getVersion: () => '0.0.0-test',
    getName: () => 'MMG Control Centre (test)',
  },
}));
