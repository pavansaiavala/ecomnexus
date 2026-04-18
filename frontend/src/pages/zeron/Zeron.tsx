import { useState, useEffect, useRef, useCallback } from 'react';
import { Loader2, Send, TrendingUp, AlertCircle, CheckCircle, Clock, BrainCircuit, Sparkles, Lightbulb, BarChart3 } from 'lucide-react';
import api from '../../services/api';
import type { ZeronUsage, ZeronTask } from '../../types';

interface Message {
  role: 'user' | 'ai';
  text: string;
  sources?: { type: string; id: string; label: string }[];
  error?: boolean;
  taskId?: string;
}

interface GrowthInsight {
  title: string;
  impact: 'HIGH' | 'MEDIUM' | 'LOW';
  action: string;
  category: string;
}

const SUGGESTIONS = [
  'Which orders are at risk of SLA breach today?',
  'What are my top 5 selling SKUs this month?',
  'Summarize pending NDR cases needing action',
  'Which customers are at risk of churning?',
  'What is my revenue forecast for next week?',
  'Analyze my inventory turnover rate',
  'Suggest optimal reorder points for low stock items',
  'Identify fraudulent orders in the last 30 days',
];

const cardStyle = { background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)' };

const TASK_STATUS_COLORS: Record<string, { bg: string; color: string; icon: any }> = {
  COMPLETED: { bg: 'rgba(34,197,94,0.1)', color: 'var(--green)', icon: CheckCircle },
  PENDING:   { bg: 'rgba(245,158,11,0.1)', color: 'var(--amber)', icon: Clock },
  RUNNING:   { bg: 'rgba(59,130,246,0.1)', color: 'var(--blue)', icon: Loader2 },
  FAILED:    { bg: 'rgba(239,68,68,0.1)',  color: 'var(--red)', icon: AlertCircle },
};

// ─── Typing Effect Hook ───────────────────────────────────────────────────────
function useTypingEffect(text: string, speed: number = 15) {
  const [displayedText, setDisplayedText] = useState('');
  const [isComplete, setIsComplete] = useState(false);

  useEffect(() => {
    if (!text) return;
    setDisplayedText('');
    setIsComplete(false);
    let i = 0;
    const timer = setInterval(() => {
      if (i < text.length) {
        setDisplayedText(text.slice(0, i + 1));
        i++;
      } else {
        setIsComplete(true);
        clearInterval(timer);
      }
    }, speed);
    return () => clearInterval(timer);
  }, [text, speed]);

  return { displayedText, isComplete };
}

// ─── Animated Message Component ───────────────────────────────────────────────
function AnimatedMessage({ text, isNew }: { text: string; isNew: boolean }) {
  const { displayedText, isComplete } = useTypingEffect(isNew ? text : '', 12);
  return <>{isNew ? displayedText || '...' : text}</>;
}

// ─── Insight Card Component ───────────────────────────────────────────────────
function InsightCard({ insight, index }: { insight: GrowthInsight; index: number }) {
  const impactColors = {
    HIGH: { bg: 'rgba(239,68,68,0.08)', color: 'var(--red)', border: 'rgba(239,68,68,0.2)' },
    MEDIUM: { bg: 'rgba(245,158,11,0.08)', color: 'var(--amber)', border: 'rgba(245,158,11,0.2)' },
    LOW: { bg: 'rgba(34,197,94,0.08)', color: 'var(--green)', border: 'rgba(34,197,94,0.2)' },
  };
  const colors = impactColors[insight.impact];
  
  return (
    <div style={{ 
      padding: '16px', 
      background: colors.bg, 
      borderRadius: '12px',
      border: `1px solid ${colors.border}`,
      animation: `slideIn 0.3s ease-out ${index * 0.1}s both`,
    }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Lightbulb size={16} style={{ color: colors.color }} />
          <span style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--text-primary)' }}>{insight.title}</span>
        </div>
        <span style={{ 
          fontSize: '9px', fontWeight: 700, padding: '2px 8px', borderRadius: '12px',
          background: colors.color, color: '#fff', textTransform: 'uppercase'
        }}>
          {insight.impact}
        </span>
      </div>
      <p style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>{insight.action}</p>
      <div style={{ marginTop: '8px', display: 'flex', gap: '6px' }}>
        <span style={{ fontSize: '10px', padding: '2px 6px', borderRadius: '4px', background: 'rgba(0,0,0,0.05)', color: 'var(--text-muted)' }}>
          {insight.category}
        </span>
      </div>
    </div>
  );
}

// ─── Main Zeron Component ─────────────────────────────────────────────────────
export default function Zeron() {
  const [messages, setMessages] = useState<Message[]>([
    { 
      role: 'ai', 
      text: "Hello! I'm Zeron, your AI-powered commerce assistant. I have real-time access to your orders, inventory, customers, and business analytics. Ask me anything!" 
    }
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [insights, setInsights] = useState<{
    insights: string[];
    opportunities: GrowthInsight[];
    summary: string;
    metrics?: Record<string, number>;
  } | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(true);
  const [usage, setUsage] = useState<ZeronUsage | null>(null);
  const [tasks, setTasks] = useState<ZeronTask[]>([]);
  const [lastMessageIndex, setLastMessageIndex] = useState<number | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // ─── Fetch Tasks ────────────────────────────────────────────────────────────
  const fetchTasks = useCallback(async () => {
    try {
      const response = await api.zeron.getTasks({ page_size: 10, ordering: '-created_at' });
      setTasks(response.results || []);
    } catch (error) {
      console.error('Failed to fetch tasks:', error);
    }
  }, []);

  // ─── Initial Data Load ──────────────────────────────────────────────────────
  useEffect(() => {
    const loadInitialData = async () => {
      setInsightsLoading(true);
      try {
        // Fetch growth insights with REAL API call
        const insightsData = await api.zeron.getGrowthInsights();
        setInsights(insightsData as any);
      } catch (error) {
        console.error('Failed to load growth insights:', error);
        setInsights(null);
      } finally {
        setInsightsLoading(false);
      }

      // Fetch usage stats
      try {
        const usageData = await api.zeron.getUsage();
        setUsage(usageData);
      } catch (error) {
        console.error('Failed to load usage:', error);
      }

      // Fetch task history
      fetchTasks();
    };

    loadInitialData();
  }, [fetchTasks]);

  // ─── Scroll to Bottom ───────────────────────────────────────────────────────
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // ─── Handle Send Message ────────────────────────────────────────────────────
  const handleSend = useCallback(async (text?: string) => {
    const question = (text !== undefined ? text : input).trim();
    if (!question || loading) return;

    // Add user message
    const userMessageIndex = messages.length;
    setMessages(prev => [...prev, { role: 'user', text: question }]);
    setInput('');
    setLoading(true);
    setLastMessageIndex(userMessageIndex + 1);

    try {
      // REAL API CALL to /zeron/chat/
      const response = await api.zeron.chat(question);
      
      // Add AI response
      setMessages(prev => [...prev, { 
        role: 'ai', 
        text: response.answer, 
        sources: response.sources || [],
        taskId: response.task_id,
      }]);

      // Refresh tasks and usage
      fetchTasks();
      try {
        const newUsage = await api.zeron.getUsage();
        setUsage(newUsage);
      } catch {}
    } catch (e: any) {
      const status = e?.response?.status;
      const errorMessage = status === 429 
        ? 'Rate limit reached. Please wait a moment before trying again.'
        : status === 503 
        ? 'Zeron AI is temporarily unavailable. Please try again in a few moments.'
        : status === 401
        ? 'Authentication required. Please log in again.'
        : 'Sorry, I encountered an error processing your request. Please try again.';
      
      setMessages(prev => [...prev, {
        role: 'ai', 
        error: true,
        text: errorMessage,
      }]);
    } finally {
      setLoading(false);
    }
  }, [input, loading, messages.length, fetchTasks]);

  // ─── Submit Task Directly ───────────────────────────────────────────────────
  const submitTask = useCallback(async (taskType: string, inputData: any) => {
    setLoading(true);
    try {
      const response = await api.zeron.submitTask({
        task_type: taskType,
        input_json: inputData,
      });
      
      setMessages(prev => [...prev, {
        role: 'ai',
        text: `I've started a ${taskType} task for you. Task ID: ${response.id}. You can track its progress in the Task History panel.`,
        taskId: String(response.id),
      }]);
      
      fetchTasks();
    } catch (error) {
      setMessages(prev => [...prev, {
        role: 'ai',
        error: true,
        text: 'Failed to submit task. Please try again.',
      }]);
    } finally {
      setLoading(false);
    }
  }, [fetchTasks]);

  return (
    <div className="animate-fade-in" style={{ display: 'grid', gridTemplateColumns: '1fr 360px', gap: '20px', height: 'calc(100vh - 100px)' }}>
      {/* Chat Panel */}
      <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {/* Header */}
        <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(0,0,0,0.06)', display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: 'linear-gradient(135deg, #ff6b35, #f59e0b)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <BrainCircuit size={18} style={{ color: '#fff' }} />
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: '14px' }}>Zeron AI Assistant</div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--green)' }} />
              Connected to live data
            </div>
          </div>
        </div>

        {/* Messages */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {messages.map((msg, i) => (
            <div key={i} style={{ display: 'flex', justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start', animation: 'fadeIn 0.2s ease-out' }}>
              {msg.role === 'ai' && (
                <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: 'linear-gradient(135deg, #ff6b35, #f59e0b)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px', fontWeight: 700, color: '#fff', flexShrink: 0, marginRight: '10px', marginTop: '4px' }}>
                  Z
                </div>
              )}
              <div style={{
                maxWidth: '85%', 
                padding: '14px 18px', 
                borderRadius: msg.role === 'user' ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
                background: msg.role === 'user' ? 'var(--orange)' : msg.error ? 'rgba(239,68,68,0.08)' : '#f8f8f6',
                color: msg.role === 'user' ? '#fff' : msg.error ? 'var(--red)' : 'var(--text-primary)',
                fontSize: '14px', 
                lineHeight: 1.6,
                border: msg.error ? '1px solid rgba(239,68,68,0.2)' : 'none',
                boxShadow: msg.role === 'user' ? '0 2px 8px rgba(255,107,53,0.25)' : 'none',
              }}>
                <p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>
                  {msg.role === 'ai' ? (
                    <AnimatedMessage text={msg.text} isNew={i === lastMessageIndex} />
                  ) : msg.text}
                </p>
                {msg.sources && msg.sources.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '12px', paddingTop: '12px', borderTop: '1px solid rgba(0,0,0,0.08)' }}>
                    <span style={{ fontSize: '10px', color: 'var(--text-muted)', alignSelf: 'center' }}>Sources:</span>
                    {msg.sources.map((s, si) => (
                      <span key={si} style={{ fontSize: '10px', fontFamily: 'var(--mono)', padding: '3px 8px', borderRadius: '4px', background: 'rgba(0,0,0,0.06)', color: 'var(--text-secondary)' }}>
                        {s.type}:{s.label}
                      </span>
                    ))}
                  </div>
                )}
                {msg.taskId && (
                  <div style={{ marginTop: '10px', fontSize: '11px', color: 'var(--text-muted)' }}>
                    Task ID: <span style={{ fontFamily: 'var(--mono)' }}>{msg.taskId}</span>
                  </div>
                )}
              </div>
            </div>
          ))}
          {loading && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', animation: 'fadeIn 0.2s ease-out' }}>
              <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: 'linear-gradient(135deg,#ff6b35,#f59e0b)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px', fontWeight: 700, color: '#fff' }}>Z</div>
              <div style={{ display: 'flex', gap: '4px', padding: '14px 18px', background: '#f8f8f6', borderRadius: '18px 18px 18px 4px' }}>
                {[0, 1, 2].map(d => (
                  <div key={d} style={{ width: '7px', height: '7px', borderRadius: '50%', background: 'var(--text-muted)', animation: `bounce 1.4s ease-in-out ${d * 0.16}s infinite` }} />
                ))}
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Suggestions */}
        {messages.length <= 1 && !loading && (
          <div style={{ padding: '0 20px 16px' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '10px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Suggested Questions</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px' }}>
              {SUGGESTIONS.slice(0, 4).map((s, i) => (
                <button key={i} onClick={() => { setInput(s); handleSend(s); }}
                  style={{ 
                    padding: '10px 14px', 
                    borderRadius: '10px', 
                    border: '1px solid var(--cream3)', 
                    background: '#fff', 
                    fontSize: '12px', 
                    color: 'var(--text-secondary)', 
                    cursor: 'pointer', 
                    fontFamily: 'var(--font)',
                    textAlign: 'left',
                    transition: 'all 0.15s',
                    ':hover': { borderColor: 'var(--orange)', color: 'var(--orange)' }
                  }}>
                  <Sparkles size={12} style={{ display: 'inline', marginRight: '6px', color: 'var(--orange)' }} />
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Usage Bar */}
        {usage && (
          <div style={{ padding: '10px 20px', borderTop: '1px solid rgba(0,0,0,0.06)', fontSize: '11px', color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--cream)' }}>
            <div style={{ display: 'flex', gap: '16px' }}>
              <span>Today: {usage.tasks_today || 0} tasks</span>
              <span>{(usage.tokens_today || 0).toLocaleString()} tokens</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div style={{ width: '100px', height: '4px', background: 'rgba(0,0,0,0.1)', borderRadius: '2px', overflow: 'hidden' }}>
                <div style={{ width: `${Math.min(((usage.monthly_used || 0) / (usage.monthly_limit || 1)) * 100, 100)}%`, height: '100%', background: 'var(--orange)', borderRadius: '2px' }} />
              </div>
              <span>{(usage.monthly_used || 0).toLocaleString()} / {(usage.monthly_limit || 0).toLocaleString()}</span>
            </div>
          </div>
        )}

        {/* Input */}
        <div style={{ padding: '16px 20px', borderTop: '1px solid rgba(0,0,0,0.06)', display: 'flex', gap: '12px', background: '#fff' }}>
          <input
            value={input} 
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
            placeholder="Ask anything about your business..."
            disabled={loading}
            style={{ flex: 1, padding: '12px 18px', borderRadius: '24px', border: '1px solid var(--card-border)', fontSize: '14px', background: loading ? 'var(--cream)' : '#fff', fontFamily: 'var(--font)', outline: 'none', transition: 'border-color 0.15s', ':focus': { borderColor: 'var(--orange)' } }}
          />
          <button onClick={() => handleSend()} disabled={!input.trim() || loading}
            style={{ width: '44px', height: '44px', borderRadius: '50%', background: input.trim() && !loading ? 'var(--orange)' : 'var(--cream2)', border: 'none', cursor: input.trim() && !loading ? 'pointer' : 'not-allowed', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all 0.15s', boxShadow: input.trim() && !loading ? '0 2px 8px rgba(255,107,53,0.35)' : 'none' }}>
            {loading ? <Loader2 size={18} className="animate-spin" style={{ color: 'var(--text-muted)' }} /> : <Send size={18} style={{ color: input.trim() ? '#fff' : 'var(--text-muted)', marginLeft: '2px' }} />}
          </button>
        </div>
      </div>

      {/* Right Panel — Growth Insights + Task History */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', overflowY: 'auto' }}>
        {/* Growth Insights */}
        <div style={cardStyle}>
          <div style={{ padding: '18px', borderBottom: '1px solid rgba(0,0,0,0.06)', display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ width: '32px', height: '32px', borderRadius: '10px', background: 'linear-gradient(135deg,#ff6b35,#f59e0b)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <TrendingUp size={16} style={{ color: '#fff' }} />
            </div>
            <div>
              <div style={{ fontWeight: 700, fontSize: '14px' }}>Growth Insights</div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>AI-powered opportunities</div>
            </div>
          </div>
          <div style={{ padding: '18px' }}>
            {insightsLoading ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {[0, 1, 2].map(i => (
                  <div key={i} style={{ height: '80px', borderRadius: '10px', background: 'var(--cream2)', animation: 'pulse 1.5s ease-in-out infinite', animationDelay: `${i * 0.2}s` }} />
                ))}
              </div>
            ) : !insights ? (
              <div style={{ textAlign: 'center', padding: '24px 0' }}>
                <AlertCircle size={32} style={{ color: 'var(--text-muted)', marginBottom: '10px' }} />
                <p style={{ fontSize: '12.5px', color: 'var(--text-muted)' }}>Could not load insights.</p>
                <button onClick={() => window.location.reload()} style={{ marginTop: '10px', padding: '6px 14px', background: 'var(--cream2)', border: '1px solid var(--cream3)', borderRadius: '6px', fontSize: '12px', cursor: 'pointer' }}>Retry</button>
              </div>
            ) : (
              <>
                {insights.summary && (
                  <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '16px', lineHeight: 1.6, padding: '12px', background: 'var(--cream)', borderRadius: '8px' }}>
                    {insights.summary}
                  </p>
                )}
                
                {/* Metrics */}
                {insights.metrics && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px', marginBottom: '16px' }}>
                    {Object.entries(insights.metrics).slice(0, 4).map(([key, value]) => (
                      <div key={key} style={{ padding: '10px', background: 'var(--cream)', borderRadius: '8px', textAlign: 'center' }}>
                        <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{key.replace(/_/g, ' ')}</div>
                        <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--orange)' }}>
                          {typeof value === 'number' ? value.toLocaleString() : value}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Opportunities */}
                {insights.opportunities?.map((op, i) => (
                  <InsightCard key={i} insight={op} index={i} />
                ))}
                
                {/* General Insights */}
                {insights.insights?.length > 0 && (
                  <div style={{ marginTop: '16px', padding: '12px', background: 'rgba(59,130,246,0.05)', borderRadius: '8px', border: '1px solid rgba(59,130,246,0.1)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '8px' }}>
                      <BarChart3 size={14} style={{ color: 'var(--blue)' }} />
                      <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--blue)', textTransform: 'uppercase' }}>Key Observations</span>
                    </div>
                    <ul style={{ paddingLeft: '16px', fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.8, margin: 0 }}>
                      {insights.insights.slice(0, 3).map((ins, i) => <li key={i}>{ins}</li>)}
                    </ul>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Task History */}
        <div style={{ ...cardStyle, flex: 1 }}>
          <div style={{ padding: '16px 18px', borderBottom: '1px solid rgba(0,0,0,0.06)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: '14px' }}>Task History</div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Last {tasks.length} Zeron tasks</div>
            </div>
            <button onClick={fetchTasks} style={{ background: 'var(--cream2)', border: '1px solid var(--cream3)', borderRadius: '6px', padding: '6px 10px', cursor: 'pointer', fontSize: '11px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <RefreshCw size={11} /> Refresh
            </button>
          </div>
          <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {tasks.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '32px 0' }}>
                <Clock size={24} style={{ color: 'var(--text-muted)', marginBottom: '8px' }} />
                <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>No tasks yet</p>
              </div>
            ) : tasks.map((t, i) => {
              const sc = TASK_STATUS_COLORS[t.status] || { bg: 'var(--cream2)', color: 'var(--text-muted)', icon: Clock };
              const StatusIcon = sc.icon;
              return (
                <div key={t.id} style={{ 
                  padding: '12px 14px', 
                  background: 'var(--cream)', 
                  borderRadius: '10px',
                  border: '1px solid transparent',
                  animation: `slideIn 0.2s ease-out ${i * 0.05}s both`,
                  ':hover': { borderColor: 'var(--card-border)' }
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <StatusIcon size={12} style={{ color: sc.color }} className={t.status === 'RUNNING' ? 'animate-spin' : ''} />
                      <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>{(t.task_type || 'CHAT').replace(/_/g, ' ')}</span>
                    </div>
                    <span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 8px', borderRadius: '12px', background: sc.bg, color: sc.color }}>{t.status}</span>
                  </div>
                  <p style={{ fontSize: '12px', color: 'var(--text-primary)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 500 }}>
                    {t.prompt || '—'}
                  </p>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '8px', fontSize: '10px', color: 'var(--text-muted)' }}>
                    <span>{t.created_at ? new Date(t.created_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' }) : '—'}</span>
                    {t.tokens_used && <span>{t.tokens_used.toLocaleString()} tokens</span>}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Usage footer */}
          {usage && (
            <div style={{ padding: '12px 16px', borderTop: '1px solid rgba(0,0,0,0.05)', fontSize: '11px', color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between', background: 'var(--cream)' }}>
              <span>{(usage.total_tasks || 0).toLocaleString()} total tasks</span>
              <span>{(usage.total_tokens || 0).toLocaleString()} total tokens</span>
            </div>
          )}
        </div>
      </div>

      <style>{`
        @keyframes bounce {
          0%, 80%, 100% { transform: translateY(0); }
          40% { transform: translateY(-6px); }
        }
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(5px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes slideIn {
          from { opacity: 0; transform: translateX(-10px); }
          to { opacity: 1; transform: translateX(0); }
        }
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.5; }
        }
      `}</style>
    </div>
  );
}
