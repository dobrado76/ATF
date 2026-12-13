import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  ModalBackdrop,
  blockedDismissMessage,
  handleBackdropClick,
  handleBackdropEscapeKey,
  handleBackdropPointerCancel,
  handleBackdropPointerDown,
} from './ModalBackdrop';

describe('ModalBackdrop', () => {
  it('closes on pointerdown + click on the backdrop itself (touch & mouse)', () => {
    const pressed = { current: false };
    const backdrop = { id: 'backdrop' } as unknown as EventTarget & HTMLDivElement;
    const onClose = vi.fn();

    handleBackdropPointerDown(pressed, { target: backdrop, currentTarget: backdrop });
    expect(pressed.current).toBe(true);

    const closed = handleBackdropClick(
      pressed,
      { target: backdrop, currentTarget: backdrop },
      { allowBackdropDismiss: true, ignoreDismissMs: 0, ignoreUntil: 0, onClose },
    );

    expect(closed).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(pressed.current).toBe(false);
  });

  it('does NOT close when dragging from inside the dialog onto the backdrop', () => {
    const pressed = { current: false };
    const backdrop = { id: 'backdrop' } as unknown as EventTarget & HTMLDivElement;
    const dialogChild = { id: 'input' } as unknown as EventTarget & HTMLDivElement;
    const onClose = vi.fn();

    handleBackdropPointerDown(pressed, { target: dialogChild, currentTarget: backdrop });
    expect(pressed.current).toBe(false);

    const closed = handleBackdropClick(
      pressed,
      { target: backdrop, currentTarget: backdrop },
      { allowBackdropDismiss: true, ignoreDismissMs: 0, ignoreUntil: 0, onClose },
    );

    expect(closed).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('resets pressed state cleanly on pointercancel so a stray click does not close', () => {
    const pressed = { current: false };
    const backdrop = { id: 'backdrop' } as unknown as EventTarget & HTMLDivElement;
    const onClose = vi.fn();

    handleBackdropPointerDown(pressed, { target: backdrop, currentTarget: backdrop });
    expect(pressed.current).toBe(true);

    handleBackdropPointerCancel(pressed);
    expect(pressed.current).toBe(false);

    const closed = handleBackdropClick(
      pressed,
      { target: backdrop, currentTarget: backdrop },
      { allowBackdropDismiss: true, ignoreDismissMs: 0, ignoreUntil: 0, onClose },
    );

    expect(closed).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('respects ignoreDismissMs and allowBackdropDismiss=false (calls onBlockedDismiss)', () => {
    const pressed = { current: false };
    const backdrop = { id: 'backdrop' } as unknown as EventTarget & HTMLDivElement;
    const onClose = vi.fn();
    const onBlockedDismiss = vi.fn();

    // Ghost-click within ignoreDismissMs window is ignored.
    handleBackdropPointerDown(pressed, { target: backdrop, currentTarget: backdrop });
    expect(
      handleBackdropClick(
        pressed,
        { target: backdrop, currentTarget: backdrop },
        {
          allowBackdropDismiss: true,
          ignoreDismissMs: 300,
          ignoreUntil: 2000,
          now: 1850,
          onClose,
          onBlockedDismiss,
        },
      ),
    ).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
    expect(onBlockedDismiss).not.toHaveBeenCalled();

    // Blocked when allowBackdropDismiss is false.
    handleBackdropPointerDown(pressed, { target: backdrop, currentTarget: backdrop });
    expect(
      handleBackdropClick(
        pressed,
        { target: backdrop, currentTarget: backdrop },
        {
          allowBackdropDismiss: false,
          ignoreDismissMs: 0,
          ignoreUntil: 0,
          onClose,
          onBlockedDismiss,
        },
      ),
    ).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
    expect(onBlockedDismiss).toHaveBeenCalledTimes(1);
    expect(blockedDismissMessage()).toMatch(/unsaved changes/i);
  });

  it('closes on Escape when allowBackdropDismiss is true and does not close when false', () => {
    const onClose = vi.fn();
    const preventDefault = vi.fn();

    // Blocked when dirty / allowBackdropDismiss=false
    expect(
      handleBackdropEscapeKey(
        { key: 'Escape', preventDefault },
        { allowBackdropDismiss: false, onClose },
      ),
    ).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
    expect(preventDefault).not.toHaveBeenCalled();

    // Non-Escape key ignored
    expect(
      handleBackdropEscapeKey(
        { key: 'Enter', preventDefault },
        { allowBackdropDismiss: true, onClose },
      ),
    ).toBe(false);
    expect(onClose).not.toHaveBeenCalled();

    // Already prevented Escape ignored
    expect(
      handleBackdropEscapeKey(
        { key: 'Escape', defaultPrevented: true, preventDefault },
        { allowBackdropDismiss: true, onClose },
      ),
    ).toBe(false);
    expect(onClose).not.toHaveBeenCalled();

    // Clean Escape closes and prevents default
    expect(
      handleBackdropEscapeKey(
        { key: 'Escape', preventDefault },
        { allowBackdropDismiss: true, onClose },
      ),
    ).toBe(true);
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('wires onPointerDown, onPointerCancel, onClick, and Escape key listener in ModalBackdrop', () => {
    const html = renderToStaticMarkup(
      createElement(ModalBackdrop, {
        onClose: () => {},
        children: createElement('div', { role: 'dialog' }, 'Dialog body'),
      }),
    );
    expect(html).toContain('class="modal-backdrop"');
    expect(html).toContain('role="presentation"');
    expect(html).toContain('Dialog body');

    const dir = path.dirname(fileURLToPath(import.meta.url));
    const src = readFileSync(path.join(dir, 'ModalBackdrop.tsx'), 'utf8');
    expect(src).toMatch(/onPointerDown=\{onPointerDown\}/);
    expect(src).toMatch(/onPointerCancel=\{onPointerCancel\}/);
    expect(src).toMatch(/onClick=\{onClick\}/);
    expect(src).not.toMatch(/onMouseDown/);
    expect(src).toMatch(/window\.addEventListener\('keydown',\s*onKeyDown\)/);
  });
});
