import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Sparkles, Send, Loader2, ChevronRight, ChevronLeft,
  Zap, MessageCircle, TrendingUp, RefreshCw,
  ShoppingBag, Package, Download, Settings,
} from 'lucide-react';
import api from '../../services/api';

type RailMode = 'actions' | 'chat';

interface RailMessage {
  id: string;
  role: 'user' | 'ai';
  text: string;
  ts: number;
}

interface AiSuggestion {
  id: string;
  label: string;
  title: string;
  desc?: string;
  prompt: string;
}

const SUGGESTIONS_BY_VIEW: Record<string, AiSuggestion[]> = {
  dashboard: [
    { id: 'd1', label: 'Insight',   title: 'Summarize today\'s operations',     desc: 'Key KPIs + anomalies', prompt: 'Give me a 4-bullet summary of today\'s operations: revenue, orders, SLA risk, returns.' },
    { id: 'd2', label: 'Forecast',  title: 'Forecast tomorrow\'s order volume',  desc: 'Based on last 14d',    prompt: 'Using the last 14 days of order data, forecast tomorrow\'s volume and flag any channels likely to spike.' },
    { id: 'd3', label: 'Action',    title: 'Draft a daily stand-up note',        desc: 'Ready to paste',       prompt: 'Draft a 5-line daily stand-up update covering today\'s revenue, at-risk orders, and one thing the team should focus on.' },
  ],
  orders: [
    { id: 'o1', label: 'Triage',    title: 'Prioritize at-risk orders',          desc: 'Top 5 by SLA',         prompt: 'Prioritize the top 5 at-risk orders by SLA deadline and suggest next action for each.' },
    { id: 'o2', label: 'Message',   title: 'Draft delay-apology message',        desc: 'For late orders',      prompt: 'Write a polite customer message for orders shipping 1-2 days late. Keep it under 60 words.' },
    { id: 'o3', label: 'Analysis',  title: 'Why are orders stalled?',            desc: 'Pattern search',       prompt: 'Find patterns in orders stuck in PROCESSING for > 24h. Group by channel and reason.' },
  ],
  customers: [
    { id: 'c1', label: 'Retention', title: 'Churn risk this month',              desc: 'Dormant 60+ days',     prompt: 'Identify customers at churn risk (no order in 60+ days with prior loyalty) and suggest a retention offer.' },
    { id: 'c2', label: 'Growth',    title: 'Suggest upsell segments',            desc: 'RFM Champions',        prompt: 'List 3 upsell opportunities targeting RFM Champions — product, reason, expected lift.' },
  ],
  products: [
    { id: 'p1', label: 'SEO',       title: 'Generate SEO descriptions',          desc: 'For 10 products',      prompt: 'Draft SEO-optimized descriptions for the 10 most-viewed products missing meta-description.' },
    { id: 'p2', label: 'Pricing',   title: 'Review pricing competitiveness',     desc: 'vs channel averages',  prompt: 'Flag products priced >15% above channel averages and suggest a defensible correction.' },
  ],
  finance: [
    { id: 'f1', label: 'GST',       title: 'Pre-validate GSTR-1',                desc: 'Catch errors before filing', prompt: 'Pre-validate this month\'s GSTR-1 and list any rows with missing GSTIN, wrong HSN, or tax mismatch.' },
    { id: 'f2', label: 'Recon',     title: 'Flag unreconciled settlements',      desc: 'Payout gaps',          prompt: 'Find settlements from the last 30 days where platform-paid vs order-value differs by > ₹100.' },
  ],
  returns: [
    { id: 'r1', label: 'QC',        title: 'Predict QC grade',                   desc: 'From reason code',     prompt: 'Predict the likely QC grade for open return requests based on reason codes and product condition notes.' },
    { id: 'r2', label: 'Prevent',   title: 'Top return drivers',                 desc: 'Last 90 days',         prompt: 'Show the top 5 return-reason clusters over the last 90 days and one mitigation per cluster.' },
  ],
  inventory: [
    { id: 'i1', label: 'Reorder',   title: 'Reorder recommendations',            desc: 'Low-stock SKUs',       prompt: 'Which SKUs should be reordered in the next 7 days? Factor in velocity and vendor lead time.' },
  ],
  _default: [
    { id: 'g1', label: 'Ask',       title: 'What needs my attention?',           desc: 'Cross-module scan',    prompt: 'Scan across all modules and surface the 3 most urgent items that need my attention right now.' },
    { id: 'g2', label: 'Summary',   title: 'Weekly business summary',            desc: 'Exec format',          prompt: 'Draft an executive summary for the last 7 days: revenue, orders, top channels, key risks.' },
  ],
};

const SUGGESTED_PROMPTS = [
  'What are my top 3 risks today?',
  'Summarize last 7 days performance',
  'Which orders need immediate action?',
  'Show revenue vs target this month',
];

const STORAGE_KEY = 'nx_ai_rail_messages';
const STORAGE_COLLAPSED = 'nx_ai_rail_collapsed';
const STORAGE_MODE = 'nx_ai_rail_mode';

function getSuggestions(view: string): AiSuggestion[] {
  return SUGGESTIONS_BY_VIEW[view] || SUGGESTIONS_BY_VIEW._default;
}

interface AiRailProps {
  currentView: string;
  collapsed: boolean;
  onToggle: () => void;
}

export default function AiRail({ currentView, collapsed, onToggle }: AiRailProps) {
  const [mode, setMode] = useState<RailMode>(() => {
    try { return (localStorage.getItem(STORAGE_MODE) as RailMode) || 'actions'; } catch { return 'actions'; }
  });
  const [messages, setMessages] = useState<RailMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) setMessages(JSON.parse(saved));
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-40))); } catch { /* quota */ }
  }, [messages]);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_MODE, mode); } catch { /* ignore */ }
  }, [mode]);

  useEffect(() => {
    if (mode === 'chat') {
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
    }
  }, [messages, loading, mode]);

  useEffect(() => {
    const handler = () => {
      if (collapsed) onToggle();
      setMode('chat');
    };
    window.addEventListener('zeron:open', handler);
    return () => window.removeEventListener('zeron:open', handler);
  }, [collapsed, onToggle]);

  const openWithMode = (m: RailMode) => {
    setMode(m);
    if (collapsed) onToggle();
  };

  const send = useCallback(async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;
    const userMsg: RailMessage = { id: `u-${Date.now()}`, role: 'user', text: trimmed, ts: Date.now() };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setLoading(true);
    try {
      const res = await api.zeron.chat(trimmed, { page: currentView });
      const reply = (res as any)?.response || (res as any)?.answer || (res as any)?.text || 'I couldn\'t find an answer just now.';
      setMessages(prev => [...prev, { id: `a-${Date.now()}`, role: 'ai', text: reply, ts: Date.now() }]);
    } catch {
      setMessages(prev => [...prev, {
        id: `a-${Date.now()}`, role: 'ai',
        text: 'Zeron is unreachable right now. Try again in a moment.',
        ts: Date.now(),
      }]);
    } finally {
      setLoading(false);
    }
  }, [currentView, loading]);

  const handleSuggestion = (s: AiSuggestion) => {
    setMode('chat');
    if (collapsed) onToggle();
    send(s.prompt);
  };

  const clearChat = () => {
    setMessages([]);
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
  };

  const goTo = (view: string) => {
    window.dispatchEvent(new CustomEvent('navigate', { detail: { view } }));
  };

  const suggestions = getSuggestions(currentView);

  // ───── Collapsed rail ─────────────────────────────────────────
  if (collapsed) {
    return (
      <aside className="nx-rail nx-rail-collapsed">
        <button
          className="nx-rail-collapsed-btn primary"
          onClick={onToggle}
          title="Open Zeron AI"
          aria-label="Open Zeron AI"
        >
          <Sparkles size={16} />
        </button>
        <button
          className="nx-rail-collapsed-btn"
          onClick={() => openWithMode('actions')}
          title="Quick Actions"
          aria-label="Quick Actions"
        >
          <Zap size={16} />
        </button>
        <button
          className="nx-rail-collapsed-btn"
          onClick={() => openWithMode('chat')}
          title="Chat with Zeron"
          aria-label="Chat with Zeron"
        >
          <MessageCircle size={16} />
        </button>
        <div style={{ flex: 1 }} />
        <button
          className="nx-rail-collapsed-btn"
          onClick={onToggle}
          title="Expand panel"
          aria-label="Expand panel"
        >
          <ChevronLeft size={16} />
        </button>
      </aside>
    );
  }

  // ───── Expanded rail ──────────────────────────────────────────
  return (
    <aside className="nx-rail" style={{ width: 'var(--right-panel-width)' }}>
      {/* Header */}
      <div className="nx-rail-head">
        <div style={{
          width: 28, height: 28, borderRadius: 8,
          background: 'var(--grad-sun-veggie)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff',
          flexShrink: 0,
        }}>
          <Sparkles size={14} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="nx-rail-head-title">Zeron AI</div>
          <div className="nx-rail-head-sub">
            {currentView === 'dashboard' ? 'Overview context' : `${currentView} context`}
          </div>
        </div>
        <button
          className="nx-rail-collapsed-btn"
          onClick={onToggle}
          title="Collapse panel"
          aria-label="Collapse panel"
          style={{ width: 28, height: 28, borderRadius: 8 }}
        >
          <ChevronRight size={14} />
        </button>
      </div>

      {/* Mode tabs */}
      <div style={{
        display: 'flex', borderBottom: '1px solid var(--border-light)',
        background: 'var(--bg)', flexShrink: 0,
      }}>
        <button
          onClick={() => setMode('actions')}
          style={{
            flex: 1, padding: '9px 0', fontSize: '12px', fontWeight: 600,
            background: 'none', border: 'none', cursor: 'pointer',
            borderBottom: mode === 'actions' ? '2px solid var(--purple)' : '2px solid transparent',
            color: mode === 'actions' ? 'var(--purple)' : 'var(--text-muted)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
            transition: 'color 0.15s',
          }}
        >
          <Zap size={12} /> Quick Actions
        </button>
        <button
          onClick={() => setMode('chat')}
          style={{
            flex: 1, padding: '9px 0', fontSize: '12px', fontWeight: 600,
            background: 'none', border: 'none', cursor: 'pointer',
            borderBottom: mode === 'chat' ? '2px solid var(--purple)' : '2px solid transparent',
            color: mode === 'chat' ? 'var(--purple)' : 'var(--text-muted)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
            transition: 'color 0.15s',
          }}
        >
          <MessageCircle size={12} /> Chat
        </button>
      </div>

      {/* Body */}
      <div className="nx-rail-body">

        {/* ── Quick Actions panel ── */}
        {mode === 'actions' && (
          <div style={{ flex: 1, overflowY: 'auto', paddingBottom: 12 }}>
            <div className="nx-rail-section">
              <Sparkles size={11} /> AI Suggestions
            </div>
            {suggestions.map(s => (
              <button
                key={s.id}
                className="nx-ai-card"
                onClick={() => handleSuggestion(s)}
              >
                <div className="nx-ai-card-label">
                  <TrendingUp size={10} /> {s.label}
                </div>
                <div className="nx-ai-card-title">{s.title}</div>
                {s.desc && <div className="nx-ai-card-desc">{s.desc}</div>}
              </button>
            ))}

            <div className="nx-rail-section" style={{ marginTop: 6 }}>
              <Zap size={11} /> Quick Navigate
            </div>
            <div className="nx-quick-grid">
              <button className="nx-quick-btn" onClick={() => goTo('orders')}>
                <ShoppingBag /> Orders
              </button>
              <button className="nx-quick-btn" onClick={() => goTo('inventory')}>
                <Package /> Inventory
              </button>
              <button className="nx-quick-btn" onClick={() => goTo('reports')}>
                <Download /> Reports
              </button>
              <button className="nx-quick-btn" onClick={() => goTo('settings')}>
                <Settings /> Settings
              </button>
            </div>
          </div>
        )}

        {/* ── Chat panel ── */}
        {mode === 'chat' && (
          <div className="nx-rail-chat" style={{ flex: 1 }}>
            <div className="nx-rail-section" style={{ justifyContent: 'space-between', padding: '10px 12px 4px' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <MessageCircle size={11} /> Chat with Zeron
              </span>
              {messages.length > 0 && (
                <button
                  onClick={clearChat}
                  title="Clear conversation"
                  style={{
                    background: 'transparent', border: 'none', cursor: 'pointer',
                    color: 'var(--text-muted)', padding: 2, display: 'inline-flex',
                  }}
                >
                  <RefreshCw size={11} />
                </button>
              )}
            </div>

            <div ref={scrollRef} className="nx-rail-chat-messages">
              {messages.length === 0 && (
                <>
                  <div className="nx-rail-chat-bubble ai" style={{ color: 'var(--text-muted)' }}>
                    Ask anything about your {currentView === 'dashboard' ? 'business' : currentView}, or try a suggestion below.
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
                    {SUGGESTED_PROMPTS.map((p, i) => (
                      <button
                        key={i}
                        onClick={() => send(p)}
                        style={{
                          textAlign: 'left', background: 'var(--bg)', border: '1px solid var(--border)',
                          borderRadius: 8, padding: '7px 10px', fontSize: '11.5px',
                          color: 'var(--text-secondary)', cursor: 'pointer',
                          transition: 'border-color 0.15s, color 0.15s',
                        }}
                        onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = 'rgba(124,58,237,0.4)'; (e.currentTarget as HTMLButtonElement).style.color = 'var(--purple)'; }}
                        onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--border)'; (e.currentTarget as HTMLButtonElement).style.color = 'var(--text-secondary)'; }}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {messages.map(m => (
                <div key={m.id} className={`nx-rail-chat-bubble ${m.role}`}>
                  {m.text}
                </div>
              ))}
              {loading && (
                <div className="nx-rail-chat-bubble ai" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Loader2 size={12} className="animate-spin" /> Thinking…
                </div>
              )}
            </div>

            <form
              className="nx-rail-chat-input"
              onSubmit={e => { e.preventDefault(); send(input); }}
            >
              <input
                value={input}
                onChange={e => setInput(e.target.value)}
                placeholder="Ask Zeron anything…"
                disabled={loading}
              />
              <button
                type="submit"
                className="nx-rail-chat-send"
                disabled={!input.trim() || loading}
                title="Send"
                aria-label="Send message"
              >
                {loading ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              </button>
            </form>
          </div>
        )}
      </div>
    </aside>
  );
}

// ─── Persistence helpers ─────────────────────────────────────────
export function loadRailCollapsed(): boolean {
  try {
    const v = localStorage.getItem(STORAGE_COLLAPSED);
    return v === null ? true : v === '1';
  } catch { return true; }
}
export function saveRailCollapsed(v: boolean) {
  try { localStorage.setItem(STORAGE_COLLAPSED, v ? '1' : '0'); } catch { /* ignore */ }
}
