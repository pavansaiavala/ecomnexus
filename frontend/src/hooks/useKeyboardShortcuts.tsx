import React, { useEffect, useCallback, useRef } from 'react';

export type ShortcutHandler = (e: KeyboardEvent) => void;

export interface ShortcutConfig {
  key: string;
  ctrl?: boolean;
  alt?: boolean;
  shift?: boolean;
  meta?: boolean;
  handler: ShortcutHandler;
  description?: string;
}

export function useKeyboardShortcuts(shortcuts: ShortcutConfig[]) {
  const shortcutsRef = useRef(shortcuts);
  shortcutsRef.current = shortcuts;

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    // Don't trigger shortcuts when typing in input fields
    const target = e.target as HTMLElement;
    if (
      target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.isContentEditable
    ) {
      // Allow Escape key even in inputs
      if (e.key !== 'Escape') return;
    }

    for (const shortcut of shortcutsRef.current) {
      const keyMatch = e.key.toLowerCase() === shortcut.key.toLowerCase();
      const ctrlMatch = !!shortcut.ctrl === e.ctrlKey;
      const altMatch = !!shortcut.alt === e.altKey;
      const shiftMatch = !!shortcut.shift === e.shiftKey;
      const metaMatch = !!shortcut.meta === e.metaKey;

      if (keyMatch && ctrlMatch && altMatch && shiftMatch && metaMatch) {
        e.preventDefault();
        shortcut.handler(e);
        return;
      }
    }
  }, []);

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);
}

// Predefined shortcuts for common actions
export const createCommonShortcuts = (actions: {
  onSearch?: () => void;
  onNew?: () => void;
  onSave?: () => void;
  onCancel?: () => void;
  onClose?: () => void;
  onRefresh?: () => void;
  onHelp?: () => void;
}): ShortcutConfig[] => [
  {
    key: 'k',
    ctrl: true,
    description: 'Open search',
    handler: () => actions.onSearch?.(),
  },
  {
    key: 'n',
    ctrl: true,
    description: 'Create new',
    handler: () => actions.onNew?.(),
  },
  {
    key: 's',
    ctrl: true,
    description: 'Save',
    handler: () => actions.onSave?.(),
  },
  {
    key: 'r',
    ctrl: true,
    description: 'Refresh',
    handler: () => actions.onRefresh?.(),
  },
  {
    key: 'Escape',
    description: 'Close/Cancel',
    handler: () => actions.onClose?.() || actions.onCancel?.(),
  },
  {
    key: '?',
    shift: true,
    description: 'Show help',
    handler: () => actions.onHelp?.(),
  },
];

// Hook for navigation shortcuts
export function useNavigationShortcuts(navigation: {
  onGoToOrders?: () => void;
  onGoToInventory?: () => void;
  onGoToCustomers?: () => void;
  onGoToDashboard?: () => void;
}) {
  useKeyboardShortcuts([
    {
      key: '1',
      alt: true,
      description: 'Go to Dashboard',
      handler: () => navigation.onGoToDashboard?.(),
    },
    {
      key: '2',
      alt: true,
      description: 'Go to Orders',
      handler: () => navigation.onGoToOrders?.(),
    },
    {
      key: '3',
      alt: true,
      description: 'Go to Inventory',
      handler: () => navigation.onGoToInventory?.(),
    },
    {
      key: '4',
      alt: true,
      description: 'Go to Customers',
      handler: () => navigation.onGoToCustomers?.(),
    },
  ]);
}

// Hook for table/list shortcuts
export function useTableShortcuts(actions: {
  onSelectAll?: () => void;
  onDelete?: () => void;
  onExport?: () => void;
  onNextPage?: () => void;
  onPrevPage?: () => void;
}) {
  useKeyboardShortcuts([
    {
      key: 'a',
      ctrl: true,
      description: 'Select all',
      handler: () => actions.onSelectAll?.(),
    },
    {
      key: 'Delete',
      description: 'Delete selected',
      handler: () => actions.onDelete?.(),
    },
    {
      key: 'e',
      ctrl: true,
      description: 'Export',
      handler: () => actions.onExport?.(),
    },
    {
      key: 'ArrowRight',
      description: 'Next page',
      handler: () => actions.onNextPage?.(),
    },
    {
      key: 'ArrowLeft',
      description: 'Previous page',
      handler: () => actions.onPrevPage?.(),
    },
  ]);
}

// Component to show keyboard shortcuts help
export const KeyboardShortcutsHelp: React.FC<{ shortcuts: ShortcutConfig[] }> = ({ shortcuts }) => {
  return (
    <div style={{
      background: 'var(--bg)',
      borderRadius: '12px',
      padding: '24px',
      maxWidth: '400px',
    }}>
      <h3 style={{
        fontSize: '16px',
        fontWeight: 700,
        marginBottom: '16px',
        color: 'var(--text-primary)',
      }}>
        Keyboard Shortcuts
      </h3>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {shortcuts.map((shortcut, idx) => (
          <div key={idx} style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}>
            <span style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>
              {shortcut.description || shortcut.key}
            </span>
            <kbd style={{
              padding: '4px 8px',
              background: 'var(--cream2)',
              borderRadius: '4px',
              fontSize: '12px',
              fontFamily: 'monospace',
              color: 'var(--text-primary)',
            }}>
              {[
                shortcut.ctrl && 'Ctrl',
                shortcut.alt && 'Alt',
                shortcut.shift && 'Shift',
                shortcut.meta && '⌘',
                shortcut.key,
              ].filter(Boolean).join('+')}
            </kbd>
          </div>
        ))}
      </div>
    </div>
  );
};

export default useKeyboardShortcuts;
