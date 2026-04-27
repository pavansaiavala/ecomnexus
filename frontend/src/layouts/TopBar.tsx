import { useState, useEffect, useRef, useCallback } from 'react';
import { Menu, Bell, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import api from '../services/api';

interface TopBarProps {
  title: string;
  subtitle?: string;
  onMenuClick?: () => void;
}

function timeAgo(date: string): string {
  const s = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d ago`;
  return new Date(date).toLocaleDateString('en-IN');
}

// Map API result type to sidebar view name
const TYPE_VIEW: Record<string, string> = {
  order: 'orders', orders: 'orders',
  customer: 'customers', customers: 'customers',
  product: 'products', products: 'products',
  invoice: 'finance', invoices: 'finance', payment: 'finance', payments: 'finance',
  vendor: 'vendors', vendors: 'vendors',
  ticket: 'tickets', tickets: 'tickets',
  inventory: 'inventory', stock: 'inventory',
  warehouse: 'warehouse',
  return: 'returns', returns: 'returns',
  shipment: 'logistics', shipments: 'logistics',
};

// Colors per result type group
const TYPE_COLOR: Record<string, { bg: string; color: string }> = {
  orders: { bg: 'var(--accent-light)', color: 'var(--accent-dark)' },
  customers: { bg: 'var(--blue-light)', color: 'var(--blue-dark)' },
  products: { bg: 'var(--green-light)', color: 'var(--green-dark)' },
};

function normaliseType(raw: string): string {
  return TYPE_VIEW[raw?.toLowerCase()] ?? raw?.toLowerCase() ?? 'orders';
}

interface Notification {
  id: string;
  message: string;
  created_at: string;
  is_read: boolean;
  notification_type?: string;
}

export default function TopBar({ title, subtitle, onMenuClick }: TopBarProps) {
  const { user, logout } = useAuth();
  const [searchValue, setSearchValue] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(-1);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Notification bell state
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const notifRef = useRef<HTMLDivElement>(null);

  const fullName = user ? `${user.first_name} ${user.last_name}`.trim() : 'User';
  const initials = fullName
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
  const roleLabel = user?.role?.replace(/_/g, ' ') || 'Owner';

  // Close popovers on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Fetch unread notifications on mount (when user logged in)
  useEffect(() => {
    if (!user) return;
    const fetchNotifs = async () => {
      try {
        const res = await api.notifications.list({ is_read: false, page_size: 10 });
        const results: Notification[] = res.results ?? res ?? [];
        setNotifications(results);
        setUnreadCount(results.filter((n: Notification) => !n.is_read).length || (res.count ?? results.length));
      } catch {
        /* silently fail */
      }
    };
    fetchNotifs();
  }, [user]);

  const handleMarkAllRead = async () => {
    try {
      await api.notifications.markAllRead();
      setUnreadCount(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    } catch {
      /* silently fail */
    }
  };

  useEffect(() => {
    setHighlightIdx(-1);
  }, [searchResults]);

  const debouncedSearch = useCallback(
    (() => {
      let timer: ReturnType<typeof setTimeout>;
      return (q: string) => {
        clearTimeout(timer);
        if (q.length < 2) {
          setSearchResults([]);
          setSearchOpen(false);
          return;
        }
        timer = setTimeout(async () => {
          setSearchLoading(true);
          try {
            const res = await api.search.query(q);
            setSearchResults(res.results || []);
            setSearchOpen(true);
          } catch {
            setSearchResults([]);
          } finally {
            setSearchLoading(false);
          }
        }, 300);
      };
    })(),
    []
  );

  const navigateToResult = useCallback((r: any) => {
    const view = normaliseType(r.type);
    window.dispatchEvent(
      new CustomEvent('navigate', {
        detail: { view, search: r.display || r.label || r.id },
      })
    );
    setSearchOpen(false);
    setSearchValue('');
    setSearchResults([]);
    setHighlightIdx(-1);
  }, []);

  const grouped = searchResults.reduce<Record<string, any[]>>((acc, r) => {
    const key = normaliseType(r.type);
    acc[key] = acc[key] || [];
    acc[key].push(r);
    return acc;
  }, {});

  const flatResults = searchResults;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setSearchOpen(false);
      setSearchValue('');
      setSearchResults([]);
      setHighlightIdx(-1);
      return;
    }
    if (!searchOpen || flatResults.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIdx((i) => Math.min(i + 1, flatResults.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = highlightIdx >= 0 ? flatResults[highlightIdx] : flatResults[0];
      if (target) navigateToResult(target);
    }
  };

  let flatIdx = 0;

  return (
    <header className="nx-topbar">
      {/* Hamburger — hidden on desktop via CSS */}
      <button
        type="button"
        className="nx-topbar-hamburger icon-btn"
        onClick={onMenuClick}
        aria-label="Open menu"
      >
        <Menu size={18} />
      </button>

      {/* Title */}
      <div className="nx-topbar-title-wrap">
        <span className="nx-topbar-title">{title}</span>
        {subtitle && <span className="nx-topbar-sub">{subtitle}</span>}
      </div>

      {/* Search */}
      <div ref={searchRef} className="nx-search-wrap">
        <span className="nx-search-icon">
          {searchLoading ? (
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="animate-spin nx-icon-sm">
              <circle cx="10" cy="10" r="8" strokeOpacity="0.25" />
              <path d="M10 2a8 8 0 018 8" />
            </svg>
          ) : (
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className="nx-icon-sm">
              <circle cx="9" cy="9" r="5" />
              <path d="m15 15-3-3" />
            </svg>
          )}
        </span>
        <input
          ref={inputRef}
          type="text"
          placeholder="Search orders, SKUs, customers…"
          value={searchValue}
          onChange={(e) => {
            setSearchValue(e.target.value);
            debouncedSearch(e.target.value);
          }}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            if (searchResults.length > 0) setSearchOpen(true);
          }}
          className="nx-search-input"
        />
        <span className="nx-search-kbd">⌘K</span>

        {/* Results dropdown */}
        {searchOpen && searchResults.length > 0 && (
          <div className="nx-dropdown nx-dropdown-search">
            {Object.entries(grouped).map(([groupType, items], gi) => {
              const tc = TYPE_COLOR[groupType] || { bg: 'var(--bg-secondary)', color: 'var(--text-muted)' };
              return (
                <div key={groupType}>
                  <div className="nx-dropdown-group-label">
                    {groupType}
                  </div>
                  {items.map((r) => {
                    const thisIdx = flatIdx++;
                    const isHighlighted = thisIdx === highlightIdx;
                    return (
                      <div
                        key={r.id ?? thisIdx}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          navigateToResult(r);
                        }}
                        onMouseEnter={() => setHighlightIdx(thisIdx)}
                        className={`nx-dropdown-item${isHighlighted ? ' highlighted' : ''}`}
                      >
                        <span className="nx-type-tag" style={{ background: tc.bg, color: tc.color }}>
                          {groupType.slice(0, 3)}
                        </span>
                        <span className="nx-search-result-label">
                          {r.display || r.label || r.name || '—'}
                        </span>
                        <span className="nx-search-result-meta">
                          {r.secondary || r.order_number || r.number || r.sku || r.phone || r.id}
                        </span>
                      </div>
                    );
                  })}
                </div>
              );
            })}
            <div className="nx-dropdown-footer">
              ↑↓ navigate · Enter to open · Esc to close
            </div>
          </div>
        )}

        {searchOpen && searchResults.length === 0 && !searchLoading && searchValue.length >= 2 && (
          <div className="nx-dropdown nx-dropdown-search-empty">
            No results for "{searchValue}"
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="nx-topbar-actions">
        {/* Notification Bell */}
        <div ref={notifRef} className="nx-dropdown-wrap">
          <button
            className="icon-btn nx-dropdown-wrap"
            type="button"
            aria-label="Notifications"
            onClick={() => setNotifOpen((v) => !v)}
          >
            <Bell size={17} />
            {unreadCount > 0 && (
              <span className="nx-notif-count">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          {/* Notifications dropdown */}
          {notifOpen && (
            <div className="nx-dropdown nx-notif-panel">
              <div className="nx-dropdown-head">
                <span className="nx-dropdown-head-title">
                  Notifications
                  {unreadCount > 0 && (
                    <span className="badge badge-accent nx-badge-inline">
                      {unreadCount} unread
                    </span>
                  )}
                </span>
                <div className="nx-notif-actions">
                  {unreadCount > 0 && (
                    <button type="button" onClick={handleMarkAllRead} className="nx-link">
                      Mark all read
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="icon-btn nx-icon-btn-sm"
                    aria-label="Close notifications"
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>

              <div className="nx-notif-list">
                {notifications.length === 0 ? (
                  <div className="nx-empty">
                    <Bell size={24} className="nx-empty-icon" />
                    No new notifications
                  </div>
                ) : (
                  notifications.map((n) => (
                    <div key={n.id} className={`nx-notif-item${!n.is_read ? ' unread' : ''}`}>
                      <div className={`nx-notif-dot ${n.is_read ? 'read' : 'unread'}`} />
                      <div className="nx-notif-content">
                        <div className="nx-notif-msg">{n.message}</div>
                        <div className="nx-notif-time">{timeAgo(n.created_at)}</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* User chip / menu */}
        <div ref={userMenuRef} className="nx-dropdown-wrap">
          <button type="button" onClick={() => setUserMenuOpen((v) => !v)} className="nx-user-chip">
            <div className="nx-user-avatar">{initials}</div>
            <div className="nx-user-chip-text">
              <div className="nx-user-name">{fullName}</div>
              <div className="nx-user-role">{roleLabel}</div>
            </div>
            <svg width="12" height="12" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className="nx-chevron-icon">
              <path d="M4 8l6 6 6-6" />
            </svg>
          </button>

          {userMenuOpen && (
            <div className="nx-dropdown nx-user-menu">
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  window.dispatchEvent(new CustomEvent('navigate', { detail: { view: 'settings' } }));
                }}
                className="nx-user-menu-item"
              >
                Settings
              </button>
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  window.dispatchEvent(new CustomEvent('navigate', { detail: { view: 'users' } }));
                }}
                className="nx-user-menu-item"
              >
                Team &amp; Roles
              </button>
              <div className="nx-user-menu-divider" />
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  logout();
                }}
                className="nx-user-menu-item danger"
              >
                Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
