import { useState, useEffect, useRef } from 'react';
import { Search, Bell, Settings, LogOut, User, Menu } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { getInitials } from '../../lib/utils';

interface HeaderProps {
  onMenuClick: () => void;
  onNavigate: (view: string) => void;
}

export default function Header({ onMenuClick, onNavigate }: HeaderProps) {
  const { user, logout } = useAuth();
  const [search, setSearch] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Debounced search -- placeholder for future global search
  const [, setDebouncedSearch] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const fullName = user ? `${user.first_name} ${user.last_name}`.trim() : 'User';

  return (
    <header className="sticky top-0 z-20 flex items-center gap-4 h-16 px-6 border-b"
      style={{
        background: 'var(--bg-elevated)',
        borderColor: 'var(--border)',
        height: 'var(--topbar-height)',
      }}
    >
      {/* Mobile menu */}
      <button
        onClick={onMenuClick}
        aria-label="Open menu"
        className="p-2 lg:hidden"
        style={{
          borderRadius: 'var(--radius-sm)',
          color: 'var(--text-muted)',
        }}
        onMouseEnter={(e) => e.currentTarget.style.background = 'var(--bg-secondary)'}
        onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
      >
        <Menu className="h-5 w-5" aria-hidden="true" />
      </button>

      {/* Search */}
      <div className="flex-1 max-w-md relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
        <input
          type="text"
          placeholder="Search orders, products, customers..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search orders, products, customers"
          className="w-full pl-10 pr-4 py-2 text-sm transition"
          style={{
            borderRadius: 'var(--radius)',
            border: '1px solid var(--border)',
            background: 'var(--bg-secondary)',
            color: 'var(--text-primary)',
          }}
          onFocus={(e) => {
            e.currentTarget.style.borderColor = 'var(--accent)';
            e.currentTarget.style.boxShadow = 'var(--shadow-focus)';
          }}
          onBlur={(e) => {
            e.currentTarget.style.borderColor = 'var(--border)';
            e.currentTarget.style.boxShadow = 'none';
          }}
        />
      </div>

      <div className="flex items-center gap-2">
        {/* Notifications */}
        <button
          aria-label="Notifications"
          className="relative p-2 transition"
          style={{
            borderRadius: 'var(--radius-sm)',
            color: 'var(--text-muted)',
          }}
          onMouseEnter={(e) => e.currentTarget.style.background = 'var(--bg-secondary)'}
          onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
        >
          <Bell className="h-5 w-5" aria-hidden="true" />
          <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full" style={{ background: 'var(--red)' }} aria-hidden="true" />
        </button>

        {/* Settings */}
        <button
          onClick={() => onNavigate('settings')}
          aria-label="Settings"
          className="p-2 transition"
          style={{
            borderRadius: 'var(--radius-sm)',
            color: 'var(--text-muted)',
          }}
          onMouseEnter={(e) => e.currentTarget.style.background = 'var(--bg-secondary)'}
          onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
        >
          <Settings className="h-5 w-5" aria-hidden="true" />
        </button>

        {/* User dropdown */}
        <div className="relative" ref={dropdownRef}>
          <button
            onClick={() => setDropdownOpen(!dropdownOpen)}
            aria-expanded={dropdownOpen}
            aria-haspopup="true"
            className="flex items-center gap-2 p-1.5 transition"
            style={{ borderRadius: 'var(--radius)' }}
            onMouseEnter={(e) => e.currentTarget.style.background = 'var(--bg-secondary)'}
            onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
          >
            <div className="h-8 w-8 rounded-full flex items-center justify-center" style={{ background: 'var(--accent)' }} aria-hidden="true">
              <span className="text-white text-xs font-bold">{getInitials(fullName)}</span>
            </div>
            <div className="hidden md:block text-left">
              <p className="text-sm font-medium leading-tight" style={{ color: 'var(--text-primary)' }}>{fullName}</p>
              <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>{user?.role?.replace(/_/g, ' ')}</p>
            </div>
          </button>

          {dropdownOpen && (
            <div
              role="menu"
              aria-orientation="vertical"
              className="absolute right-0 top-full mt-1 w-48 py-1 animate-fade-in"
              style={{
                background: 'var(--bg-elevated)',
                borderRadius: 'var(--radius)',
                border: '1px solid var(--border)',
                boxShadow: 'var(--shadow-md)',
              }}
            >
              <button
                onClick={() => {
                  setDropdownOpen(false);
                  onNavigate('settings');
                }}
                role="menuitem"
                className="w-full flex items-center gap-2 px-4 py-2 text-sm transition"
                style={{ color: 'var(--text-primary)' }}
                onMouseEnter={(e) => e.currentTarget.style.background = 'var(--bg-secondary)'}
                onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
              >
                <User className="h-4 w-4" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                Profile
              </button>
              <hr className="my-1" style={{ borderColor: 'var(--border-light)' }} aria-hidden="true" />
              <button
                onClick={() => {
                  setDropdownOpen(false);
                  logout();
                }}
                role="menuitem"
                className="w-full flex items-center gap-2 px-4 py-2 text-sm transition"
                style={{ color: 'var(--red)' }}
                onMouseEnter={(e) => e.currentTarget.style.background = 'var(--red-soft)'}
                onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Logout
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
