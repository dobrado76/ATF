/** Isolated notice bus — keeps Work Engine subscribe off the workforceService init cycle. */

export type WorkforceNotice = {
  kind: 'approval' | 'completed' | 'failed';
  libraryRoot: string;
  taskId: string;
  title: string;
  conversationId?: string;
  summary: string;
};

const noticeListeners = new Set<(notice: WorkforceNotice) => void>();

export function subscribeWorkforceNotices(listener: (notice: WorkforceNotice) => void): () => void {
  noticeListeners.add(listener);
  return () => noticeListeners.delete(listener);
}

export function emitWorkforceNotice(notice: WorkforceNotice): void {
  if (!notice.libraryRoot) return;
  for (const listener of noticeListeners) {
    try {
      listener(notice);
    } catch {
      // A phone notification must not stop the workforce write.
    }
  }
}
