import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LIBRARY_MODULES } from '@mmg/domain/libraryProfile';

const dir = path.dirname(fileURLToPath(import.meta.url));

function readCss(): string {
  return readFileSync(path.resolve(dir, '../styles/app.css'), 'utf8');
}

function readAppShell(): string {
  return readFileSync(path.resolve(dir, 'AppShell.tsx'), 'utf8');
}

function extractRuleBlock(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`, 's'));
  return match?.[1] ?? '';
}

function parsePx(value: string): number {
  const match = value.trim().match(/^(-?\d+(?:\.\d+)?)px$/);
  if (value.trim() === '0') return 0;
  if (!match) throw new Error(`Expected px value, got "${value}"`);
  return Number(match[1]);
}

function parseVerticalPadding(shorthand: string): number {
  const parts = shorthand.trim().split(/\s+/).map(parsePx);
  if (parts.length === 1) return parts[0]! * 2;
  if (parts.length === 2) return parts[0]! * 2;
  if (parts.length === 3) return parts[0]! + parts[2]!;
  if (parts.length === 4) return parts[0]! + parts[2]!;
  throw new Error(`Unexpected padding shorthand "${shorthand}"`);
}

function extractCssProp(block: string, prop: string): string {
  const escaped = prop.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = block.match(new RegExp(`${escaped}\\s*:\\s*([^;]+);`));
  if (!match) throw new Error(`Missing CSS property "${prop}"`);
  return match[1]!.trim();
}

describe('Desktop sidebar (flat, slightly larger rows)', () => {
  it('defines a flat sidebar list with roomier type and row height', () => {
    const css = readCss();
    const sidebar = extractRuleBlock(css, '.sidebar');
    const sidebarNav = extractRuleBlock(css, '.sidebar-nav');
    const navLink = extractRuleBlock(css, '.nav-link');

    expect(sidebar).toBeTruthy();
    expect(sidebarNav).toBeTruthy();
    expect(navLink).toBeTruthy();

    const rowMinHeight = parsePx(extractCssProp(sidebar, '--sidebar-nav-row-min-height'));
    expect(rowMinHeight).toBeGreaterThanOrEqual(34);
    expect(rowMinHeight).toBeLessThanOrEqual(42);

    const itemGap = parsePx(extractCssProp(sidebar, '--sidebar-nav-gap'));
    expect(itemGap).toBeGreaterThanOrEqual(4);
    expect(itemGap).toBeLessThanOrEqual(10);

    const navFontSize = parsePx(extractCssProp(navLink, 'font-size'));
    expect(navFontSize).toBeGreaterThanOrEqual(14);
    expect(navFontSize).toBeLessThanOrEqual(16);
    expect(Number(extractCssProp(navLink, 'line-height'))).toBeCloseTo(1.25, 2);

    expect(extractCssProp(sidebarNav, 'overflow-y')).toBe('auto');
  });

  it('renders modules as one list, without group headers, and uses 18px icons', () => {
    const appShell = readAppShell();
    expect(appShell).toMatch(/className="sidebar-nav"/);
    expect(appShell).not.toMatch(/sidebar-group-header/);
    expect(appShell).toMatch(/<ModIcon\s+size=\{18\}/);
  });

  it('keeps the flat list well under a 1250px sidebar', () => {
    const css = readCss();
    const sidebar = extractRuleBlock(css, '.sidebar');
    const navLink = extractRuleBlock(css, '.nav-link');

    const navPadY = parseVerticalPadding(extractCssProp(sidebar, '--sidebar-nav-padding'));
    const itemGap = parsePx(extractCssProp(sidebar, '--sidebar-nav-gap'));
    const linkPadY = parseVerticalPadding(extractCssProp(sidebar, '--sidebar-nav-link-padding'));
    const rowMinHeight = parsePx(extractCssProp(sidebar, '--sidebar-nav-row-min-height'));

    const linkFontSize = parsePx(extractCssProp(navLink, 'font-size'));
    const linkLineHeight = Number(extractCssProp(navLink, 'line-height'));
    const linkNaturalHeight = Math.ceil(linkFontSize * linkLineHeight) + linkPadY;
    const linkRowHeight = Math.max(rowMinHeight, linkNaturalHeight);

    expect(linkNaturalHeight).toBeLessThanOrEqual(rowMinHeight);

    const linkCount = LIBRARY_MODULES.filter((item) => !item.chromeOnly).length;
    const totalHeight =
      navPadY +
      linkCount * linkRowHeight +
      Math.max(0, linkCount - 1) * itemGap;

    expect(linkCount).toBe(6);
    expect(totalHeight).toBeLessThan(1250);
  });
});
