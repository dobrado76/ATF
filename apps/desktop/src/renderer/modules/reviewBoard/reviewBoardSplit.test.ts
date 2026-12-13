import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { Splitter } from '../journal/journalSplit';
import {
  REVIEW_BOARD_SPLIT_DEFAULT,
  REVIEW_BOARD_SPLIT_MAX,
  REVIEW_BOARD_SPLIT_MIN,
  REVIEW_BOARD_SPLIT_STORAGE_KEY,
  clampReviewBoardSplit,
  readReviewBoardSplit,
  writeReviewBoardSplit,
} from './reviewBoardSplit';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    dump: () => Object.fromEntries(store.entries()),
  };
}

describe('reviewBoardSplit helpers', () => {
  it('clamps split percentages to the 20%–60% range with 34% default fallback', () => {
    expect(clampReviewBoardSplit(5)).toBe(REVIEW_BOARD_SPLIT_MIN);
    expect(clampReviewBoardSplit(20)).toBe(20);
    expect(clampReviewBoardSplit(34)).toBe(REVIEW_BOARD_SPLIT_DEFAULT);
    expect(clampReviewBoardSplit(48.5)).toBe(48.5);
    expect(clampReviewBoardSplit(60)).toBe(60);
    expect(clampReviewBoardSplit(95)).toBe(REVIEW_BOARD_SPLIT_MAX);
    expect(clampReviewBoardSplit(Number.NaN)).toBe(REVIEW_BOARD_SPLIT_DEFAULT);
    expect(clampReviewBoardSplit(Number.POSITIVE_INFINITY)).toBe(REVIEW_BOARD_SPLIT_DEFAULT);
  });

  it('reads default width when storage is missing, empty, or invalid', () => {
    expect(readReviewBoardSplit(null)).toBe(REVIEW_BOARD_SPLIT_DEFAULT);
    expect(readReviewBoardSplit(createMemoryStorage())).toBe(REVIEW_BOARD_SPLIT_DEFAULT);
    expect(readReviewBoardSplit(createMemoryStorage({ [REVIEW_BOARD_SPLIT_STORAGE_KEY]: '' }))).toBe(REVIEW_BOARD_SPLIT_DEFAULT);
    expect(readReviewBoardSplit(createMemoryStorage({ [REVIEW_BOARD_SPLIT_STORAGE_KEY]: 'not-a-number' }))).toBe(REVIEW_BOARD_SPLIT_DEFAULT);
  });

  it('persists and restores clamped split widths via localStorage', () => {
    const storage = createMemoryStorage();
    expect(writeReviewBoardSplit(45.26, storage)).toBe(45.3);
    expect(storage.dump()[REVIEW_BOARD_SPLIT_STORAGE_KEY]).toBe('45.3');
    expect(readReviewBoardSplit(storage)).toBe(45.3);

    expect(writeReviewBoardSplit(10, storage)).toBe(REVIEW_BOARD_SPLIT_MIN);
    expect(readReviewBoardSplit(storage)).toBe(REVIEW_BOARD_SPLIT_MIN);

    expect(writeReviewBoardSplit(85, storage)).toBe(REVIEW_BOARD_SPLIT_MAX);
    expect(readReviewBoardSplit(storage)).toBe(REVIEW_BOARD_SPLIT_MAX);
  });

  it('clamps out-of-bounds values already present in storage and tolerates storage errors', () => {
    expect(readReviewBoardSplit(createMemoryStorage({ [REVIEW_BOARD_SPLIT_STORAGE_KEY]: '5' }))).toBe(REVIEW_BOARD_SPLIT_MIN);
    expect(readReviewBoardSplit(createMemoryStorage({ [REVIEW_BOARD_SPLIT_STORAGE_KEY]: '92' }))).toBe(REVIEW_BOARD_SPLIT_MAX);

    const throwingStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(readReviewBoardSplit(throwingStorage)).toBe(REVIEW_BOARD_SPLIT_DEFAULT);
    expect(writeReviewBoardSplit(40, throwingStorage)).toBe(40);
  });
});

describe('ReviewBoardPage resizable splitter wiring', () => {
  it('renders Splitter with accessible separator attributes and review-board-splitter test id', () => {
    const html = renderToStaticMarkup(
      createElement(Splitter, {
        className: 'rb-split-resizer',
        testId: 'review-board-splitter',
        label: 'Resize review history list and detail panel',
        title: 'Drag to resize panels (double-click to reset)',
        value: 34,
        min: REVIEW_BOARD_SPLIT_MIN,
        max: REVIEW_BOARD_SPLIT_MAX,
        onPointerDown: vi.fn(),
        onStep: vi.fn(),
        onDoubleClick: vi.fn(),
      }),
    );

    expect(html).toContain('role="separator"');
    expect(html).toContain('aria-orientation="vertical"');
    expect(html).toContain('aria-valuemin="20"');
    expect(html).toContain('aria-valuemax="60"');
    expect(html).toContain('aria-valuenow="34"');
    expect(html).toContain('data-testid="review-board-splitter"');
    expect(html).toContain('class="rb-split-resizer"');
  });

  it('wires resizable 3-column grid, splitter, double-click reset, and responsive CSS', () => {
    const pageSource = fs.readFileSync(
      path.resolve('apps/desktop/src/renderer/modules/reviewBoard/ReviewBoardPage.tsx'),
      'utf8',
    );
    const splitterSource = fs.readFileSync(
      path.resolve('apps/desktop/src/renderer/modules/journal/journalSplit.tsx'),
      'utf8',
    );
    const cssSource = fs.readFileSync(
      path.resolve('apps/desktop/src/renderer/styles/app.css'),
      'utf8',
    );

    // 3-column dynamic grid on both examples and history tabs
    expect(pageSource.match(/`\$\{splitPercent\}% 10px minmax\(0, 1fr\)`/g)?.length).toBe(2);
    expect(pageSource.match(/testId="review-board-splitter"/g)?.length).toBe(2);
    expect(pageSource).toContain('is-resizing');
    expect(pageSource).toContain('onDoubleClick={handleSplitReset}');
    expect(pageSource).not.toContain("minmax(260px, 34%) 1fr");

    // Shared splitter supports role="separator", pointer capture, keyboard arrows, and double-click
    expect(splitterSource).toContain('role="separator"');
    expect(splitterSource).toContain('setPointerCapture');
    expect(splitterSource).toContain("event.key !== 'ArrowLeft' && event.key !== 'ArrowRight'");
    expect(splitterSource).toContain('onDoubleClick={onDoubleClick}');

    // CSS defines split layout, resizing lock, resizer handle, and narrow-viewport stacking after base .rb-split
    const baseSplitIdx = cssSource.indexOf('.rb-split {');
    expect(baseSplitIdx).toBeGreaterThan(-1);
    expect(cssSource).toContain('.rb-split.is-resizing');
    expect(cssSource).toContain('.rb-split-resizer {');
    const afterBaseSplit = cssSource.slice(baseSplitIdx);
    expect(afterBaseSplit).toMatch(/@media\s*\(max-width:\s*1100px\)[\s\S]*?\.rb-split\s*\{[\s\S]*?grid-template-columns:\s*1fr\s*!important;[\s\S]*?min-height:\s*0;[\s\S]*?gap:\s*16px;[\s\S]*?\.rb-split-resizer\s*\{\s*display:\s*none;/);
  });
});
