import { useState, useEffect, useCallback } from 'react';
import { X, ChevronLeft, ChevronRight } from 'lucide-react';
import type { TourDefinition } from './tourDefinitions';

interface TourEngineProps {
  tour: TourDefinition;
  onClose: () => void;
  onNavigate?: (view: string) => void;
}

const CARD_WIDTH = 380;
const CARD_GAP = 16;

function getCardPosition(
  rect: DOMRect | null,
  position: string | undefined,
  cardWidth: number
): { top: number; left: number } {
  if (!rect) {
    return {
      top: window.innerHeight / 2 - 140,
      left: window.innerWidth / 2 - cardWidth / 2,
    };
  }

  const pad = CARD_GAP;
  const vh = window.innerHeight;
  const vw = window.innerWidth;
  const estCardHeight = 280;

  let top = rect.bottom + pad;
  let left = rect.left + rect.width / 2 - cardWidth / 2;

  if (position === 'top' || (top + estCardHeight > vh && rect.top > estCardHeight + pad)) {
    top = rect.top - estCardHeight - pad;
  } else if (position === 'left') {
    top = rect.top + rect.height / 2 - estCardHeight / 2;
    left = rect.left - cardWidth - pad;
  } else if (position === 'right') {
    top = rect.top + rect.height / 2 - estCardHeight / 2;
    left = rect.right + pad;
  }

  top = Math.max(16, Math.min(top, vh - estCardHeight - 16));
  left = Math.max(16, Math.min(left, vw - cardWidth - 16));

  return { top, left };
}

export default function TourEngine({ tour, onClose, onNavigate: _onNavigate }: TourEngineProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);
  const [animKey, setAnimKey] = useState(0);

  const step = tour.steps[stepIndex];
  const total = tour.steps.length;

  useEffect(() => {
    if (step.target) {
      const el = document.querySelector(step.target);
      if (el) {
        const rect = el.getBoundingClientRect();
        setTargetRect(rect);
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else {
        setTargetRect(null);
      }
    } else {
      setTargetRect(null);
    }
    setAnimKey(k => k + 1);
  }, [stepIndex, tour, step.target]);

  const prev = useCallback(() => {
    setStepIndex(i => Math.max(0, i - 1));
  }, []);

  const next = useCallback(() => {
    if (stepIndex === total - 1) {
      onClose();
    } else {
      setStepIndex(i => i + 1);
    }
  }, [stepIndex, total, onClose]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') next();
      if (e.key === 'ArrowLeft') prev();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose, next, prev]);

  const pad = step.highlightPadding ?? 10;

  const cardPos = getCardPosition(targetRect, step.position, CARD_WIDTH);

  return (
    <>
      <style>{`
        @keyframes tour-fade-in {
          from { opacity: 0; transform: translateY(8px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .tour-card {
          animation: tour-fade-in 0.25s ease;
        }
      `}</style>

      {targetRect ? (
        <>
          <div style={{ position: 'fixed', top: 0, left: 0, right: 0, height: Math.max(0, targetRect.top - pad), background: 'rgba(0,0,0,0.72)', zIndex: 11000, pointerEvents: 'none' }} />
          <div style={{ position: 'fixed', top: targetRect.bottom + pad, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.72)', zIndex: 11000, pointerEvents: 'none' }} />
          <div style={{ position: 'fixed', top: targetRect.top - pad, left: 0, width: Math.max(0, targetRect.left - pad), height: targetRect.height + 2 * pad, background: 'rgba(0,0,0,0.72)', zIndex: 11000, pointerEvents: 'none' }} />
          <div style={{ position: 'fixed', top: targetRect.top - pad, left: targetRect.right + pad, right: 0, height: targetRect.height + 2 * pad, background: 'rgba(0,0,0,0.72)', zIndex: 11000, pointerEvents: 'none' }} />
          <div style={{ position: 'fixed', top: targetRect.top - pad, left: targetRect.left - pad, width: targetRect.width + 2 * pad, height: targetRect.height + 2 * pad, borderRadius: 12, border: '2px solid var(--purple)', boxShadow: '0 0 0 3px rgba(200,64,10,0.3)', pointerEvents: 'none', zIndex: 11001 }} />
        </>
      ) : (
        <div
          onClick={onClose}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.72)', zIndex: 11000 }}
        />
      )}

      <div
        key={animKey}
        className="tour-card"
        style={{
          position: 'fixed',
          top: cardPos.top,
          left: cardPos.left,
          width: CARD_WIDTH,
          background: 'var(--bg)',
          borderRadius: 20,
          boxShadow: 'var(--shadow-lg, 0 20px 60px rgba(80,50,160,0.22), 0 4px 16px rgba(0,0,0,0.1))',
          zIndex: 11002,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div style={{ height: 3, background: '#f0ecf8' }}>
          <div style={{ height: '100%', width: `${((stepIndex + 1) / total) * 100}%`, background: 'var(--purple)', transition: 'width 0.3s ease' }} />
        </div>

        <div style={{ padding: '16px 20px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #f0ecf8' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 20 }}>{tour.emoji}</span>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--purple)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{tour.title}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 11, color: 'var(--text-muted, #9ca3af)' }}>
              {stepIndex + 1} / {total}
            </span>
            <button
              onClick={onClose}
              style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 4, borderRadius: 6, color: 'var(--text-muted, #9ca3af)', display: 'flex', alignItems: 'center' }}
              aria-label="Close tour"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        <div style={{ padding: '20px 20px 16px' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginBottom: 10 }}>
            <span style={{ fontSize: 11, fontWeight: 700, background: 'var(--purple)', color: '#fff', borderRadius: 20, padding: '2px 8px' }}>
              Step {stepIndex + 1}
            </span>
          </div>
          <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-primary, #111)', marginBottom: 10, lineHeight: 1.3 }}>
            {step.title}
          </div>
          <p style={{ fontSize: 14, color: 'var(--text-secondary, #555)', lineHeight: 1.65, margin: 0 }}>
            {step.description}
          </p>
        </div>

        <div style={{ padding: '12px 20px 18px', display: 'flex', alignItems: 'center', gap: 10, borderTop: '1px solid #f0ecf8' }}>
          <button
            onClick={prev}
            disabled={stepIndex === 0}
            style={{
              border: '1px solid #e0d8f4',
              background: stepIndex === 0 ? '#f7f5ff' : '#fff',
              borderRadius: 8,
              padding: '7px 12px',
              cursor: stepIndex === 0 ? 'default' : 'pointer',
              color: stepIndex === 0 ? '#c0b8d8' : 'var(--purple)',
              display: 'flex', alignItems: 'center', gap: 4,
              fontSize: 13, fontWeight: 500,
              flexShrink: 0,
            }}
          >
            <ChevronLeft size={14} /> Prev
          </button>

          <div style={{ flex: 1, display: 'flex', justifyContent: 'center', gap: 5 }}>
            {tour.steps.map((_, i) => (
              <button
                key={i}
                onClick={() => setStepIndex(i)}
                style={{
                  width: i === stepIndex ? 18 : 7,
                  height: 7,
                  borderRadius: 4,
                  border: 'none',
                  background: i === stepIndex ? 'var(--purple)' : '#d4c8f0',
                  cursor: 'pointer',
                  padding: 0,
                  transition: 'width 0.2s ease, background 0.2s ease',
                }}
                aria-label={`Go to step ${i + 1}`}
              />
            ))}
          </div>

          <button
            onClick={next}
            style={{
              border: 'none',
              background: 'var(--purple)',
              borderRadius: 8,
              padding: '7px 16px',
              cursor: 'pointer',
              color: '#fff',
              display: 'flex', alignItems: 'center', gap: 4,
              fontSize: 13, fontWeight: 600,
              flexShrink: 0,
            }}
          >
            {stepIndex === total - 1 ? 'Done' : 'Next'} {stepIndex < total - 1 && <ChevronRight size={14} />}
          </button>
        </div>
      </div>
    </>
  );
}
