import { useState, useMemo } from 'react';
import { X, Search, Play, Clock, BookOpen } from 'lucide-react';
import { TOURS, getTourByModule } from './tourDefinitions';
import type { TourDefinition } from './tourDefinitions';

interface UserGuideProps {
  onClose: () => void;
  onStartTour: (tour: TourDefinition) => void;
  currentView?: string;
}

const CATEGORIES: { label: string; modules: string[] }[] = [
  { label: 'Operations', modules: ['orders', 'warehouse', 'logistics', 'returns'] },
  { label: 'Catalog', modules: ['products', 'inventory'] },
  { label: 'Channels', modules: ['marketplace', 'b2b'] },
  { label: 'Analytics', modules: ['reports', 'finance', 'zeron'] },
  { label: 'Setup', modules: ['settings', 'users'] },
];

const QUICK_TIPS = [
  { key: '?', desc: 'Open this guide from anywhere' },
  { key: 'Cmd+K', desc: 'Global search' },
  { key: '← →', desc: 'Navigate tour steps' },
  { key: 'Esc', desc: 'Close any overlay' },
  { key: 'N', desc: 'New order (from Orders page)' },
];

function TourCard({ tour, onStart, highlighted }: { tour: TourDefinition; onStart: () => void; highlighted?: boolean }) {
  const [hovered, setHovered] = useState(false);

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        border: `1.5px solid ${highlighted ? 'var(--purple)' : hovered ? 'var(--purple-soft, #c4b5fd)' : 'var(--border, #e5e7eb)'}`,
        borderRadius: 12,
        padding: '14px 16px',
        background: highlighted ? '#faf7ff' : hovered ? '#faf7ff' : '#fff',
        transition: 'border-color 0.15s, background 0.15s',
        marginBottom: 8,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
        <span style={{ fontSize: 26, flexShrink: 0, lineHeight: 1 }}>{tour.emoji}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
            <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary, #111)' }}>{tour.title}</span>
            {highlighted && (
              <span style={{ fontSize: 10, fontWeight: 700, background: 'var(--purple)', color: '#fff', borderRadius: 4, padding: '1px 6px', flexShrink: 0 }}>
                THIS PAGE
              </span>
            )}
          </div>
          <p style={{ fontSize: 12.5, color: 'var(--text-secondary, #555)', lineHeight: 1.5, margin: '0 0 10px' }}>
            {tour.description}
          </p>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 11, color: 'var(--text-muted, #9ca3af)', display: 'flex', alignItems: 'center', gap: 3 }}>
                <BookOpen size={11} /> {tour.steps.length} steps
              </span>
              <span style={{ fontSize: 11, color: 'var(--text-muted, #9ca3af)', display: 'flex', alignItems: 'center', gap: 3 }}>
                <Clock size={11} /> ~{tour.estimatedMinutes} min
              </span>
            </div>
            <button
              onClick={onStart}
              style={{
                border: 'none',
                background: highlighted || hovered ? 'var(--purple)' : 'transparent',
                borderRadius: 7,
                padding: '5px 12px',
                cursor: 'pointer',
                color: highlighted || hovered ? '#fff' : 'var(--purple)',
                fontSize: 12,
                fontWeight: 600,
                display: 'flex', alignItems: 'center', gap: 4,
                transition: 'background 0.15s, color 0.15s',
              }}
            >
              <Play size={11} /> Start Tour
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function UserGuide({ onClose, onStartTour, currentView }: UserGuideProps) {
  const [query, setQuery] = useState('');

  const suggestedTour = currentView ? getTourByModule(currentView) : undefined;

  const filteredTours = useMemo(() => {
    const q = query.toLowerCase().trim();
    if (!q) return TOURS;
    return TOURS.filter(t =>
      t.title.toLowerCase().includes(q) ||
      t.description.toLowerCase().includes(q) ||
      t.module.toLowerCase().includes(q)
    );
  }, [query]);

  const categorized = useMemo(() => {
    return CATEGORIES.map(cat => ({
      ...cat,
      tours: filteredTours.filter(t => cat.modules.includes(t.module)),
    })).filter(cat => cat.tours.length > 0);
  }, [filteredTours]);

  const uncategorized = useMemo(() => {
    const allCatModules = CATEGORIES.flatMap(c => c.modules);
    return filteredTours.filter(t => !allCatModules.includes(t.module));
  }, [filteredTours]);

  return (
    <>
      <style>{`
        @keyframes slide-in-right {
          from { transform: translateX(100%); }
          to { transform: translateX(0); }
        }
        .user-guide-panel {
          animation: slide-in-right 0.25s cubic-bezier(0.16, 1, 0.3, 1);
        }
      `}</style>

      <div
        onClick={onClose}
        style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.3)', zIndex: 10499 }}
      />

      <div
        className="user-guide-panel"
        style={{
          position: 'fixed',
          top: 0,
          right: 0,
          bottom: 0,
          width: 400,
          background: 'var(--bg, #fff)',
          zIndex: 10500,
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '-4px 0 32px rgba(80,50,160,0.12)',
        }}
      >
        <div style={{ padding: '20px 20px 0', borderBottom: '1px solid var(--border, #e5e7eb)', flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ width: 28, height: 28, borderRadius: 8, background: 'var(--purple)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 13, fontWeight: 700 }}>N</div>
              <div>
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary, #111)' }}>User Guide</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted, #9ca3af)' }}>Interactive tours for every module</div>
              </div>
            </div>
            <button
              onClick={onClose}
              style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 6, borderRadius: 8, color: 'var(--text-muted, #9ca3af)', display: 'flex' }}
              aria-label="Close guide"
            >
              <X size={17} />
            </button>
          </div>

          <div style={{ position: 'relative', marginBottom: 16 }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted, #9ca3af)', pointerEvents: 'none' }} />
            <input
              type="text"
              placeholder="Search tours..."
              value={query}
              onChange={e => setQuery(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 10px 8px 32px',
                border: '1.5px solid var(--border, #e5e7eb)',
                borderRadius: 8,
                fontSize: 13,
                color: 'var(--text-primary, #111)',
                background: 'var(--bg-secondary, #f9fafb)',
                outline: 'none',
                boxSizing: 'border-box',
              }}
            />
          </div>
        </div>

        <div className="scrollbar-hide" style={{ flex: 1, overflowY: 'auto', padding: '16px 20px' }}>
          {suggestedTour && !query && (
            <div style={{ marginBottom: 20 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--purple)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 10 }}>
                Suggested for this page
              </div>
              <TourCard tour={suggestedTour} onStart={() => onStartTour(suggestedTour)} highlighted />
            </div>
          )}

          {filteredTours.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--text-muted, #9ca3af)' }}>
              <Search size={28} style={{ margin: '0 auto 10px', display: 'block', opacity: 0.4 }} />
              <div style={{ fontSize: 14 }}>No tours match "{query}"</div>
            </div>
          ) : (
            <>
              {categorized.map(cat => (
                <div key={cat.label} style={{ marginBottom: 20 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted, #9ca3af)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 10 }}>
                    {cat.label}
                  </div>
                  {cat.tours.map(tour => (
                    <TourCard
                      key={tour.id}
                      tour={tour}
                      onStart={() => onStartTour(tour)}
                      highlighted={!query && tour.module === currentView && tour.id !== suggestedTour?.id}
                    />
                  ))}
                </div>
              ))}
              {uncategorized.length > 0 && (
                <div style={{ marginBottom: 20 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted, #9ca3af)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 10 }}>
                    Other
                  </div>
                  {uncategorized.map(tour => (
                    <TourCard key={tour.id} tour={tour} onStart={() => onStartTour(tour)} />
                  ))}
                </div>
              )}
            </>
          )}

          <div style={{ borderTop: '1px solid var(--border, #e5e7eb)', paddingTop: 16, marginTop: 4 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted, #9ca3af)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 10 }}>
              Quick Tips
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {QUICK_TIPS.map(tip => (
                <div key={tip.key} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <kbd style={{
                    fontSize: 11,
                    fontWeight: 600,
                    background: 'var(--bg-secondary, #f3f4f6)',
                    border: '1px solid var(--border, #e5e7eb)',
                    borderRadius: 5,
                    padding: '2px 6px',
                    color: 'var(--text-primary, #111)',
                    fontFamily: 'monospace',
                    flexShrink: 0,
                    minWidth: 52,
                    textAlign: 'center',
                  }}>{tip.key}</kbd>
                  <span style={{ fontSize: 12.5, color: 'var(--text-secondary, #555)' }}>{tip.desc}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
