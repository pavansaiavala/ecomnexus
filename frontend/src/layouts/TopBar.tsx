import { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';

interface TopBarProps {
  title: string;
  subtitle?: string;
}

export default function TopBar({ title, subtitle }: TopBarProps) {
  const { user } = useAuth();
  const [searchValue, setSearchValue] = useState('');
  
  const fullName = user ? `${user.first_name} ${user.last_name}`.trim() : 'User';
  const initials = fullName.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);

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
        className="relative"
        style={{ flex: 1, maxWidth: '420px', marginLeft: 'auto' }}
      >
        <svg 
          viewBox="0 0 20 20" 
          fill="none" 
          stroke="currentColor" 
          strokeWidth="1.5"
          style={{ 
            position: 'absolute',
            left: '13px',
            top: '50%',
            transform: 'translateY(-50%)',
            width: '14px',
            height: '14px',
            color: 'var(--text-muted)'
          }}
        >
          <circle cx="9" cy="9" r="5"/><path d="m15 15-3-3"/>
        </svg>
        <input
          type="text"
          placeholder="Search orders, SKUs, customers..."
          value={searchValue}
          onChange={(e) => setSearchValue(e.target.value)}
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
          }}
          onBlur={(e) => {
            e.target.style.background = 'var(--cream2)';
            e.target.style.borderColor = 'var(--cream3)';
            e.target.style.boxShadow = 'none';
          }}
        />
      </div>
      
      {/* Actions */}
      <div className="flex items-center" style={{ gap: '8px' }}>
        {/* Notifications */}
        <button 
          className="flex items-center justify-center cursor-pointer transition-all"
          style={{
            width: '36px',
            height: '36px',
            borderRadius: '10px',
            color: 'var(--text-secondary)',
            background: 'var(--cream2)',
            border: '1px solid var(--cream3)',
            position: 'relative'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = '#fff';
            e.currentTarget.style.borderColor = 'rgba(0,0,0,0.12)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'var(--cream2)';
            e.currentTarget.style.borderColor = 'var(--cream3)';
          }}
        >
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '16px', height: '16px' }}>
            <path d="M10 2a6 6 0 016 6c0 3.5 1.5 5 2 6H2c.5-1 2-2.5 2-6a6 6 0 016-6z"/>
            <path d="M8 16a2 2 0 004 0"/>
          </svg>
          <span 
            style={{
              position: 'absolute',
              top: '7px',
              right: '7px',
              width: '7px',
              height: '7px',
              background: 'var(--red)',
              borderRadius: '50%',
              border: '1.5px solid var(--cream)'
            }}
          />
        </button>
        
        {/* Settings */}
        <button 
          className="flex items-center justify-center cursor-pointer transition-all"
          style={{
            width: '36px',
            height: '36px',
            borderRadius: '10px',
            color: 'var(--text-secondary)',
            background: 'var(--cream2)',
            border: '1px solid var(--cream3)'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = '#fff';
            e.currentTarget.style.borderColor = 'rgba(0,0,0,0.12)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'var(--cream2)';
            e.currentTarget.style.borderColor = 'var(--cream3)';
          }}
        >
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '16px', height: '16px' }}>
            <circle cx="10" cy="10" r="3"/>
            <path d="M10 3v2M10 15v2M3 10h2M15 10h2M4.93 4.93l1.41 1.41M13.66 13.66l1.41 1.41"/>
          </svg>
        </button>
        
        {/* User Chip */}
        <div 
          className="flex items-center gap-2 cursor-pointer transition-all"
          style={{
            background: '#fff',
            border: '1px solid var(--cream3)',
            borderRadius: '22px',
            padding: '5px 12px 5px 6px'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.borderColor = 'rgba(0,0,0,0.15)';
            e.currentTarget.style.boxShadow = 'var(--shadow)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.borderColor = 'var(--cream3)';
            e.currentTarget.style.boxShadow = 'none';
          }}
        >
          <div 
            className="flex items-center justify-center"
            style={{
              width: '26px',
              height: '26px',
              borderRadius: '50%',
              background: 'linear-gradient(135deg, #ff6b35 0%, #f59e0b 100%)',
              fontSize: '10px',
              fontWeight: 700,
              color: 'white'
            }}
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
