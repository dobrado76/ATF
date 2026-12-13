import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export interface VirtualRowsResult {
  scrollRef: (node: HTMLElement | null) => void;
  onScroll: () => void;
  startIndex: number;
  endIndex: number;
  topPad: number;
  bottomPad: number;
  totalHeight: number;
}

/**
 * Minimal fixed-height row virtualization. Renders only the visible window plus a
 * small overscan so tables of thousands of rows stay responsive without a dependency.
 */
export function useVirtualRows(
  rowCount: number,
  rowHeight: number,
  overscan = 8,
): VirtualRowsResult {
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(600);
  const nodeRef = useRef<HTMLElement | null>(null);

  const scrollRef = useCallback((node: HTMLElement | null) => {
    nodeRef.current = node;
    if (node) setViewportHeight(node.clientHeight || 600);
  }, []);

  const onScroll = useCallback(() => {
    const node = nodeRef.current;
    if (node) setScrollTop(node.scrollTop);
  }, []);

  useEffect(() => {
    const node = nodeRef.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setViewportHeight(node.clientHeight || 600));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return useMemo(() => {
    const totalHeight = rowCount * rowHeight;
    const first = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
    const visibleCount = Math.ceil(viewportHeight / rowHeight) + overscan * 2;
    const endIndex = Math.min(rowCount, first + visibleCount);
    const topPad = first * rowHeight;
    const bottomPad = Math.max(0, totalHeight - endIndex * rowHeight);
    return { scrollRef, onScroll, startIndex: first, endIndex, topPad, bottomPad, totalHeight };
  }, [rowCount, rowHeight, scrollTop, viewportHeight, overscan, scrollRef, onScroll]);
}
