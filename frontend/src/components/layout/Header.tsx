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
    <header className="sticky top-0 z-20 flex items-center gap-4 h-16 px-6 bg-white border-b border-slate-200">
      {/* Mobile menu */}
      <button
        onClick={onMenuClick}
        aria-label="Open menu"
        className="p-2 rounded-lg hover:bg-slate-100 lg:hidden text-slate-500"
      >
        <Menu className="h-5 w-5" aria-hidden="true" />
      </button>

      {/* Search */}
      <div className="flex-1 max-w-md relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" aria-hidden="true" />
        <input
          type="text"
          placeholder="Search orders, products, customers..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search orders, products, customers"
          className="w-full pl-10 pr-4 py-2 rounded-lg border border-slate-200 bg-slate-50 text-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition"
        />
      </div>

      <div className="flex items-center gap-2">
        {/* Notifications */}
        <button
          aria-label="Notifications"
          className="relative p-2 rounded-lg hover:bg-slate-100 text-slate-500 transition"
        >
          <Bell className="h-5 w-5" aria-hidden="true" />
          <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-red-500" aria-hidden="true" />
        </button>

        {/* Settings */}
        <button
          onClick={() => onNavigate('settings')}
          aria-label="Settings"
          className="p-2 rounded-lg hover:bg-slate-100 text-slate-500 transition"
        >
          <Settings className="h-5 w-5" aria-hidden="true" />
        </button>

        {/* User dropdown */}
        <div className="relative" ref={dropdownRef}>
          <button
            onClick={() => setDropdownOpen(!dropdownOpen)}
            aria-expanded={dropdownOpen}
            aria-haspopup="true"
            className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-slate-100 transition"
          >
            <div className="h-8 w-8 rounded-full bg-primary-600 flex items-center justify-center" aria-hidden="true">
              <span className="text-white text-xs font-bold">{getInitials(fullName)}</span>
            </div>
            <div className="hidden md:block text-left">
              <p className="text-sm font-medium text-slate-800 leading-tight">{fullName}</p>
              <p className="text-[10px] text-slate-400">{user?.role?.replace(/_/g, ' ')}</p>
            </div>
          </button>

          {dropdownOpen && (
            <div
              role="menu"
              aria-orientation="vertical"
              className="absolute right-0 top-full mt-1 w-48 bg-white rounded-lg border border-slate-200 shadow-lg py-1 animate-fade-in"
            >
              <button
                onClick={() => {
                  setDropdownOpen(false);
                  onNavigate('settings');
                }}
                role="menuitem"
                className="w-full flex items-center gap-2 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
              >
                <User className="h-4 w-4 text-slate-400" aria-hidden="true" />
                Profile
              </button>
              <hr className="my-1 border-slate-100" aria-hidden="true" />
              <button
                onClick={() => {
                  setDropdownOpen(false);
                  logout();
                }}
                role="menuitem"
                className="w-full flex items-center gap-2 px-4 py-2 text-sm text-red-600 hover:bg-red-50"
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
