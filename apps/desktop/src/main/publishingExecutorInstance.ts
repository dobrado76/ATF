import { app } from 'electron';
import { PublishingExecutor, publishingLockPath } from './publishingExecutor.js';
import { marketingPublishingService } from './marketingPublishingService.js';

export const publishingExecutor = new PublishingExecutor({
  lockPath: () => publishingLockPath(app.getPath('userData')),
  drain: async () => {
    await marketingPublishingService.drainLocalQueue();
    await marketingPublishingService.drainBufferQueue();
  },
});
