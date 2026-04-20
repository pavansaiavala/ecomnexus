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

// Colors per result type group
const TYPE_COLOR: Record<string, { bg: string; color: string }> = {
  orders: { bg: 'var(--purple-light)', color: 'var(--purple)' },
  customers: { bg: 'var(--blue-light)', color: 'var(--blue)' },
  products: { bg: 'var(--green-light)', color: 'var(--green)' },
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
        height: 'var(--topbar-height)',
        background: 'var(--bg)',
        gap: '16px',
        padding: '0 28px',
        borderBottom: '1px solid var(--border-light)',
      }}
    >
      {/* Breadcrumb */}
      <div className="breadcrumb flex-shrink-0">
        Nexus <span style={{ color: 'var(--text-muted)' }}>/</span>{' '}
        <span className="breadcrumb-current">{title}</span>
      </div>

      {/* Search */}
      <div
        ref={searchRef}
        className="relative"
        style={{ flex: 1, maxWidth: '400px', marginLeft: 'auto', position: 'relative' }}
      >
        {/* Search/loading icon */}
        {searchLoading ? (
          <svg 
            viewBox="0 0 24 24" 
            fill="none" 
            stroke="currentColor" 
            strokeWidth="2"
            style={{ 
              position: 'absolute', 
              left: '14px', 
              top: '50%', 
              transform: 'translateY(-50%)', 
              width: '15px', 
              height: '15px', 
              color: 'var(--purple)', 
              zIndex: 1, 
              animation: 'spin 0.8s linear infinite' 
            }}
          >
            <circle cx="12" cy="12" r="10" strokeOpacity="0.25"/>
            <path d="M12 2a10 10 0 0 1 10 10" stroke="var(--purple)"/>
          </svg>
        ) : (
          <svg 
            viewBox="0 0 24 24" 
            fill="none" 
            stroke="currentColor" 
            strokeWidth="2"
            style={{ 
              position: 'absolute', 
              left: '14px', 
              top: '50%', 
              transform: 'translateY(-50%)', 
              width: '15px', 
              height: '15px', 
              color: 'var(--text-muted)', 
              zIndex: 1 
            }}
          >
            <circle cx="11" cy="11" r="8"/>
            <line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
        )}
        <input
          ref={inputRef}
          type="text"
          placeholder="Search"
          value={searchValue}
          onChange={(e) => {
            setSearchValue(e.target.value);
            debouncedSearch(e.target.value);
          }}
          onKeyDown={handleKeyDown}
          className="input"
          style={{
            width: '100%',
            background: 'var(--bg-secondary)',
            border: '1px solid var(--border)',
            borderRadius: '24px',
            padding: '9px 16px 9px 40px',
            fontSize: '13.5px',
            fontFamily: 'var(--font)',
            color: 'var(--text-primary)',
            outline: 'none',
            transition: 'all 0.2s',
          }}
          onFocus={(e) => {
            e.target.style.background = 'var(--bg)';
            e.target.style.borderColor = 'rgba(124,58,237,0.25)';
            e.target.style.boxShadow = '0 0 0 3px rgba(124,58,237,0.08)';
            if (searchResults.length > 0) setSearchOpen(true);
          }}
          onBlur={(e) => {
            e.target.style.background = 'var(--bg-secondary)';
            e.target.style.borderColor = 'var(--border)';
            e.target.style.boxShadow = 'none';
          }}
        />
        <span className="search-shortcut" style={{
          position: 'absolute',
          right: '10px',
          top: '50%',
          transform: 'translateY(-50%)',
          fontSize: '11px',
          color: 'var(--text-muted)',
          background: 'var(--bg)',
          border: '1px solid var(--border)',
          borderRadius: '5px',
          padding: '2px 7px',
          fontFamily: 'var(--mono)',
          pointerEvents: 'none',
        }}>
          ⌘K
        </span>

        {/* Results dropdown — grouped by type */}
        {searchOpen && searchResults.length > 0 && (
          <div style={{
            position: 'absolute', top: 'calc(100% + 6px)', left: 0, right: 0,
            background: '#fff', border: '1px solid var(--border)',
            borderRadius: '12px', boxShadow: 'var(--shadow-lg)',
            zIndex: 100, maxHeight: '380px', overflowY: 'auto',
          }}>
            {Object.entries(grouped).map(([groupType, items], gi) => {
              const tc = TYPE_COLOR[groupType] || { bg: 'var(--bg-secondary)', color: 'var(--text-muted)' };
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
                          background: isHighlighted ? 'var(--bg-secondary)' : 'transparent',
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
            background: '#fff', border: '1px solid var(--border)',
            borderRadius: '12px', padding: '20px', textAlign: 'center',
            fontSize: '13px', color: 'var(--text-muted)', zIndex: 100,
            boxShadow: 'var(--shadow-lg)',
          }}>
            No results for "{searchValue}"
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="flex items-center" style={{ gap: '8px' }}>
        {/* Notifications */}
        <button
          className="icon-btn"
          style={{
            position: 'relative',
          }}
        >
          <svg 
            viewBox="0 0 24 24" 
            fill="none" 
            stroke="currentColor" 
            strokeWidth="2" 
            style={{ width: '17px', height: '17px' }}
          >
            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/>
            <path d="M13.73 21a2 2 0 0 1-3.46 0"/>
          </svg>
          <span className="notif-dot" />
        </button>

        {/* More Options */}
        <button className="icon-btn">
          <svg 
            viewBox="0 0 24 24" 
            fill="none" 
            stroke="currentColor" 
            strokeWidth="2" 
            style={{ width: '17px', height: '17px' }}
          >
            <circle cx="12" cy="12" r="1"/>
            <circle cx="19" cy="12" r="1"/>
            <circle cx="5" cy="12" r="1"/>
          </svg>
        </button>
      </div>
    </header>
  );
}
