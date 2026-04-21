import React from 'react';

interface PageLoaderProps {
  text?: string;
  fullScreen?: boolean;
}

export const PageLoader: React.FC<PageLoaderProps> = ({ 
  text = 'Loading...', 
  fullScreen = false 
}) => {
  const content = (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '16px',
    }}>
      <div style={{
        width: '48px',
        height: '48px',
        border: '3px solid var(--cream3)',
        borderTopColor: 'var(--purple)',
        borderRadius: '50%',
        animation: 'spin 1s linear infinite',
      }} />
      <p style={{
        fontSize: '14px',
        color: 'var(--text-secondary)',
        margin: 0,
      }}>
        {text}
      </p>
    </div>
  );

  if (fullScreen) {
    return (
      <div style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: 'var(--cream)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9999,
      }}>
        {content}
      </div>
    );
  }

  return (
    <div style={{
      padding: '64px 24px',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
    }}>
      {content}
    </div>
  );
};

// Section loader for partial content loading
export const SectionLoader: React.FC = () => (
  <div style={{
    padding: '32px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  }}>
    <div style={{
      width: '32px',
      height: '32px',
      border: '2px solid var(--cream3)',
      borderTopColor: 'var(--purple)',
      borderRadius: '50%',
      animation: 'spin 1s linear infinite',
    }} />
  </div>
);

// Add spin animation to CSS
const style = document.createElement('style');
style.textContent = `
  @keyframes spin {
    to { transform: rotate(360deg); }
  }
`;
document.head.appendChild(style);

export default PageLoader;
