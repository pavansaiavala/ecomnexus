import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';

interface UseVirtualScrollOptions {
  itemHeight: number;
  overscan?: number;
  containerHeight?: number;
}

interface UseVirtualScrollResult<T> {
  virtualItems: { item: T; index: number; style: React.CSSProperties }[];
  totalHeight: number;
  scrollToIndex: (index: number) => void;
  containerRef: React.RefObject<HTMLDivElement | null>;
  onScroll: (e: React.UIEvent<HTMLDivElement>) => void;
}

export function useVirtualScroll<T>(
  items: T[],
  options: UseVirtualScrollOptions
): UseVirtualScrollResult<T> {
  const { itemHeight, overscan = 5, containerHeight = 400 } = options;
  
  const containerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);

  const { virtualItems, totalHeight, startIndex, endIndex } = useMemo(() => {
    const totalHeight = items.length * itemHeight;
    const startIndex = Math.max(0, Math.floor(scrollTop / itemHeight) - overscan);
    const visibleCount = Math.ceil(containerHeight / itemHeight);
    const endIndex = Math.min(items.length, startIndex + visibleCount + overscan * 2);

    const virtualItems = [];
    for (let i = startIndex; i < endIndex; i++) {
      virtualItems.push({
        item: items[i],
        index: i,
        style: {
          position: 'absolute',
          top: i * itemHeight,
          height: itemHeight,
          left: 0,
          right: 0,
        } as React.CSSProperties,
      });
    }

    return { virtualItems, totalHeight, startIndex, endIndex };
  }, [items, itemHeight, scrollTop, containerHeight, overscan]);

  const onScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
  }, []);

  const scrollToIndex = useCallback((index: number) => {
    if (containerRef.current) {
      containerRef.current.scrollTop = index * itemHeight;
    }
  }, [itemHeight]);

  return {
    virtualItems,
    totalHeight,
    scrollToIndex,
    containerRef,
    onScroll,
  };
}

// Hook for paginated virtual scroll (for large datasets with server-side pagination)
interface UsePaginatedVirtualScrollOptions extends UseVirtualScrollOptions {
  totalItems: number;
  pageSize: number;
  onLoadMore: (page: number) => Promise<void>;
  threshold?: number;
}

export function usePaginatedVirtualScroll<T>(
  items: T[],
  options: UsePaginatedVirtualScrollOptions
) {
  const { totalItems, pageSize, onLoadMore, threshold = 5 } = options;
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(items.length < totalItems);
  const loadedPagesRef = useRef<Set<number>>(new Set([0]));
  const isLoadingRef = useRef(false);

  const virtualScroll = useVirtualScroll(items, options);
  const { containerRef, virtualItems } = virtualScroll;
  const endIndex = virtualItems.length > 0 ? virtualItems[virtualItems.length - 1].index : 0;

  // Load more when approaching end
  useEffect(() => {
    if (isLoadingRef.current || !hasMore) return;

    const nextPage = Math.floor(items.length / pageSize);
    const itemsRemaining = totalItems - items.length;
    const shouldLoadMore = endIndex >= items.length - threshold && itemsRemaining > 0;

    if (shouldLoadMore && !loadedPagesRef.current.has(nextPage)) {
      isLoadingRef.current = true;
      setLoading(true);
      
      onLoadMore(nextPage).then(() => {
        loadedPagesRef.current.add(nextPage);
        setHasMore(items.length + pageSize < totalItems);
        setLoading(false);
        isLoadingRef.current = false;
      });
    }
  }, [endIndex, items.length, totalItems, pageSize, hasMore, onLoadMore, threshold]);

  const reset = useCallback(() => {
    loadedPagesRef.current = new Set([0]);
    setHasMore(true);
    setLoading(false);
    isLoadingRef.current = false;
  }, []);

  return {
    ...virtualScroll,
    loading,
    hasMore,
    reset,
  };
}

// Component for virtual list
interface VirtualListProps<T> {
  items: T[];
  renderItem: (item: T, index: number) => React.ReactNode;
  itemHeight: number;
  containerHeight?: number;
  overscan?: number;
  className?: string;
}

export function VirtualList<T>({
  items,
  renderItem,
  itemHeight,
  containerHeight = 400,
  overscan = 5,
  className,
}: VirtualListProps<T>) {
  const { virtualItems, totalHeight, containerRef, onScroll } = useVirtualScroll(items, {
    itemHeight,
    containerHeight,
    overscan,
  });

  return (
    <div
      ref={containerRef}
      onScroll={onScroll}
      style={{
        height: containerHeight,
        overflow: 'auto',
        position: 'relative',
      }}
      className={className}
    >
      <div style={{ height: totalHeight, position: 'relative' }}>
        {virtualItems.map(({ item, index, style }) => (
          <div key={index} style={style}>
            {renderItem(item, index)}
          </div>
        ))}
      </div>
    </div>
  );
}

export default useVirtualScroll;
