import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = path.dirname(fileURLToPath(import.meta.url));

function readCss(): string {
  return readFileSync(path.resolve(root, '../styles/app.css'), 'utf8');
}

function readFrame(): string {
  return readFileSync(path.resolve(root, 'PhoneFrame.tsx'), 'utf8');
}

function readConversation(): string {
  return readFileSync(path.resolve(root, 'PhoneConversation.tsx'), 'utf8');
}

function readDashboard(): string {
  return readFileSync(path.resolve(root, 'PhoneDashboard.tsx'), 'utf8');
}

/**
 * Regression: after Chat keep-alive mounts, Home must still scroll all
 * Today's priorities / Attention cards — not clip to the first card.
 */
describe('phone Home scrolls Today\'s priorities (keep-alive)', () => {
  it('1. .phone-main scrolls by default; overflow:hidden only for active Chat/News', () => {
    const css = readCss();

    expect(css).toMatch(/\.phone-main\s*\{[^}]*overflow-y:\s*auto/s);
    // Selectors may be comma-grouped with News / task-detail before the shared block.
    expect(css).toMatch(
      /\.phone-main:has\(\.phone-keep\.is-active \.phone-chat-wrap\)[\s\S]*?\{[^}]*overflow:\s*hidden/,
    );
    expect(css).toMatch(/\.phone-main:has\(\.phone-news-wrap\)/);

    // Buggy keep-alive selector: any mounted .phone-chat-wrap clipped Home.
    expect(css).not.toMatch(/\.phone-main:has\(\.phone-chat-wrap\)\s*\{/);
  });

  it('2. Home/Tasks keeps grow with content; Chat keep fills pane and scrolls inside', () => {
    const css = readCss();

    expect(css).toMatch(/\.phone-keep\.is-active\s*\{[^}]*display:\s*block/s);
    expect(css).toMatch(
      /\.phone-keep\.is-active:has\(\.phone-chat-wrap\)[\s\S]*?\{[^}]*overflow:\s*hidden/,
    );
    expect(css).toMatch(/\.agent-thread\s*\{[^}]*overflow-y:\s*auto/s);

    const conversation = readConversation();
    expect(conversation).toMatch(/className="phone-chat-wrap"/);
    expect(conversation).toMatch(/className="phone-chat-body"/);
  });

  it('3. PhoneFrame keep-alive leaves Chat mounted when returning to Home', () => {
    const frame = readFrame();

    expect(frame).toMatch(/seen\.dashboard \? <PhoneDashboard/);
    // Chat keep-alive stays mounted after first visit; lazy + Suspense wraps the pane.
    expect(frame).toMatch(/seen\.chat \? \(/);
    expect(frame).toMatch(/<Suspense[\s\S]*?<PhoneConversation\s*\/>/);
    expect(frame).toMatch(/seen\.tasks \? <PhoneTasks/);
    expect(frame).toMatch(/phone-keep\$\{showDashboard \? ' is-active' : ''\}/);
    expect(frame).toMatch(/phone-keep\$\{showChat \? ' is-active' : ''\}/);
    expect(frame).toMatch(/className="phone-main"/);

    const dashboard = readDashboard();
    expect(dashboard).toMatch(/section\.items\.map/);
    expect(dashboard).toMatch(/data-testid="phone-dashboard"/);
  });

  it('4. Bottom nav stays five tabs (Home, Chat, Tasks, News, More)', () => {
    const css = readCss();
    expect(css).toMatch(
      /\.phone-bottom-nav\s*\{[^}]*grid-template-columns:\s*repeat\(5,\s*1fr\)[^}]*flex-shrink:\s*0/s,
    );

    const frame = readFrame();
    expect(frame).toMatch(/aria-label="Primary mobile navigation"/);
    expect(frame).toMatch(/rootRoute:\s*'\/phone\/dashboard'|to="\/phone\/dashboard"/);
    expect(frame).toMatch(/rootRoute:\s*'\/phone'|to="\/phone"/);
    expect(frame).toMatch(/rootRoute:\s*'\/phone\/tasks'|to="\/phone\/tasks"/);
    expect(frame).toMatch(/rootRoute:\s*'\/phone\/news'|to="\/phone\/news"/);
    expect(frame).toMatch(/>More</);
  });
});
