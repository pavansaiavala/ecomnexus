import { useState } from 'react';
import { Brain, Send, Sparkles, TrendingUp, Package, Truck, AlertCircle } from 'lucide-react';

const cardStyle = { 
  background: 'var(--card-bg)', border: '1px solid var(--card-border)', 
  borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)', padding: '20px' 
};

const suggestions = [
  'Analyze my top selling products this month',
  'Which orders are at risk of delay?',
  'Summarize inventory alerts',
  'Predict next week revenue',
  'Optimize carrier selection',
];

export default function Zeron() {
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<{ role: 'user' | 'ai', text: string }[]>([
    { role: 'ai', text: 'Hello! I am Zeron, your AI assistant. How can I help you today?' }
  ]);
  const [loading, setLoading] = useState(false);

  const handleSend = () => {
    if (!input.trim()) return;
    setMessages(prev => [...prev, { role: 'user', text: input }]);
    setInput('');
    setLoading(true);
    setTimeout(() => {
      setMessages(prev => [...prev, { role: 'ai', text: 'I am analyzing your request. This is a placeholder response.' }]);
      setLoading(false);
    }, 1000);
  };

  const insights = [
    { label: 'Revenue Forecast', value: '+12%', desc: 'Expected growth next week', icon: TrendingUp, color: 'var(--green)' },
    { label: 'Stock Alert', value: '3 items', desc: 'Below reorder point', icon: Package, color: 'var(--amber)' },
    { label: 'Shipping Delay', value: '5 orders', desc: 'Requires attention', icon: Truck, color: 'var(--red)' },
  ];

  return (
    <div className="animate-fade-in" style={{ display: 'grid', gridTemplateColumns: '1fr 320px', gap: '20px', height: 'calc(100vh - 140px)' }}>
      {/* Chat Area */}
      <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', padding: 0, overflow: 'hidden' }}>
        {/* Header */}
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--cream-2)', display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: 'linear-gradient(135deg, #ff6b35, #f59e0b)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Brain size={20} style={{ color: '#fff' }} />
          </div>
          <div>
            <h3 style={{ fontWeight: 700 }}>Zeron AI</h3>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Powered by Gemini</p>
          </div>
        </div>

        {/* Messages */}
        <div style={{ flex: 1, overflow: 'auto', padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {messages.map((m, i) => (
            <div key={i} style={{ display: 'flex', justifyContent: m.role === 'user' ? 'flex-end' : 'flex-start' }}>
              <div style={{
                maxWidth: '70%', padding: '12px 16px', borderRadius: '12px',
                background: m.role === 'user' ? 'var(--orange)' : 'var(--cream-2)',
                color: m.role === 'user' ? '#fff' : 'var(--text-primary)',
                fontSize: '14px', lineHeight: 1.5
              }}>
                {m.text}
              </div>
            </div>
          ))}
          {loading && (
            <div style={{ display: 'flex', gap: '4px', padding: '12px 16px' }}>
              <span className="animate-pulse" style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--orange)' }} />
              <span className="animate-pulse" style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--orange)', animationDelay: '0.2s' }} />
              <span className="animate-pulse" style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--orange)', animationDelay: '0.4s' }} />
            </div>
          )}
        </div>

        {/* Input */}
        <div style={{ padding: '16px 20px', borderTop: '1px solid var(--cream-2)' }}>
          <div style={{ display: 'flex', gap: '8px' }}>
            <input
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleSend()}
              placeholder="Ask Zeron anything..."
              style={{ flex: 1, padding: '12px 16px', borderRadius: '10px', border: '1px solid var(--card-border)', fontSize: '14px' }}
            />
            <button 
              onClick={handleSend}
              style={{ padding: '12px 16px', borderRadius: '10px', border: 'none', background: 'var(--orange)', color: '#fff', cursor: 'pointer' }}
            >
              <Send size={18} />
            </button>
          </div>
        </div>
      </div>

      {/* Sidebar */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div style={cardStyle}>
          <h3 style={{ fontSize: '13px', fontWeight: 600, marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Sparkles size={16} style={{ color: 'var(--orange)' }} /> Quick Insights
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {insights.map((ins, i) => {
              const Icon = ins.icon;
              return (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '12px', background: 'var(--cream)', borderRadius: '8px' }}>
                  <div style={{ width: '36px', height: '36px', borderRadius: '8px', background: `${ins.color}15`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Icon size={18} style={{ color: ins.color }} />
                  </div>
                  <div>
                    <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{ins.label}</p>
                    <p style={{ fontWeight: 600, color: ins.color }}>{ins.value}</p>
                    <p style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{ins.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div style={cardStyle}>
          <h3 style={{ fontSize: '13px', fontWeight: 600, marginBottom: '12px' }}>Suggested Questions</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {suggestions.map((s, i) => (
              <button 
                key={i}
                onClick={() => { setInput(s); }}
                style={{ 
                  padding: '10px 12px', borderRadius: '8px', border: '1px solid var(--cream-2)',
                  background: 'var(--cream)', fontSize: '12px', textAlign: 'left', cursor: 'pointer',
                  color: 'var(--text-secondary)'
                }}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
