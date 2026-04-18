import { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import api from '../services/api';

interface TopBarProps {
  title: string;
  subtitle?: string;
}

// Map API result type to sidebar view name
const TYPE_VIEW: Record<string, string> = {
  order: 'orders', orders: 'orders',
  customer: 'customers', customers: 'customers',
  product: 'products', products: 'products',
};

// Colours per result type group
const TYPE_COLOR: Record<string, { bg: string; color: string }> = {
  orders:    { bg: 'rgba(255,107,53,0.1)',  color: 'var(--orange)' },
  customers: { bg: 'rgba(59,130,246,0.1)',  color: 'var(--blue)' },
  products:  { bg: 'rgba(139,92,246,0.1)', color: 'var(--purple)' },
};

function normaliseType(raw: string): string {
  return TYPE_VIEW[raw?.toLowerCase()] ?? raw?.toLowerCase() ?? 'orders';
}

export default function TopBar({ title, subtitle }: TopBarProps) {
  const { user } = useAuth();
  const [searchValue, setSearchValue] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(-1);
  const searchRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const fullName = user ? `${user.first_name} ${user.last_name}`.trim() : 'User';
  const initials = fullName.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Reset highlight when results change
  useEffect(() => { setHighlightIdx(-1); }, [searchResults]);

  const debouncedSearch = useCallback(
    (() => {
      let timer: ReturnType<typeof setTimeout>;
      return (q: string) => {
        clearTimeout(timer);
        if (q.length < 2) { setSearchResults([]); setSearchOpen(false); return; }
        timer = setTimeout(async () => {
          setSearchLoading(true);
          try {
            const res = await api.search.query(q);
            setSearchResults(res.results || []);
            setSearchOpen(true);
          } catch { setSearchResults([]); }
          finally { setSearchLoading(false); }
        }, 300);
      };
    })(),
    []
  );

  // Navigate to a result
  const navigateToResult = useCallback((r: any) => {
    const view = normaliseType(r.type);
    window.dispatchEvent(new CustomEvent('navigate', {
      detail: { view, search: r.display || r.label || r.id }
    }));
    setSearchOpen(false);
    setSearchValue('');
    setSearchResults([]);
    setHighlightIdx(-1);
  }, []);

  // Group results by normalised type
  const grouped = searchResults.reduce<Record<string, any[]>>((acc, r) => {
    const key = normaliseType(r.type);
    acc[key] = acc[key] || [];
    acc[key].push(r);
    return acc;
  }, {});

  // Flat list for keyboard navigation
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
      setHighlightIdx(i => Math.min(i + 1, flatResults.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx(i => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = highlightIdx >= 0 ? flatResults[highlightIdx] : flatResults[0];
      if (target) navigateToResult(target);
    }
  };

  // Build flat index counter across groups for highlight matching
  let flatIdx = 0;

  return (
    <header
      className="flex items-center flex-shrink-0 sticky top-0 z-10"
      style={{
        height: '60px',
        background: 'var(--cream)',
        gap: '16px',
        padding: '0 28px',
        borderBottom: '1px solid var(--cream3)'
      }}
    >
      {/* Title */}
      <div className="flex-shrink-0">
        <h1 style={{ fontSize: '20px', fontWeight: 700, letterSpacing: '-0.4px', color: 'var(--text-primary)' }}>
          {title}
        </h1>
        {subtitle && (
          <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>{subtitle}</p>
        )}
      </div>

      {/* Search */}
      <div
        ref={searchRef}
        className="relative"
        style={{ flex: 1, maxWidth: '420px', marginLeft: 'auto', position: 'relative' }}
      >
        {/* Search/loading icon */}
        {searchLoading ? (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
            style={{ position: 'absolute', left: '13px', top: '50%', transform: 'translateY(-50%)', width: '14px', height: '14px', color: 'var(--orange)', zIndex: 1, animation: 'spin 0.8s linear infinite' }}>
            <circle cx="12" cy="12" r="10" strokeOpacity="0.25"/><path d="M12 2a10 10 0 0 1 10 10" stroke="var(--orange)"/>
          </svg>
        ) : (
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"
            style={{ position: 'absolute', left: '13px', top: '50%', transform: 'translateY(-50%)', width: '14px', height: '14px', color: 'var(--text-muted)', zIndex: 1 }}>
            <circle cx="9" cy="9" r="5"/><path d="m15 15-3-3"/>
          </svg>
        )}
        <input
          ref={inputRef}
          type="text"
          placeholder="Search orders, SKUs, customers..."
          value={searchValue}
          onChange={(e) => {
            setSearchValue(e.target.value);
            debouncedSearch(e.target.value);
          }}
          onKeyDown={handleKeyDown}
          style={{
            width: '100%',
            background: 'var(--cream2)',
            border: '1px solid var(--cream3)',
            borderRadius: '22px',
            padding: '8px 16px 8px 38px',
            fontSize: '13px',
            fontFamily: 'var(--font)',
            color: 'var(--text-primary)',
            outline: 'none',
            transition: 'all 0.15s'
          }}
          onFocus={(e) => {
            e.target.style.background = '#fff';
            e.target.style.borderColor = 'rgba(0,0,0,0.15)';
            e.target.style.boxShadow = '0 0 0 3px rgba(255,107,53,0.08)';
            if (searchResults.length > 0) setSearchOpen(true);
          }}
          onBlur={(e) => {
            e.target.style.background = 'var(--cream2)';
            e.target.style.borderColor = 'var(--cream3)';
            e.target.style.boxShadow = 'none';
          }}
        />

        {/* Results dropdown — grouped by type */}
        {searchOpen && searchResults.length > 0 && (
          <div style={{
            position: 'absolute', top: 'calc(100% + 6px)', left: 0, right: 0,
            background: '#fff', border: '1px solid var(--card-border)',
            borderRadius: '12px', boxShadow: '0 8px 32px rgba(0,0,0,0.12)',
            zIndex: 100, maxHeight: '380px', overflowY: 'auto',
          }}>
            {Object.entries(grouped).map(([groupType, items], gi) => {
              const tc = TYPE_COLOR[groupType] || { bg: 'var(--cream2)', color: 'var(--text-muted)' };
              return (
                <div key={groupType}>
                  {/* Group header */}
                  <div style={{
                    padding: '8px 14px 4px',
                    fontSize: '10px', fontWeight: 700, textTransform: 'uppercase',
                    letterSpacing: '0.08em', color: 'var(--text-muted)',
                    borderTop: gi > 0 ? '1px solid rgba(0,0,0,0.05)' : 'none',
                    background: 'rgba(0,0,0,0.015)',
                  }}>
                    {groupType}
                  </div>
                  {items.map((r) => {
                    const thisIdx = flatIdx++;
                    const isHighlighted = thisIdx === highlightIdx;
                    return (
                      <div
                        key={r.id ?? thisIdx}
                        onMouseDown={(e) => { e.preventDefault(); navigateToResult(r); }}
                        onMouseEnter={() => setHighlightIdx(thisIdx)}
                        style={{
                          display: 'flex', alignItems: 'center', gap: '10px',
                          padding: '9px 14px', cursor: 'pointer',
                          background: isHighlighted ? 'var(--cream)' : 'transparent',
                          borderBottom: '1px solid rgba(0,0,0,0.03)',
                        }}
                      >
                        {/* Type pill */}
                        <span style={{
                          fontSize: '9px', fontFamily: 'var(--mono)', fontWeight: 700,
                          padding: '2px 6px', borderRadius: '4px', flexShrink: 0,
                          background: tc.bg, color: tc.color, textTransform: 'uppercase',
                        }}>{groupType.slice(0, 3)}</span>
                        {/* Primary text */}
                        <span style={{ fontSize: '13px', color: 'var(--text-primary)', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {r.display || r.label || r.name || '—'}
                        </span>
                        {/* Secondary text */}
                        <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--mono)', flexShrink: 0 }}>
                          {r.secondary || r.order_number || r.number || r.sku || r.phone || r.id}
                        </span>
                      </div>
                    );
                  })}
                </div>
              );
            })}
            <div style={{ padding: '8px 14px', fontSize: '11px', color: 'var(--text-muted)', borderTop: '1px solid rgba(0,0,0,0.05)', textAlign: 'center' }}>
              ↑↓ navigate · Enter to open · Esc to close
            </div>
          </div>
        )}

        {/* No results */}
        {searchOpen && searchResults.length === 0 && !searchLoading && searchValue.length >= 2 && (
          <div style={{
            position: 'absolute', top: 'calc(100% + 6px)', left: 0, right: 0,
            background: '#fff', border: '1px solid var(--card-border)',
            borderRadius: '12px', padding: '20px', textAlign: 'center',
            fontSize: '13px', color: 'var(--text-muted)', zIndex: 100,
            boxShadow: '0 8px 32px rgba(0,0,0,0.12)',
          }}>
            No results for "{searchValue}"
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="flex items-center" style={{ gap: '8px' }}>
        {/* Notifications */}
        <button
          className="flex items-center justify-center cursor-pointer transition-all"
          style={{
            width: '36px', height: '36px', borderRadius: '10px',
            color: 'var(--text-secondary)', background: 'var(--cream2)',
            border: '1px solid var(--cream3)', position: 'relative'
          }}
          onMouseEnter={(e) => { e.currentTarget.style.background = '#fff'; e.currentTarget.style.borderColor = 'rgba(0,0,0,0.12)'; }}
          onMouseLeave={(e) => { e.currentTarget.style.background = 'var(--cream2)'; e.currentTarget.style.borderColor = 'var(--cream3)'; }}
        >
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '16px', height: '16px' }}>
            <path d="M10 2a6 6 0 016 6c0 3.5 1.5 5 2 6H2c.5-1 2-2.5 2-6a6 6 0 016-6z"/>
            <path d="M8 16a2 2 0 004 0"/>
          </svg>
          <span style={{ position: 'absolute', top: '7px', right: '7px', width: '7px', height: '7px', background: 'var(--red)', borderRadius: '50%', border: '1.5px solid var(--cream)' }} />
        </button>

        {/* Settings */}
        <button
          className="flex items-center justify-center cursor-pointer transition-all"
          style={{
            width: '36px', height: '36px', borderRadius: '10px',
            color: 'var(--text-secondary)', background: 'var(--cream2)',
            border: '1px solid var(--cream3)'
          }}
          onMouseEnter={(e) => { e.currentTarget.style.background = '#fff'; e.currentTarget.style.borderColor = 'rgba(0,0,0,0.12)'; }}
          onMouseLeave={(e) => { e.currentTarget.style.background = 'var(--cream2)'; e.currentTarget.style.borderColor = 'var(--cream3)'; }}
        >
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '16px', height: '16px' }}>
            <circle cx="10" cy="10" r="3"/>
            <path d="M10 3v2M10 15v2M3 10h2M15 10h2M4.93 4.93l1.41 1.41M13.66 13.66l1.41 1.41"/>
          </svg>
        </button>

        {/* User Chip */}
        <div
          className="flex items-center gap-2 cursor-pointer transition-all"
          style={{ background: '#fff', border: '1px solid var(--cream3)', borderRadius: '22px', padding: '5px 12px 5px 6px' }}
          onMouseEnter={(e) => { e.currentTarget.style.borderColor = 'rgba(0,0,0,0.15)'; e.currentTarget.style.boxShadow = 'var(--shadow)'; }}
          onMouseLeave={(e) => { e.currentTarget.style.borderColor = 'var(--cream3)'; e.currentTarget.style.boxShadow = 'none'; }}
        >
          <div
            className="flex items-center justify-center"
            style={{ width: '26px', height: '26px', borderRadius: '50%', background: 'linear-gradient(135deg, #ff6b35 0%, #f59e0b 100%)', fontSize: '10px', fontWeight: 700, color: 'white' }}
          >
            {initials}
          </div>
          <div className="hidden md:block">
            <div style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-primary)' }}>{fullName}</div>
            <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{user?.role?.replace(/_/g, ' ') || 'Owner'}</div>
          </div>
          <svg width="12" height="12" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ marginLeft: '2px', color: 'var(--text-muted)' }}>
            <path d="M4 8l6 6 6-6"/>
          </svg>
        </div>
      </div>
    </header>
  );
}
