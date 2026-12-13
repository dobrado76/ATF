import { app, safeStorage } from 'electron';
import path from 'node:path';
import { ctoGateway } from '../workforce/ctoGateway.js';
import { subscribeWorkforceNotices } from '../workforce/workforceService.js';
import { createTelegramController, type TelegramController } from './service.js';
import { fileTelegramStore } from './store.js';

let controller: TelegramController | null = null;
let unsubscribe = (): void => undefined;

export function telegramController(): TelegramController {
  if (!controller) {
    controller = createTelegramController({
      store: fileTelegramStore(path.join(app.getPath('userData'), 'telegram.json')),
      cto: ctoGateway,
      now: () => Date.now(),
      encrypt(value) {
        try {
          if (!safeStorage.isEncryptionAvailable()) return undefined;
          return safeStorage.encryptString(value).toString('base64');
        } catch {
          return undefined;
        }
      },
      decrypt(value) {
        try {
          if (!safeStorage.isEncryptionAvailable()) return undefined;
          return safeStorage.decryptString(Buffer.from(value, 'base64'));
        } catch {
          return undefined;
        }
      },
      encryptionAvailable: () => {
        try {
          return safeStorage.isEncryptionAvailable();
        } catch {
          return false;
        }
      },
    });
  }
  return controller;
}

/** Poll only when this process has Telegram enabled. Opening a remote library does not call this. */
export function startTelegram(): void {
  unsubscribe();
  unsubscribe = subscribeWorkforceNotices((notice) => {
    void telegramController().notify(notice);
  });
  telegramController().start();
}

export function stopTelegram(): void {
  telegramController().stop();
  unsubscribe();
  unsubscribe = () => undefined;
}
