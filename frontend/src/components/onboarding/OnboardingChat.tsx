import { useState, useRef, useEffect, useCallback } from 'react';
import {
  ArrowLeft, ChevronRight, Check, Info, Loader2,
} from 'lucide-react';
import type { Question, AnswerValue } from '../../contexts/OnboardingContext';

// ─── Props ────────────────────────────────────────────────────────────────────

interface OnboardingChatProps {
  question: Question | null;
  answers: Record<string, AnswerValue>;
  history: string[];
  onSubmit: (value: AnswerValue) => void;
  onSkip: () => void;
  onBack: () => void;
  canGoBack: boolean;
  isTyping: boolean;
  allQuestions: Question[];
  aiCommentary?: string;
}

// ─── Typing indicator ─────────────────────────────────────────────────────────

function TypingDots() {
  return (
    <div style={{ display: 'flex', gap: '4px', alignItems: 'center', padding: '12px 0' }}>
      {[0, 1, 2].map(i => (
        <div
          key={i}
          style={{
            width: '7px',
            height: '7px',
            borderRadius: '50%',
            background: 'var(--purple)',
            animation: `pulse 1.2s ease-in-out ${i * 0.2}s infinite`,
            opacity: 0.6,
          }}
        />
      ))}
    </div>
  );
}

// ─── Answer tiles ─────────────────────────────────────────────────────────────

interface AnswerTilesProps {
  question: Question;
  onSubmit: (value: AnswerValue) => void;
  multiSelect?: boolean;
}

function AnswerTiles({ question, onSubmit, multiSelect }: AnswerTilesProps) {
  const [selected, setSelected] = useState<string[]>([]);

  const toggle = useCallback((id: string) => {
    if (!multiSelect) {
      setSelected([id]);
      setTimeout(() => onSubmit(id), 150);
      return;
    }
    setSelected(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  }, [multiSelect, onSubmit]);

  const handleContinue = useCallback(() => {
    if (selected.length === 0) return;
    onSubmit(multiSelect ? selected : selected[0]);
  }, [selected, multiSelect, onSubmit]);

  return (
    <div>
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))',
        gap: '12px',
        marginBottom: '16px',
      }}>
        {question.options?.map(opt => {
          const isSelected = selected.includes(opt.id);
          return (
            <button
              key={opt.id}
              onClick={() => toggle(opt.id)}
              style={{
                position: 'relative',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: '8px',
                padding: '14px',
                borderRadius: '12px',
                border: isSelected ? '2px solid var(--purple)' : '1.5px solid var(--border)',
                background: isSelected ? 'var(--purple-soft)' : 'var(--bg)',
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'all 0.15s',
                boxShadow: isSelected ? '0 0 0 3px rgba(200,64,10,0.08)' : 'none',
              }}
            >
              {/* Icon circle */}
              <div style={{
                width: '40px',
                height: '40px',
                borderRadius: '10px',
                background: isSelected ? 'var(--purple-light)' : 'var(--bg-secondary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '18px',
                color: isSelected ? 'var(--purple)' : 'var(--text-secondary)',
                flexShrink: 0,
              }}>
                {opt.icon ? opt.icon.charAt(0) : '●'}
              </div>

              <div>
                <div style={{ fontSize: '13px', fontWeight: 600, color: isSelected ? 'var(--purple-dark)' : 'var(--text-primary)', marginBottom: '2px' }}>
                  {opt.label}
                </div>
                {opt.description && (
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', lineHeight: 1.3 }}>
                    {opt.description}
                  </div>
                )}
              </div>

              {isSelected && (
                <div style={{
                  position: 'absolute',
                  top: '8px',
                  right: '8px',
                  width: '18px',
                  height: '18px',
                  borderRadius: '50%',
                  background: 'var(--purple)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                  <Check size={11} color="#fff" />
                </div>
              )}
            </button>
          );
        })}
      </div>

      {multiSelect && selected.length > 0 && (
        <button
          className="nx-btn nx-btn-primary"
          onClick={handleContinue}
          style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '10px 20px' }}
        >
          Continue <ChevronRight size={14} />
        </button>
      )}
    </div>
  );
}

// ─── Number answer ────────────────────────────────────────────────────────────

interface NumberAnswerProps {
  question: Question;
  onSubmit: (value: AnswerValue) => void;
}

function NumberAnswer({ question, onSubmit }: NumberAnswerProps) {
  const [value, setValue] = useState('');
  const quickPicks = [1, 2, 3, 5, 10];

  const handleSubmit = useCallback(() => {
    const num = parseInt(value, 10);
    if (!isNaN(num) && num > 0) onSubmit(num);
  }, [value, onSubmit]);

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
        <input
          className="nx-input"
          type="number"
          min="1"
          value={value}
          onChange={e => setValue(e.target.value)}
          placeholder={question.placeholder || '0'}
          onKeyDown={e => e.key === 'Enter' && handleSubmit()}
          autoFocus
          style={{
            fontSize: '28px',
            fontWeight: 700,
            padding: '10px 16px',
            width: '140px',
            textAlign: 'center',
            borderRadius: '10px',
          }}
        />
        {question.unit && (
          <span style={{ fontSize: '14px', color: 'var(--text-muted)', fontWeight: 500 }}>
            {question.unit}
          </span>
        )}
      </div>

      <div style={{ display: 'flex', gap: '8px', marginBottom: '16px', flexWrap: 'wrap' }}>
        {quickPicks.map(v => (
          <button
            key={v}
            onClick={() => { setValue(String(v)); setTimeout(() => onSubmit(v), 100); }}
            style={{
              padding: '6px 14px',
              borderRadius: '20px',
              border: '1.5px solid var(--border)',
              background: value === String(v) ? 'var(--purple-soft)' : 'var(--bg-secondary)',
              color: value === String(v) ? 'var(--purple)' : 'var(--text-secondary)',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'all 0.12s',
            }}
          >
            {v}
          </button>
        ))}
      </div>

      <button
        className="nx-btn nx-btn-primary"
        onClick={handleSubmit}
        disabled={!value || isNaN(Number(value))}
        style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '10px 20px' }}
      >
        Continue <ChevronRight size={14} />
      </button>
    </div>
  );
}

// ─── Text / URL answer ────────────────────────────────────────────────────────

interface TextAnswerProps {
  question: Question;
  onSubmit: (value: AnswerValue) => void;
}

function TextAnswer({ question, onSubmit }: TextAnswerProps) {
  const [value, setValue] = useState('');

  const handleSubmit = useCallback(() => {
    if (value.trim()) onSubmit(value.trim());
    else if (question.optional) onSubmit(null);
  }, [value, question.optional, onSubmit]);

  return (
    <div>
      <input
        className="nx-input"
        type={question.type === 'url' ? 'url' : 'text'}
        value={value}
        onChange={e => setValue(e.target.value)}
        placeholder={question.placeholder || ''}
        onKeyDown={e => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) handleSubmit();
        }}
        autoFocus
        style={{ padding: '12px 16px', fontSize: '15px', borderRadius: '10px', marginBottom: '12px' }}
      />
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <button
          className="nx-btn nx-btn-primary"
          onClick={handleSubmit}
          style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '10px 20px' }}
        >
          Continue <ChevronRight size={14} />
        </button>
        <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>or Cmd+Enter</span>
      </div>
    </div>
  );
}

// ─── Chat bubble helpers ──────────────────────────────────────────────────────

function ZeronBubble({ text }: { text: string }) {
  return (
    <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
      <div style={{
        width: '32px',
        height: '32px',
        borderRadius: '50%',
        background: 'var(--grad-sun-veggie)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        fontSize: '14px',
        color: '#fff',
        fontWeight: 700,
      }}>
        Z
      </div>
      <div style={{
        background: 'var(--bg-secondary)',
        border: '1px solid var(--border)',
        borderRadius: '0 12px 12px 12px',
        padding: '10px 14px',
        fontSize: '13px',
        color: 'var(--text-primary)',
        maxWidth: '80%',
        lineHeight: 1.5,
      }}>
        {text}
      </div>
    </div>
  );
}

function UserBubble({ value }: { value: AnswerValue }) {
  const display = Array.isArray(value) ? value.join(', ') : String(value ?? '');
  return (
    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
      <div style={{
        background: 'var(--grad-sun-veggie)',
        color: '#fff',
        borderRadius: '12px 12px 0 12px',
        padding: '10px 14px',
        fontSize: '13px',
        maxWidth: '70%',
        fontWeight: 500,
      }}>
        {display}
      </div>
    </div>
  );
}

// ─── Why we ask tooltip ───────────────────────────────────────────────────────

function WhyTooltip({ text }: { text: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <div style={{ position: 'relative', display: 'inline-block' }}>
      <button
        onMouseEnter={() => setVisible(true)}
        onMouseLeave={() => setVisible(false)}
        onClick={() => setVisible(v => !v)}
        style={{
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          color: 'var(--text-muted)',
          display: 'flex',
          alignItems: 'center',
          padding: '2px',
        }}
      >
        <Info size={14} />
      </button>
      {visible && (
        <div style={{
          position: 'absolute',
          bottom: 'calc(100% + 8px)',
          left: '50%',
          transform: 'translateX(-50%)',
          background: 'var(--text-primary)',
          color: '#fff',
          fontSize: '12px',
          lineHeight: 1.5,
          padding: '8px 12px',
          borderRadius: '8px',
          width: '220px',
          zIndex: 10,
          boxShadow: 'var(--shadow-lg)',
        }}>
          {text}
          <div style={{
            position: 'absolute',
            top: '100%',
            left: '50%',
            transform: 'translateX(-50%)',
            width: 0,
            height: 0,
            borderLeft: '6px solid transparent',
            borderRight: '6px solid transparent',
            borderTop: '6px solid var(--text-primary)',
          }} />
        </div>
      )}
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function OnboardingChat({
  question,
  answers,
  history,
  onSubmit,
  onSkip,
  onBack,
  canGoBack,
  isTyping,
  allQuestions,
  aiCommentary,
}: OnboardingChatProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom when question changes
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [question, isTyping]);

  // Past 5 Q&A pairs
  const recentHistory = history.slice(-5);

  return (
    <div style={{
      width: '60%',
      display: 'flex',
      flexDirection: 'column',
      height: '100%',
      borderRight: '1px solid var(--border)',
    }}>
      {/* Top bar */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '14px 24px',
        borderBottom: '1px solid var(--border-light)',
        minHeight: '52px',
        flexShrink: 0,
        background: 'var(--bg)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {canGoBack && (
            <button
              onClick={onBack}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: 'var(--text-muted)',
                fontSize: '13px',
                fontWeight: 500,
                padding: '4px 8px',
                borderRadius: '6px',
              }}
            >
              <ArrowLeft size={14} /> Back
            </button>
          )}
        </div>
        {question?.optional && (
          <button
            onClick={onSkip}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--text-muted)',
              fontSize: '12px',
              fontWeight: 500,
              textDecoration: 'underline',
              textUnderlineOffset: '3px',
              padding: '4px',
            }}
          >
            Skip this question
          </button>
        )}
      </div>

      {/* Chat area */}
      <div
        ref={scrollRef}
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '24px',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
        }}
      >
        {/* Past Q&A thread */}
        {recentHistory.map(qId => {
          const q = allQuestions.find(aq => aq.id === qId);
          const ans = answers[qId];
          if (!q || ans === undefined || ans === null) return null;
          return (
            <div key={qId} style={{ display: 'flex', flexDirection: 'column', gap: '8px', opacity: 0.65 }}>
              <ZeronBubble text={q.text} />
              <UserBubble value={ans} />
            </div>
          );
        })}

        {/* Current question */}
        {question && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
              <div style={{
                width: '36px',
                height: '36px',
                borderRadius: '50%',
                background: 'var(--grad-sun-veggie)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                fontSize: '14px',
                color: '#fff',
                fontWeight: 700,
              }}>
                Z
              </div>
              <div>
                {isTyping ? (
                  <TypingDots />
                ) : (
                  <div style={{
                    background: 'var(--bg-secondary)',
                    border: '1px solid var(--border)',
                    borderRadius: '0 12px 12px 12px',
                    padding: '14px 16px',
                    maxWidth: '440px',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', marginBottom: question.subtext ? '6px' : '0' }}>
                      <span style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.4 }}>
                        {question.text}
                      </span>
                      <WhyTooltip text={question.whyWeAsk} />
                    </div>
                    {question.subtext && (
                      <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                        {question.subtext}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>

            {aiCommentary && (
              <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start', marginTop: '-8px' }}>
                <div style={{ width: '32px', height: '32px', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '10px', color: 'transparent' }}>·</div>
                <div style={{
                  background: 'linear-gradient(135deg, var(--purple-soft), #f0f9ff)',
                  border: '1px solid var(--purple-light)',
                  borderRadius: '0 12px 12px 12px',
                  padding: '10px 14px',
                  fontSize: '13px',
                  color: 'var(--text-secondary)',
                  maxWidth: '80%',
                  lineHeight: 1.5,
                  fontStyle: 'italic',
                }}>
                  <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--purple)', display: 'block', marginBottom: '4px', fontStyle: 'normal', letterSpacing: '0.5px' }}>ZERON AI</span>
                  {aiCommentary}
                </div>
              </div>
            )}

            {/* Answer input area */}
            {!isTyping && (
              <div style={{ paddingLeft: '46px' }}>
                {(question.type === 'single_choice' || question.type === 'multi_choice') && (
                  <AnswerTiles
                    question={question}
                    onSubmit={onSubmit}
                    multiSelect={question.type === 'multi_choice'}
                  />
                )}
                {question.type === 'number' && (
                  <NumberAnswer question={question} onSubmit={onSubmit} />
                )}
                {(question.type === 'text' || question.type === 'url') && (
                  <TextAnswer question={question} onSubmit={onSubmit} />
                )}
              </div>
            )}
          </div>
        )}

        {/* All done state */}
        {!question && !isTyping && (
          <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--text-muted)' }}>
            <Loader2 size={24} style={{ animation: 'spin 1s linear infinite', marginBottom: '8px' }} />
            <p style={{ fontSize: '14px' }}>Analyzing your answers...</p>
          </div>
        )}
      </div>
    </div>
  );
}
