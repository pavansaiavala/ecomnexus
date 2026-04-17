import { useState, useEffect } from 'react';
import api from '../../services/api';
import type { Product } from '../../types';

function Badge({ children, variant }: { children: React.ReactNode; variant: 'success' | 'default' }) {
  const styles = {
    success: { bg: 'rgba(34,197,94,0.1)', color: '#15803d' },
    default: { bg: 'var(--cream2)', color: 'var(--text-secondary)' }
  };
  const style = styles[variant];
  return (
    <span 
      className="inline-flex items-center font-semibold"
      style={{
        padding: '4px 10px',
        borderRadius: '6px',
        fontSize: '11px',
        background: style.bg,
        color: style.color
      }}
    >
      {children}
    </span>
  );
}

export default function Products() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchProducts();
  }, []);

  const fetchProducts = async () => {
    try {
      const response = await api.products.getProducts({ page_size: 50 });
      setProducts(response.results);
    } catch (error) {
      console.error('Failed to fetch products:', error);
    } finally {
      setLoading(false);
    }
  };

  const formatCurrency = (paise: number) => {
    return `₹${(paise / 100).toLocaleString('en-IN')}`;
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-2 border-[var(--orange)] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="animate-fade-in" style={{ padding: '24px 28px 40px' }}>
      {/* Actions Bar */}
      <div className="flex items-center justify-between" style={{ marginBottom: '20px' }}>
        <div className="relative">
          <svg 
            viewBox="0 0 20 20" 
            fill="none" 
            stroke="currentColor" 
            strokeWidth="1.5" 
            style={{ 
              position: 'absolute',
              left: '12px',
              top: '50%',
              transform: 'translateY(-50%)',
              width: '16px', 
              height: '16px', 
              color: 'var(--text-muted)' 
            }}
          >
            <circle cx="9" cy="9" r="5"/>
            <path d="m15 15-3-3"/>
          </svg>
          <input
            type="text"
            placeholder="Search products..."
            style={{
              padding: '10px 16px 10px 40px',
              borderRadius: '8px',
              border: '1px solid var(--cream3)',
              background: '#fff',
              fontSize: '14px',
              width: '280px',
              outline: 'none'
            }}
          />
        </div>
        <div className="flex items-center gap-2">
          <button 
            className="cursor-pointer transition-all"
            style={{
              padding: '8px 14px',
              borderRadius: '8px',
              fontSize: '12px',
              fontWeight: 600,
              background: '#fff',
              color: 'var(--text-secondary)',
              border: '1px solid var(--cream3)'
            }}
          >
            Import
          </button>
          <button 
            className="flex items-center gap-1.5 cursor-pointer transition-all"
            style={{
              padding: '8px 16px',
              borderRadius: '8px',
              fontSize: '12px',
              fontWeight: 600,
              background: 'var(--orange)',
              color: '#fff',
              border: 'none'
            }}
          >
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '14px', height: '14px' }}>
              <path d="M10 4v12M4 10h12"/>
            </svg>
            Add Product
          </button>
        </div>
      </div>

      {/* Products Grid */}
      <div className="grid grid-cols-4 gap-4">
        {products.length === 0 ? (
          <div 
            className="col-span-4 text-center"
            style={{ 
              padding: '60px 40px',
              background: 'var(--card-bg)',
              border: '1px solid var(--card-border)',
              borderRadius: 'var(--radius)'
            }}
          >
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '48px', height: '48px', margin: '0 auto 12px', opacity: 0.3, color: 'var(--text-muted)' }}>
              <rect x="3" y="3" width="14" height="14" rx="2"/>
              <path d="M7 7h6M7 11h4"/>
            </svg>
            <p style={{ color: 'var(--text-muted)' }}>No products found</p>
          </div>
        ) : (
          products.map((product) => (
            <div 
              key={product.id}
              className="cursor-pointer transition-shadow"
              style={{
                background: 'var(--card-bg)',
                border: '1px solid var(--card-border)',
                borderRadius: 'var(--radius)',
                boxShadow: 'var(--shadow)',
                overflow: 'hidden'
              }}
              onMouseEnter={(e) => { e.currentTarget.style.boxShadow = 'var(--shadow-md)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.boxShadow = 'var(--shadow)'; }}
            >
              <div style={{ padding: '16px' }}>
                <div 
                  style={{ 
                    aspectRatio: '1',
                    background: 'var(--cream2)', 
                    borderRadius: '8px', 
                    marginBottom: '12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '40px', height: '40px', color: 'var(--text-muted)', opacity: 0.3 }}>
                    <rect x="3" y="3" width="14" height="14" rx="2"/>
                    <path d="M7 7h6M7 11h4"/>
                  </svg>
                </div>
                <h3 style={{ fontWeight: 600, fontSize: '14px', color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {product.name}
                </h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>{product.slug}</p>
                <div className="flex items-center justify-between" style={{ marginTop: '12px' }}>
                  <span style={{ fontWeight: 700, fontSize: '14px' }}>
                    {formatCurrency(product.variants?.[0]?.price || 0)}
                  </span>
                  <Badge variant={product.is_active ? 'success' : 'default'}>
                    {product.is_active ? 'ACTIVE' : 'INACTIVE'}
                  </Badge>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
