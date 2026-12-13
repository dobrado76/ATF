import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = path.dirname(fileURLToPath(import.meta.url));
const workbenchPath = path.resolve(root, '../modules/workforce/AgentWorkbench.tsx');
const cssPath = path.resolve(root, '../styles/app.css');
const conversationPath = path.resolve(root, 'PhoneConversation.tsx');

describe('phone chat composer lean overflow', () => {
  it('PhoneConversation embeds AgentWorkbench inside phone-chat-body', () => {
    const conversation = readFileSync(conversationPath, 'utf8');
    expect(conversation).toMatch(/className="phone-chat-body"/);
    expect(conversation).toMatch(/variant="embedded"/);
  });

  it('drops the idle Ask label on Phone and keeps textarea aria-label', () => {
    const source = readFileSync(workbenchPath, 'utf8');

    expect(source).toMatch(/const phoneLeanComposer = embedded && \(isPhoneLocation\(\) \|\| isPhoneSurfaceDocument\(\)\)/);
    expect(source).toMatch(/const hideIdleAskLabel = phoneLeanComposer && !editingAssignment && !editingId/);
    expect(source).toMatch(/hideIdleAskLabel \? null : \(/);
    expect(source).toMatch(/aria-label=\{hideIdleAskLabel \? `Ask \$\{employeeTitle\}` : undefined\}/);
    // Desktop / Wiki embedded still can render Ask ${employeeTitle} as the visible label.
    expect(source).toMatch(/Ask \$\{employeeTitle\}/);
  });

  it('puts secondary Phone intents behind a … overflow with ModalBackdrop', () => {
    const source = readFileSync(workbenchPath, 'utf8');

    expect(source).toMatch(/import \{ ModalBackdrop \} from '..\/..\/components\/ModalBackdrop'/);
    expect(source).toMatch(/MoreHorizontal/);
    expect(source).toMatch(/data-testid="workforce-composer-more"/);
    expect(source).toMatch(/aria-label="More message actions"/);
    expect(source).toMatch(/data-testid="workforce-composer-more-sheet"/);
    expect(source).toMatch(/<ModalBackdrop\s+onClose=\{\(\) => setComposerMoreOpen\(false\)\}/);
    expect(source).toMatch(/>Intervene now</);
    expect(source).toMatch(/>Queue follow-up</);
    expect(source).toMatch(/>New assignment</);
    expect(source).toMatch(/>Amend assignment</);
    expect(source).toMatch(/>Report limitation</);
  });

  it('styles Phone lean head and overflow sheet items', () => {
    const css = readFileSync(cssPath, 'utf8');

    expect(css).toMatch(/\.phone-chat-body\s+\.workforce-composer-head\.is-lean\s*\{[^}]*grid-template-columns:\s*auto\s+minmax\(0,\s*1fr\);/s);
    expect(css).toMatch(/\.workforce-composer-more-item\s*\{/);
    expect(css).toMatch(/\.workforce-composer-more-sheet\s*\{/);
  });
});
