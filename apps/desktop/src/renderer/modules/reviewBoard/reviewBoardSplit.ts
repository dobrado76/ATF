import { clampSplit } from '../journal/journalSplit';

export const REVIEW_BOARD_SPLIT_STORAGE_KEY = 'mmg.reviewBoard.splitPercent';
export const REVIEW_BOARD_SPLIT_MIN = 20;
export const REVIEW_BOARD_SPLIT_MAX = 60;
export const REVIEW_BOARD_SPLIT_DEFAULT = 34;

export function clampReviewBoardSplit(value: number): number {
  return clampSplit(
    value,
    REVIEW_BOARD_SPLIT_MIN,
    REVIEW_BOARD_SPLIT_MAX,
    REVIEW_BOARD_SPLIT_DEFAULT,
  );
}

function defaultStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readReviewBoardSplit(
  storage: Pick<Storage, 'getItem'> | null | undefined = defaultStorage(),
): number {
  if (!storage) return REVIEW_BOARD_SPLIT_DEFAULT;
  try {
    const raw = storage.getItem(REVIEW_BOARD_SPLIT_STORAGE_KEY);
    if (raw === null || raw.trim() === '') return REVIEW_BOARD_SPLIT_DEFAULT;
    return clampReviewBoardSplit(Number(raw));
  } catch {
    return REVIEW_BOARD_SPLIT_DEFAULT;
  }
}

export function writeReviewBoardSplit(
  value: number,
  storage: Pick<Storage, 'setItem'> | null | undefined = defaultStorage(),
): number {
  const clamped = clampReviewBoardSplit(value);
  const normalized = Math.round(clamped * 10) / 10;
  if (storage) {
    try {
      storage.setItem(REVIEW_BOARD_SPLIT_STORAGE_KEY, String(normalized));
    } catch {
      // Ignore storage quota or privacy-mode errors.
    }
  }
  return normalized;
}
