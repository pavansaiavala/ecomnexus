import { useState, useEffect, useRef, useCallback } from 'react';
import { 
  MessageSquare, X, Send, Loader2, Sparkles, 
  ChevronUp, ChevronDown, Minimize2, Maximize2,
  History, Trash2, Settings, Zap
} from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import api from '../../services/api';

interface Message {
  id: string;
  role: 'user' | 'ai';
  text: string;
  timestamp: Date;
  context?: {
    page?: string;
    entityType?: string;
    entityId?: string;
  };
  quickReplies?: string[];
}

interface ZeronDrawerProps {
  initialContext?: {
    page: string;
    entityType?: string;
    entityId?: string;
    entityName?: string;
  };
}

const CONTEXTUAL_SUGGESTIONS: Record<string, string[]> = {
  orders: [
    'Analyze order risk factors',
    'Suggest priority handling',
    'Check for similar issues',
    'Generate customer message'
  ],
  customers: [
    'Calculate churn risk',
    'View purchase patterns',
    'Suggest retention offers',
    'Summarize support history'
  ],
  products: [
    'Generate SEO description',
    'Analyze demand forecast',
    'Suggest pricing strategy',
    'Check inventory optimization'
  ],
  dashboard: [
    'What\'s my revenue forecast?',
    'Show me at-risk orders',
    'Analyze top products',
    'Generate daily summary'
  ],
  returns: [
    'Predict QC grade',
    'Analyze return patterns',
    'Suggest prevention actions',
    'Calculate refund amount'
  ]
};

const WELCOME_MESSAGE = "👋 I'm Zeron, your AI assistant. I can help you analyze data, make predictions, and automate tasks. What would you like to know?";

export default function ZeronDrawer({ initialContext }: ZeronDrawerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showHistory, setShowHistory] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { error: toastError } = useToast();

  // Load messages from localStorage on mount
  useEffect(() => {
    const saved = localStorage.getItem('zeron_drawer_messages');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        setMessages(parsed.map((m: any) => ({
          ...m,
          timestamp: new Date(m.timestamp)
        })));
      } catch (e) {
        console.error('Failed to load saved messages:', e);
      }
    } else {
      setMessages([{
        id: 'welcome',
        role: 'ai',
        text: WELCOME_MESSAGE,
        timestamp: new Date()
      }]);
    }
  }, []);

  // Save messages to localStorage
  useEffect(() => {
    if (messages.length > 0) {
      localStorage.setItem('zeron_drawer_messages', JSON.stringify(messages));
    }
  }, [messages]);

  // Scroll to bottom when messages change
  useEffect(() => {
    if (isOpen && !isMinimized) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen, isMinimized]);

  // Focus input when opened
  useEffect(() => {
    if (isOpen && !isMinimized) {
      inputRef.current?.focus();
    }
  }, [isOpen, isMinimized]);

  const handleSend = useCallback(async (text?: string) => {
    const messageText = (text !== undefined ? text : input).trim();
    if (!messageText || loading) return;

    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      text: messageText,
      timestamp: new Date(),
      context: initialContext
    };

    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setLoading(true);

    try {
      const res = await api.zeron.chat(messageText, {
        page: initialContext?.page,
        entity_type: initialContext?.entityType,
        entity_id: initialContext?.entityId,
        history: messages.slice(-5).map(m => ({ role: m.role, text: m.text }))
      });

      const aiMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'ai',
        text: res.answer || res.response || 'I apologize, but I couldn\'t process that request.',
        timestamp: new Date(),
        quickReplies: res.suggestions || res.quick_replies
      };

      setMessages(prev => [...prev, aiMessage]);
      
      if (!isOpen) {
        setUnreadCount(prev => prev + 1);
      }
    } catch (err: any) {
      const errorMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'ai',
        text: err.status === 429 
          ? '⏱️ Rate limit reached. Please wait a moment.'
          : err.status === 503
          ? '🔧 Zeron AI is warming up. Try again in 30 seconds.'
          : '❌ Sorry, I encountered an error. Please try again.',
        timestamp: new Date()
      };
      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setLoading(false);
    }
  }, [input, loading, messages, initialContext, isOpen]);

  const clearHistory = () => {
    setMessages([{
      id: 'welcome',
      role: 'ai',
      text: WELCOME_MESSAGE,
      timestamp: new Date()
    }]);
    localStorage.removeItem('zeron_drawer_messages');
    setShowHistory(false);
  };

  const suggestions = initialContext?.page 
    ? CONTEXTUAL_SUGGESTIONS[initialContext.page] || CONTEXTUAL_SUGGESTIONS.dashboard
    : CONTEXTUAL_SUGGESTIONS.dashboard;

  if (!isOpen) {
    return (
      <button
        onClick={() => {
          setIsOpen(true);
          setUnreadCount(0);
        }}
        style={{
          position: 'fixed',
          bottom: '20px',
          right: '20px',
          width: '56px',
          height: '56px',
          borderRadius: '50%',
          background: 'linear-gradient(135deg, var(--purple), #8b5cf6)',
          border: 'none',
          boxShadow: '0 4px 20px rgba(124, 58, 237, 0.4)',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 100,
          transition: 'transform 0.2s, box-shadow 0.2s'
        }}
        onMouseEnter={e => {
          e.currentTarget.style.transform = 'scale(1.05)';
          e.currentTarget.style.boxShadow = '0 6px 24px rgba(255,107,53,0.5)';
        }}
        onMouseLeave={e => {
          e.currentTarget.style.transform = 'scale(1)';
          e.currentTarget.style.boxShadow = '0 4px 20px rgba(124, 58, 237, 0.4)';
        }}
      >
        <Sparkles size={24} color="#fff" />
        {unreadCount > 0 && (
          <span style={{
            position: 'absolute',
            top: '-2px',
            right: '-2px',
            width: '20px',
            height: '20px',
            borderRadius: '50%',
            background: 'var(--red)',
            color: '#fff',
            fontSize: '11px',
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            {unreadCount}
          </span>
        )}
      </button>
    );
  }

  return (
    <div style={{
      position: 'fixed',
      bottom: '20px',
      right: '20px',
      width: isMinimized ? 'auto' : '380px',
      maxWidth: 'calc(100vw - 40px)',
      zIndex: 100,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'flex-end'
    }}>
      {/* Chat Window */}
      {!isMinimized && (
        <div style={{
          width: '100%',
          height: '520px',
          maxHeight: 'calc(100vh - 100px)',
          background: '#fff',
          borderRadius: '16px',
          boxShadow: '0 16px 48px rgba(0,0,0,0.15)',
          border: '1px solid var(--card-border)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          marginBottom: '12px'
        }}>
          {/* Header */}
          <div style={{
            padding: '14px 18px',
            background: 'linear-gradient(135deg, var(--purple), #8b5cf6)',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{
                width: '32px',
                height: '32px',
                borderRadius: '50%',
                background: 'rgba(255,255,255,0.2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <Sparkles size={16} />
              </div>
              <div>
                <div style={{ fontSize: '14px', fontWeight: 700 }}>Zeron AI</div>
                {initialContext?.entityName && (
                  <div style={{ fontSize: '10px', opacity: 0.9 }}>
                    Context: {initialContext.entityName}
                  </div>
                )}
              </div>
            </div>
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                onClick={() => setShowHistory(!showHistory)}
                style={{
                  padding: '6px',
                  background: 'rgba(255,255,255,0.2)',
                  border: 'none',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  color: '#fff'
                }}
                title="History"
              >
                <History size={16} />
              </button>
              <button
                onClick={() => setIsMinimized(true)}
                style={{
                  padding: '6px',
                  background: 'rgba(255,255,255,0.2)',
                  border: 'none',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  color: '#fff'
                }}
                title="Minimize"
              >
                <Minimize2 size={16} />
              </button>
              <button
                onClick={() => setIsOpen(false)}
                style={{
                  padding: '6px',
                  background: 'rgba(255,255,255,0.2)',
                  border: 'none',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  color: '#fff'
                }}
                title="Close"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* History Dropdown */}
          {showHistory && (
            <div style={{
              padding: '12px 16px',
              background: 'var(--cream)',
              borderBottom: '1px solid var(--card-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between'
            }}>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                {messages.length - 1} messages
              </span>
              <button
                onClick={clearHistory}
                style={{
                  padding: '6px 10px',
                  background: 'rgba(239,68,68,0.1)',
                  border: 'none',
                  borderRadius: '6px',
                  fontSize: '11px',
                  color: 'var(--red)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px'
                }}
              >
                <Trash2 size={12} />
                Clear
              </button>
            </div>
          )}

          {/* Messages */}
          <div style={{
            flex: 1,
            overflowY: 'auto',
            padding: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px'
          }}>
            {messages.map((msg, i) => (
              <div
                key={msg.id}
                style={{
                  display: 'flex',
                  justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start',
                  gap: '8px'
                }}
              >
                {msg.role === 'ai' && (
                  <div style={{
                    width: '28px',
                    height: '28px',
                    borderRadius: '50%',
                    background: 'linear-gradient(135deg, var(--purple), #8b5cf6)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    marginTop: '2px'
                  }}>
                    <Zap size={14} color="#fff" />
                  </div>
                )}
                <div style={{
                  maxWidth: '75%',
                  padding: '10px 14px',
                  borderRadius: msg.role === 'user' ? '16px 16px 4px 16px' : '16px 16px 16px 4px',
                  background: msg.role === 'user' ? 'var(--orange)' : 'var(--cream)',
                  color: msg.role === 'user' ? '#fff' : 'var(--text-primary)',
                  fontSize: '13px',
                  lineHeight: 1.5
                }}>
                  <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{msg.text}</p>
                  
                  {/* Quick Replies */}
                  {msg.quickReplies && msg.quickReplies.length > 0 && (
                    <div style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '6px',
                      marginTop: '10px'
                    }}>
                      {msg.quickReplies.map((reply, ri) => (
                        <button
                          key={ri}
                          onClick={() => handleSend(reply)}
                          style={{
                            padding: '6px 10px',
                            background: msg.role === 'user' ? 'rgba(255,255,255,0.2)' : '#fff',
                            border: 'none',
                            borderRadius: '12px',
                            fontSize: '11px',
                            cursor: 'pointer',
                            color: msg.role === 'user' ? '#fff' : 'var(--orange)'
                          }}
                        >
                          {reply}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            
            {loading && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '50%',
                  background: 'linear-gradient(135deg, var(--purple), #8b5cf6)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  <Zap size={14} color="#fff" />
                </div>
                <div style={{
                  display: 'flex',
                  gap: '4px',
                  padding: '12px 16px',
                  background: 'var(--cream)',
                  borderRadius: '16px 16px 16px 4px'
                }}>
                  {[0, 1, 2].map(d => (
                    <div
                      key={d}
                      style={{
                        width: '6px',
                        height: '6px',
                        borderRadius: '50%',
                        background: 'var(--text-muted)',
                        animation: `pulse 1.4s ease-in-out ${d * 0.2}s infinite`
                      }}
                    />
                  ))}
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Suggestions */}
          {messages.length <= 2 && !loading && (
            <div style={{
              padding: '12px 16px',
              borderTop: '1px solid var(--card-border)',
              display: 'flex',
              gap: '8px',
              overflowX: 'auto',
              scrollbarWidth: 'none'
            }}>
              {suggestions.map((s, i) => (
                <button
                  key={i}
                  onClick={() => handleSend(s)}
                  style={{
                    padding: '8px 12px',
                    background: 'var(--cream)',
                    border: '1px solid var(--cream3)',
                    borderRadius: '16px',
                    fontSize: '11px',
                    whiteSpace: 'nowrap',
                    cursor: 'pointer',
                    color: 'var(--text-secondary)'
                  }}
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          {/* Input */}
          <div style={{
            padding: '12px 16px',
            borderTop: '1px solid var(--card-border)',
            display: 'flex',
            gap: '10px'
          }}>
            <input
              ref={inputRef}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder="Ask anything..."
              disabled={loading}
              style={{
                flex: 1,
                padding: '10px 14px',
                borderRadius: '20px',
                border: '1px solid var(--card-border)',
                fontSize: '13px',
                outline: 'none',
                background: loading ? 'var(--cream)' : '#fff'
              }}
            />
            <button
              onClick={() => handleSend()}
              disabled={!input.trim() || loading}
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '50%',
                background: input.trim() && !loading ? 'var(--orange)' : 'var(--cream2)',
                border: 'none',
                cursor: input.trim() && !loading ? 'pointer' : 'not-allowed',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              {loading ? (
                <Loader2 size={18} className="animate-spin" color="var(--text-muted)" />
              ) : (
                <Send size={18} color={input.trim() ? '#fff' : 'var(--text-muted)'} />
              )}
            </button>
          </div>
        </div>
      )}

      {/* Minimized Bar */}
      {isMinimized && (
        <div
          onClick={() => setIsMinimized(false)}
          style={{
            padding: '12px 18px',
            background: 'linear-gradient(135deg, var(--purple), #8b5cf6)',
            borderRadius: '12px',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            cursor: 'pointer',
            boxShadow: '0 4px 16px rgba(255,107,53,0.3)'
          }}
        >
          <Sparkles size={18} color="#fff" />
          <span style={{ color: '#fff', fontSize: '13px', fontWeight: 600 }}>
            Zeron AI
          </span>
          <Maximize2 size={14} color="#fff" />
        </div>
      )}
    </div>
  );
}
