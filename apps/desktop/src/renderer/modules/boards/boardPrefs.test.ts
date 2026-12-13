import { describe, expect, it } from 'vitest';
import {
  BOARD_HIDE_COMPLETED_STORAGE_KEY,
  boardCompletedToggleMeta,
  readBoardHideCompleted,
  writeBoardHideCompleted,
} from './boardPrefs';

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    clear: () => map.clear(),
  };
}

describe('boardPrefs', () => {
  it('defaults to showing Completed and persists hide/show state in storage', () => {
    const storage = memoryStorage();
    expect(readBoardHideCompleted(storage)).toBe(false);

    writeBoardHideCompleted(true, storage);
    expect(storage.getItem(BOARD_HIDE_COMPLETED_STORAGE_KEY)).toBe('1');
    expect(readBoardHideCompleted(storage)).toBe(true);

    writeBoardHideCompleted(false, storage);
    expect(storage.getItem(BOARD_HIDE_COMPLETED_STORAGE_KEY)).toBe('0');
    expect(readBoardHideCompleted(storage)).toBe(false);
  });

  it('accepts legacy "true" string values and degrades safely when storage throws', () => {
    const storage = memoryStorage();
    storage.setItem(BOARD_HIDE_COMPLETED_STORAGE_KEY, 'true');
    expect(readBoardHideCompleted(storage)).toBe(true);

    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(readBoardHideCompleted(broken)).toBe(false);
    expect(() => writeBoardHideCompleted(true, broken)).not.toThrow();
    expect(readBoardHideCompleted(null)).toBe(false);
  });

  it('returns consistent accessible tooltip metadata for both states', () => {
    expect(boardCompletedToggleMeta(false)).toEqual({
      title: 'Hide Completed column',
      ariaLabel: 'Hide Completed column',
      pressed: false,
    });
    expect(boardCompletedToggleMeta(true)).toEqual({
      title: 'Show Completed column',
      ariaLabel: 'Show Completed column',
      pressed: true,
    });
  });
});
