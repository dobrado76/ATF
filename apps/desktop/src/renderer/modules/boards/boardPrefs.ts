import { useCallback, useState } from 'react';

export const BOARD_HIDE_COMPLETED_STORAGE_KEY = 'mmg.board.hideCompleted';

function defaultStorage(): Storage | null {
  try {
    return typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null;
  } catch {
    return null;
  }
}

export function readBoardHideCompleted(
  storage: Pick<Storage, 'getItem'> | null = defaultStorage(),
): boolean {
  if (!storage) return false;
  try {
    const raw = storage.getItem(BOARD_HIDE_COMPLETED_STORAGE_KEY);
    return raw === '1' || raw === 'true';
  } catch {
    return false;
  }
}

export function writeBoardHideCompleted(
  hideCompleted: boolean,
  storage: Pick<Storage, 'setItem'> | null = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(BOARD_HIDE_COMPLETED_STORAGE_KEY, hideCompleted ? '1' : '0');
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

export function boardCompletedToggleMeta(hideCompleted: boolean): {
  title: string;
  ariaLabel: string;
  pressed: boolean;
} {
  const label = hideCompleted ? 'Show Completed column' : 'Hide Completed column';
  return {
    title: label,
    ariaLabel: label,
    pressed: hideCompleted,
  };
}

/**
 * Shared Desktop + Phone preference for hiding/showing the Completed Kanban column.
 * Persists synchronously to localStorage so the state survives reloads and navigation.
 */
export function useBoardHideCompleted(): [
  boolean,
  () => void,
  (next: boolean) => void,
] {
  const [hideCompleted, setState] = useState<boolean>(() => readBoardHideCompleted());

  const setHideCompleted = useCallback((next: boolean) => {
    setState(next);
    writeBoardHideCompleted(next);
  }, []);

  const toggleHideCompleted = useCallback(() => {
    setState((prev) => {
      const next = !prev;
      writeBoardHideCompleted(next);
      return next;
    });
  }, []);

  return [hideCompleted, toggleHideCompleted, setHideCompleted];
}
