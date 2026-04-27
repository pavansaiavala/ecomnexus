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

// Colors per result type group (no orange)
const TYPE_COLOR: Record<string, { bg: string; color: string }> = {
  orders: { bg: 'var(--purple-light)', color: 'var(--purple-dark)' },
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
        style={{ display: 'flex', flexShrink: 0 }}
      >
        <Menu size={18} />
      </button>

      {/* Title */}
      <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px', flexShrink: 0 }}>
        <span className="nx-topbar-title">{title}</span>
        {subtitle && <span className="nx-topbar-sub">{subtitle}</span>}
      </div>

      {/* Search */}
      <div ref={searchRef} className="nx-topbar-search">
        {searchLoading ? (
          <svg
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            style={{ color: 'var(--purple)', animation: 'spin 0.8s linear infinite' }}
          >
            <circle cx="10" cy="10" r="8" strokeOpacity="0.25" />
            <path d="M10 2a8 8 0 018 8" />
          </svg>
        ) : (
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5">
            <circle cx="9" cy="9" r="5" />
            <path d="m15 15-3-3" />
          </svg>
        )}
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
          style={{
            width: '100%',
            background: 'var(--bg-secondary)',
            border: '1px solid var(--border)',
            borderRadius: '24px',
            padding: '9px 44px 9px 38px',
            fontSize: '13.5px',
            fontFamily: 'var(--font)',
            color: 'var(--text-primary)',
            outline: 'none',
            transition: 'all var(--transition-fast)',
          }}
        />
        <span
          style={{
            position: 'absolute',
            right: '10px',
            top: '50%',
            transform: 'translateY(-50%)',
            fontSize: '10.5px',
            color: 'var(--text-muted)',
            background: 'var(--bg)',
            border: '1px solid var(--border)',
            borderRadius: '5px',
            padding: '2px 6px',
            fontFamily: 'var(--mono)',
            pointerEvents: 'none',
          }}
        >
          ⌘K
        </span>

        {/* Results dropdown */}
        {searchOpen && searchResults.length > 0 && (
          <div
            style={{
              position: 'absolute',
              top: 'calc(100% + 6px)',
              left: 0,
              right: 0,
              background: 'var(--bg)',
              border: '1px solid var(--border)',
              borderRadius: '12px',
              boxShadow: 'var(--shadow-lg)',
              zIndex: 100,
              maxHeight: '380px',
              overflowY: 'auto',
            }}
          >
            {Object.entries(grouped).map(([groupType, items], gi) => {
              const tc = TYPE_COLOR[groupType] || { bg: 'var(--bg-secondary)', color: 'var(--text-muted)' };
              return (
                <div key={groupType}>
                  <div
                    style={{
                      padding: '8px 14px 4px',
                      fontSize: '10px',
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: '0.08em',
                      color: 'var(--text-muted)',
                      borderTop: gi > 0 ? '1px solid var(--border-light)' : 'none',
                      background: 'var(--bg-secondary)',
                    }}
                  >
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
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          padding: '9px 14px',
                          cursor: 'pointer',
                          background: isHighlighted ? 'var(--bg-secondary)' : 'transparent',
                          borderBottom: '1px solid var(--border-light)',
                        }}
                      >
                        <span
                          style={{
                            fontSize: '9px',
                            fontFamily: 'var(--mono)',
                            fontWeight: 700,
                            padding: '2px 6px',
                            borderRadius: '4px',
                            flexShrink: 0,
                            background: tc.bg,
                            color: tc.color,
                            textTransform: 'uppercase',
                          }}
                        >
                          {groupType.slice(0, 3)}
                        </span>
                        <span
                          style={{
                            fontSize: '13px',
                            color: 'var(--text-primary)',
                            flex: 1,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {r.display || r.label || r.name || '—'}
                        </span>
                        <span
                          style={{
                            fontSize: '11px',
                            color: 'var(--text-muted)',
                            fontFamily: 'var(--mono)',
                            flexShrink: 0,
                          }}
                        >
                          {r.secondary || r.order_number || r.number || r.sku || r.phone || r.id}
                        </span>
                      </div>
                    );
                  })}
                </div>
              );
            })}
            <div
              style={{
                padding: '8px 14px',
                fontSize: '11px',
                color: 'var(--text-muted)',
                borderTop: '1px solid var(--border-light)',
                textAlign: 'center',
              }}
            >
              ↑↓ navigate · Enter to open · Esc to close
            </div>
          </div>
        )}

        {searchOpen && searchResults.length === 0 && !searchLoading && searchValue.length >= 2 && (
          <div
            style={{
              position: 'absolute',
              top: 'calc(100% + 6px)',
              left: 0,
              right: 0,
              background: 'var(--bg)',
              border: '1px solid var(--border)',
              borderRadius: '12px',
              padding: '20px',
              textAlign: 'center',
              fontSize: '13px',
              color: 'var(--text-muted)',
              zIndex: 100,
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            No results for "{searchValue}"
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="nx-topbar-actions">
        {/* Notification Bell */}
        <div ref={notifRef} style={{ position: 'relative' }}>
          <button
            className="icon-btn"
            type="button"
            aria-label="Notifications"
            style={{ position: 'relative' }}
            onClick={() => setNotifOpen((v) => !v)}
          >
            <Bell size={17} />
            {unreadCount > 0 && (
              <span
                style={{
                  position: 'absolute',
                  top: '5px',
                  right: '5px',
                  minWidth: '16px',
                  height: '16px',
                  background: 'var(--red)',
                  borderRadius: '8px',
                  border: '2px solid var(--bg)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '9px',
                  fontWeight: 700,
                  color: '#fff',
                  padding: '0 3px',
                  lineHeight: 1,
                }}
              >
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          {/* Notifications dropdown */}
          {notifOpen && (
            <div
              style={{
                position: 'absolute',
                top: 'calc(100% + 8px)',
                right: 0,
                width: '340px',
                background: 'var(--bg)',
                border: '1px solid var(--border)',
                borderRadius: '12px',
                boxShadow: 'var(--shadow-lg)',
                zIndex: 500,
                overflow: 'hidden',
              }}
            >
              {/* Header */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '12px 14px',
                  borderBottom: '1px solid var(--border-light)',
                }}
              >
                <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>
                  Notifications
                  {unreadCount > 0 && (
                    <span
                      style={{
                        marginLeft: '8px',
                        fontSize: '10px',
                        fontWeight: 700,
                        padding: '2px 7px',
                        borderRadius: '10px',
                        background: 'var(--red-light)',
                        color: 'var(--red-dark)',
                      }}
                    >
                      {unreadCount} unread
                    </span>
                  )}
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={handleMarkAllRead}
                      style={{
                        fontSize: '11px',
                        fontWeight: 600,
                        color: 'var(--purple)',
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        padding: '2px 4px',
                        fontFamily: 'var(--font)',
                      }}
                    >
                      Mark all read
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    style={{
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: 'var(--text-muted)',
                      display: 'flex',
                      alignItems: 'center',
                      padding: '2px',
                    }}
                    aria-label="Close notifications"
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>

              {/* Notification list */}
              <div style={{ maxHeight: '340px', overflowY: 'auto' }}>
                {notifications.length === 0 ? (
                  <div
                    style={{
                      padding: '32px 16px',
                      textAlign: 'center',
                      fontSize: '13px',
                      color: 'var(--text-muted)',
                    }}
                  >
                    <Bell size={24} style={{ margin: '0 auto 8px', display: 'block', opacity: 0.4 }} />
                    No new notifications
                  </div>
                ) : (
                  notifications.map((n) => (
                    <div
                      key={n.id}
                      style={{
                        display: 'flex',
                        gap: '10px',
                        padding: '11px 14px',
                        borderBottom: '1px solid var(--border-light)',
                        background: n.is_read ? 'transparent' : 'var(--purple-soft)',
                        transition: 'background var(--transition-fast)',
                      }}
                    >
                      <div
                        style={{
                          width: '7px',
                          height: '7px',
                          borderRadius: '50%',
                          background: n.is_read ? 'var(--text-muted)' : 'var(--purple)',
                          flexShrink: 0,
                          marginTop: '5px',
                        }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: '12.5px',
                            color: 'var(--text-primary)',
                            lineHeight: 1.4,
                            marginBottom: '3px',
                          }}
                        >
                          {n.message}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          {timeAgo(n.created_at)}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* User chip / menu */}
        <div ref={userMenuRef} style={{ position: 'relative' }}>
          <button
            type="button"
            onClick={() => setUserMenuOpen((v) => !v)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              background: 'var(--bg)',
              border: '1px solid var(--border)',
              borderRadius: '24px',
              padding: '4px 12px 4px 4px',
              cursor: 'pointer',
              transition: 'all var(--transition-fast)',
              fontFamily: 'var(--font)',
            }}
          >
            <div
              style={{
                width: '26px',
                height: '26px',
                borderRadius: '50%',
                background: 'var(--grad-sun-veggie)',
                color: '#fff',
                fontSize: '10px',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {initials}
            </div>
            <div style={{ textAlign: 'left', lineHeight: 1.2 }}>
              <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>{fullName}</div>
              <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'capitalize' }}>
                {roleLabel}
              </div>
            </div>
            <svg
              width="12"
              height="12"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              style={{ color: 'var(--text-muted)', marginLeft: '2px' }}
            >
              <path d="M4 8l6 6 6-6" />
            </svg>
          </button>

          {userMenuOpen && (
            <div
              style={{
                position: 'absolute',
                right: 0,
                top: 'calc(100% + 6px)',
                minWidth: '200px',
                background: 'var(--bg)',
                border: '1px solid var(--border)',
                borderRadius: '12px',
                boxShadow: 'var(--shadow-lg)',
                zIndex: 100,
                overflow: 'hidden',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  window.dispatchEvent(new CustomEvent('navigate', { detail: { view: 'settings' } }));
                }}
                className="nx-nav-item"
                style={{ borderRadius: 0 }}
              >
                Settings
              </button>
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  window.dispatchEvent(new CustomEvent('navigate', { detail: { view: 'users' } }));
                }}
                className="nx-nav-item"
                style={{ borderRadius: 0 }}
              >
                Team & Roles
              </button>
              <div style={{ borderTop: '1px solid var(--border-light)' }} />
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  logout();
                }}
                className="nx-nav-item"
                style={{ borderRadius: 0, color: 'var(--red-dark)' }}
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
