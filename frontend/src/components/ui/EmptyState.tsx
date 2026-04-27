import React from 'react';
import { 
  Package, 
  Users, 
  ShoppingCart, 
  Truck, 
  FileText, 
  Search,
  Inbox,
  AlertCircle,
  Plus,
  type LucideIcon 
} from 'lucide-react';

type EmptyStateType = 
  | 'orders' 
  | 'products' 
  | 'customers' 
  | 'inventory' 
  | 'shipments' 
  | 'invoices' 
  | 'returns'
  | 'vendors'
  | 'tickets'
  | 'search'
  | 'generic';

interface EmptyStateProps {
  type?: EmptyStateType;
  title?: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: LucideIcon;
  compact?: boolean;
}

const typeConfig: Record<EmptyStateType, { icon: LucideIcon; defaultTitle: string; defaultDesc: string }> = {
  orders: {
    icon: ShoppingCart,
    defaultTitle: 'No orders found',
    defaultDesc: 'When you receive orders, they will appear here.',
  },
  products: {
    icon: Package,
    defaultTitle: 'No products yet',
    defaultDesc: 'Start by adding your first product to the catalog.',
  },
  customers: {
    icon: Users,
    defaultTitle: 'No customers found',
    defaultDesc: 'Customer data will appear here once they place orders.',
  },
  inventory: {
    icon: Package,
    defaultTitle: 'No inventory items',
    defaultDesc: 'Add products to your inventory to start tracking stock.',
  },
  shipments: {
    icon: Truck,
    defaultTitle: 'No shipments found',
    defaultDesc: 'Shipments will appear here once orders are dispatched.',
  },
  invoices: {
    icon: FileText,
    defaultTitle: 'No invoices found',
    defaultDesc: 'Invoices will be generated when orders are confirmed.',
  },
  returns: {
    icon: Package,
    defaultTitle: 'No returns found',
    defaultDesc: 'Return requests will appear here when customers initiate them.',
  },
  vendors: {
    icon: Users,
    defaultTitle: 'No vendors found',
    defaultDesc: 'Add vendors to manage your supplier relationships.',
  },
  tickets: {
    icon: Inbox,
    defaultTitle: 'No tickets found',
    defaultDesc: 'Support tickets will appear here when customers raise issues.',
  },
  search: {
    icon: Search,
    defaultTitle: 'No results found',
    defaultDesc: 'Try adjusting your search terms or filters.',
  },
  generic: {
    icon: Inbox,
    defaultTitle: 'Nothing here yet',
    defaultDesc: 'This section is empty.',
  },
};

export const EmptyState: React.FC<EmptyStateProps> = ({
  type = 'generic',
  title,
  description,
  actionLabel,
  onAction,
  icon: CustomIcon,
  compact = false,
}) => {
  const config = typeConfig[type];
  const Icon = CustomIcon || config.icon;
  const displayTitle = title || config.defaultTitle;
  const displayDesc = description || config.defaultDesc;

  if (compact) {
    return (
      <div style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '32px 24px',
        textAlign: 'center',
      }}>
        <div style={{
          width: '48px',
          height: '48px',
          borderRadius: '12px',
          background: 'var(--cream2)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: '12px',
        }}>
          <Icon size={24} style={{ color: 'var(--text-muted)' }} />
        </div>
        <p style={{
          fontSize: '14px',
          fontWeight: 600,
          color: 'var(--text-primary)',
          marginBottom: '4px',
        }}>
          {displayTitle}
        </p>
        <p style={{
          fontSize: '13px',
          color: 'var(--text-secondary)',
          marginBottom: actionLabel ? '16px' : 0,
        }}>
          {displayDesc}
        </p>
        {actionLabel && onAction && (
          <button
            onClick={onAction}
            style={{
              padding: '8px 16px',
              background: 'var(--purple)',
              color: '#fff',
              border: 'none',
              borderRadius: '6px',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <Plus size={14} />
            {actionLabel}
          </button>
        )}
      </div>
    );
  }

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '64px 24px',
      textAlign: 'center',
    }}>
      <div style={{
        width: '80px',
        height: '80px',
        borderRadius: '20px',
        background: 'var(--cream2)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: '20px',
      }}>
        <Icon size={36} style={{ color: 'var(--text-muted)' }} />
      </div>
      
      <h3 style={{
        fontSize: '18px',
        fontWeight: 700,
        color: 'var(--text-primary)',
        marginBottom: '8px',
      }}>
        {displayTitle}
      </h3>
      
      <p style={{
        fontSize: '14px',
        color: 'var(--text-secondary)',
        maxWidth: '320px',
        marginBottom: actionLabel ? '24px' : 0,
        lineHeight: 1.5,
      }}>
        {displayDesc}
      </p>
      
      {actionLabel && onAction && (
        <button
          onClick={onAction}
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
            transition: 'all 0.2s',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.transform = 'translateY(-2px)';
            e.currentTarget.style.boxShadow = '0 4px 12px rgba(200,64,10,0.25)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.transform = 'translateY(0)';
            e.currentTarget.style.boxShadow = 'none';
          }}
        >
          <Plus size={18} />
          {actionLabel}
        </button>
      )}
    </div>
  );
};

// Error state component
interface ErrorStateProps {
  title?: string;
  description?: string;
  onRetry?: () => void;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  title = 'Something went wrong',
  description = 'We encountered an error while loading this data.',
  onRetry,
}) => (
  <div style={{
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '64px 24px',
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
      marginBottom: '20px',
    }}>
      <AlertCircle size={36} style={{ color: 'var(--red)' }} />
    </div>
    
    <h3 style={{
      fontSize: '18px',
      fontWeight: 700,
      color: 'var(--text-primary)',
      marginBottom: '8px',
    }}>
      {title}
    </h3>
    
    <p style={{
      fontSize: '14px',
      color: 'var(--text-secondary)',
      maxWidth: '320px',
      marginBottom: onRetry ? '24px' : 0,
      lineHeight: 1.5,
    }}>
      {description}
    </p>
    
    {onRetry && (
      <button
        onClick={onRetry}
        style={{
          padding: '12px 24px',
          background: 'var(--card-bg)',
          border: '1px solid var(--card-border)',
          color: 'var(--text-primary)',
          borderRadius: '8px',
          fontSize: '14px',
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        Try Again
      </button>
    )}
  </div>
);

// Loading skeleton
interface SkeletonProps {
  rows?: number;
  columns?: number;
  showHeader?: boolean;
}

export const TableSkeleton: React.FC<SkeletonProps> = ({ 
  rows = 5, 
  columns = 4,
  showHeader = true,
}) => (
  <div style={{
    background: 'var(--bg)',
    borderRadius: '8px',
    overflow: 'hidden',
  }}>
    {showHeader && (
      <div style={{
        display: 'grid',
        gridTemplateColumns: `repeat(${columns}, 1fr)`,
        gap: '16px',
        padding: '16px',
        borderBottom: '1px solid var(--card-border)',
        background: 'var(--cream)',
      }}>
        {Array.from({ length: columns }).map((_, i) => (
          <div key={i} style={{
            height: '16px',
            background: 'var(--cream3)',
            borderRadius: '4px',
            animation: 'pulse 1.5s ease-in-out infinite',
          }} />
        ))}
      </div>
    )}
    {Array.from({ length: rows }).map((_, rowIdx) => (
      <div key={rowIdx} style={{
        display: 'grid',
        gridTemplateColumns: `repeat(${columns}, 1fr)`,
        gap: '16px',
        padding: '16px',
        borderBottom: '1px solid var(--card-border)',
      }}>
        {Array.from({ length: columns }).map((_, colIdx) => (
          <div key={colIdx} style={{
            height: '16px',
            background: 'var(--cream2)',
            borderRadius: '4px',
            animation: 'pulse 1.5s ease-in-out infinite',
            animationDelay: `${(rowIdx * columns + colIdx) * 50}ms`,
          }} />
        ))}
      </div>
    ))}
  </div>
);

// Card skeleton for dashboard
export const CardSkeleton: React.FC = () => (
  <div style={{
    background: 'var(--bg)',
    borderRadius: '12px',
    padding: '24px',
    border: '1px solid var(--card-border)',
  }}>
    <div style={{
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      marginBottom: '16px',
    }}>
      <div style={{
        width: '100px',
        height: '16px',
        background: 'var(--cream3)',
        borderRadius: '4px',
        animation: 'pulse 1.5s ease-in-out infinite',
      }} />
      <div style={{
        width: '40px',
        height: '40px',
        borderRadius: '8px',
        background: 'var(--cream2)',
        animation: 'pulse 1.5s ease-in-out infinite',
      }} />
    </div>
    <div style={{
      width: '60%',
      height: '32px',
      background: 'var(--cream3)',
      borderRadius: '4px',
      marginBottom: '8px',
      animation: 'pulse 1.5s ease-in-out infinite',
      animationDelay: '100ms',
    }} />
    <div style={{
      width: '40%',
      height: '14px',
      background: 'var(--cream2)',
      borderRadius: '4px',
      animation: 'pulse 1.5s ease-in-out infinite',
      animationDelay: '200ms',
    }} />
  </div>
);

export default EmptyState;
