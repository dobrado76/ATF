import { useEffect } from 'react';

const SCROLL_KEYS = new Set(['Home', 'End', 'PageUp', 'PageDown', 'ArrowUp', 'ArrowDown']);

function isEditableElement(el: Element | null): boolean {
  if (!el || !(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  if (el.closest('.cm-editor, [contenteditable="true"], [role="textbox"], [role="combobox"], [role="listbox"]')) {
    return true;
  }
  return false;
}

function findScrollableAncestor(start: Element | null): HTMLElement | null {
  let node: Element | null = start;
  while (node && node instanceof HTMLElement) {
    if (node.scrollHeight > node.clientHeight + 2) {
      const style = window.getComputedStyle(node);
      const oy = style.overflowY;
      if (oy === 'auto' || oy === 'scroll' || oy === 'overlay') {
        return node;
      }
    }
    node = node.parentElement;
  }
  return null;
}

/**
 * Global hover-target keyboard scrolling:
 * When the pointer hovers over any scrollable pane or list anywhere in the app
 * (chat, session log, sidebar, tables, wiki lists, modals) and focus is not in
 * an editable control, Home / End / PageUp / PageDown / ArrowUp / ArrowDown
 * scroll that hovered container without requiring a click first.
 */
export function useHoverScrollShortcuts(): void {
  useEffect(() => {
    const pointer = { x: -1, y: -1, hasMoved: false };

    const onPointerMove = (e: PointerEvent) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.hasMoved = true;
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (!SCROLL_KEYS.has(event.key)) return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if (isEditableElement(document.activeElement)) return;
      if (!pointer.hasMoved) return;

      const hovered = document.elementFromPoint(pointer.x, pointer.y);
      const container = findScrollableAncestor(hovered);
      if (!container) return;

      const step = 64;
      const page = Math.max(120, Math.round(container.clientHeight * 0.85));

      event.preventDefault();
      switch (event.key) {
        case 'Home':
          container.scrollTop = 0;
          break;
        case 'End':
          container.scrollTop = container.scrollHeight;
          break;
        case 'PageUp':
          container.scrollTop = Math.max(0, container.scrollTop - page);
          break;
        case 'PageDown':
          container.scrollTop = Math.min(container.scrollHeight, container.scrollTop + page);
          break;
        case 'ArrowUp':
          container.scrollTop = Math.max(0, container.scrollTop - step);
          break;
        case 'ArrowDown':
          container.scrollTop = Math.min(container.scrollHeight, container.scrollTop + step);
          break;
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);
}
