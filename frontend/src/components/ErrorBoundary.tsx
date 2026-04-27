import React, { Component, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw, Home } from 'lucide-react';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
  onReset?: () => void;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: React.ErrorInfo | null;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, errorInfo: null };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo);
    this.setState({ error, errorInfo });
    
    // Send to error tracking service (e.g., Sentry)
    // if (window.Sentry) {
    //   window.Sentry.captureException(error, { extra: errorInfo });
    // }
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
    this.props.onReset?.();
  };

  handleGoHome = () => {
    window.location.href = '/dashboard';
  };

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '100vh',
          padding: '40px',
          background: 'var(--cream)',
          textAlign: 'center',
        }}>
          <div style={{
            width: '80px',
            height: '80px',
            borderRadius: '20px',
            background: 'rgba(239,68,68,0.1)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '24px',
          }}>
            <AlertTriangle size={40} style={{ color: 'var(--red)' }} />
          </div>
          
          <h1 style={{
            fontSize: '24px',
            fontWeight: 700,
            color: 'var(--text-primary)',
            marginBottom: '12px',
          }}>
            Something went wrong
          </h1>
          
          <p style={{
            fontSize: '15px',
            color: 'var(--text-secondary)',
            maxWidth: '400px',
            marginBottom: '24px',
            lineHeight: 1.6,
          }}>
            We're sorry, but an unexpected error occurred. Our team has been notified.
          </p>

          {import.meta.env.DEV && this.state.error && (
            <div style={{
              background: 'var(--bg)',
              border: '1px solid var(--card-border)',
              borderRadius: '8px',
              padding: '16px',
              marginBottom: '24px',
              maxWidth: '600px',
              width: '100%',
              textAlign: 'left',
              overflow: 'auto',
            }}>
              <pre style={{
                fontSize: '12px',
                color: 'var(--red)',
                margin: 0,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}>
                {this.state.error.toString()}
                {this.state.errorInfo?.componentStack}
              </pre>
            </div>
          )}

          <div style={{
            display: 'flex',
            gap: '12px',
            flexWrap: 'wrap',
            justifyContent: 'center',
          }}>
            <button
              onClick={this.handleReset}
              style={{
                padding: '12px 24px',
                background: 'var(--purple)',
                color: '#fff',
                border: 'none',
                borderRadius: '8px',
                fontSize: '14px',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <RefreshCw size={16} />
              Try Again
            </button>
            
            <button
              onClick={this.handleGoHome}
              style={{
                padding: '12px 24px',
                background: 'var(--card-bg)',
                border: '1px solid var(--card-border)',
                borderRadius: '8px',
                fontSize: '14px',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                color: 'var(--text-primary)',
              }}
            >
              <Home size={16} />
              Go to Dashboard
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

// Smaller error fallback for section-level errors
export const SectionErrorFallback: React.FC<{
  error: Error;
  onRetry: () => void;
}> = ({ error, onRetry }) => (
  <div style={{
    padding: '24px',
    background: 'rgba(239,68,68,0.05)',
    border: '1px solid rgba(239,68,68,0.2)',
    borderRadius: '8px',
    textAlign: 'center',
  }}>
    <AlertTriangle size={24} style={{ color: 'var(--red)', marginBottom: '8px' }} />
    <p style={{ fontSize: '14px', color: 'var(--text-secondary)', marginBottom: '8px' }}>
      Failed to load this section
    </p>
    <p style={{ fontSize: '11px', color: 'var(--red)', marginBottom: '12px', fontFamily: 'var(--mono)' }}>
      {error.message}
    </p>
    <button
      onClick={onRetry}
      style={{
        padding: '8px 16px',
        background: 'var(--red)',
        color: '#fff',
        border: 'none',
        borderRadius: '6px',
        fontSize: '13px',
        fontWeight: 600,
        cursor: 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
      }}
    >
      <RefreshCw size={14} />
      Retry
    </button>
  </div>
);

export default ErrorBoundary;
