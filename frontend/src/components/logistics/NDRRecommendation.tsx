import { useState, useEffect, useCallback } from 'react';
import { 
  AlertCircle, Phone, MapPin, RefreshCw, Truck, 
  CheckCircle2, XCircle, Loader2, ChevronRight, 
  User, Clock, MessageSquare, Navigation
} from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import api from '../../services/api';

interface NDRRecommendationProps {
  ndrId: string;
  orderId: string;
  customerPhone?: string;
  customerAddress?: string;
  attemptCount: number;
  reason: string;
  onActionTaken?: (action: string, notes?: string) => void;
}

interface AIRecommendation {
  action: 'reattempt' | 'rto' | 'address_update' | 'customer_call' | ' alternate_delivery';
  confidence: number;
  reason: string;
  suggestedMessage?: string;
  suggestedTimeSlot?: string;
  estimatedSuccessRate: number;
  factors: Array<{
    name: string;
    impact: 'positive' | 'negative' | 'neutral';
    description: string;
  }>;
}

const ACTION_CONFIG: Record<string, { label: string; icon: React.ReactNode; color: string; bgColor: string }> = {
  reattempt: {
    label: 'Reattempt Delivery',
    icon: <RefreshCw size={16} />,
    color: 'var(--blue)',
    bgColor: 'rgba(59,130,246,0.1)'
  },
  rto: {
    label: 'Initiate RTO',
    icon: <Truck size={16} />,
    color: 'var(--red)',
    bgColor: 'rgba(239,68,68,0.1)'
  },
  address_update: {
    label: 'Update Address',
    icon: <MapPin size={16} />,
    color: 'var(--amber)',
    bgColor: 'rgba(245,158,11,0.1)'
  },
  customer_call: {
    label: 'Call Customer',
    icon: <Phone size={16} />,
    color: 'var(--green)',
    bgColor: 'rgba(34,197,94,0.1)'
  },
  alternate_delivery: {
    label: 'Alternate Point',
    icon: <Navigation size={16} />,
    color: 'var(--purple)',
    bgColor: 'rgba(200,64,10,0.1)'
  }
};

export default function NDRRecommendation({
  ndrId,
  orderId,
  customerPhone,
  customerAddress,
  attemptCount,
  reason,
  onActionTaken
}: NDRRecommendationProps) {
  const [recommendation, setRecommendation] = useState<AIRecommendation | null>(null);
  const [loading, setLoading] = useState(true);
  const [executing, setExecuting] = useState<string | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const [notes, setNotes] = useState('');
  const { success, error: toastError } = useToast();

  const fetchRecommendation = useCallback(async () => {
    try {
      setLoading(true);
      // In a real implementation, this would call an AI service
      // const data = await api.zeron.getNDRRecommendation(ndrId);
      
      // Mock recommendation based on attempt count and reason
      const mockRecommendation: AIRecommendation = {
        action: attemptCount >= 2 ? 'customer_call' : 'reattempt',
        confidence: attemptCount === 1 ? 78 : attemptCount === 2 ? 65 : 45,
        reason: attemptCount === 1 
          ? 'Customer was likely unavailable. Reattempt has high success probability.'
          : attemptCount === 2
          ? 'Multiple failed attempts. Direct customer contact recommended.'
          : 'High risk of RTO. Consider alternate delivery options.',
        suggestedMessage: `Hi, we tried delivering your order ${orderId} but couldn't reach you. Please confirm your availability for re-delivery.`,
        suggestedTimeSlot: '6:00 PM - 8:00 PM',
        estimatedSuccessRate: attemptCount === 1 ? 85 : attemptCount === 2 ? 60 : 35,
        factors: [
          {
            name: 'Attempt History',
            impact: attemptCount > 2 ? 'negative' : 'neutral',
            description: `${attemptCount} failed delivery attempts`
          },
          {
            name: 'Customer Response',
            impact: 'negative',
            description: 'No response to automated SMS'
          },
          {
            name: 'Address Quality',
            impact: 'positive',
            description: 'Complete address with landmark'
          },
          {
            name: 'Historical Success',
            impact: 'positive',
            description: 'Customer has 3 successful prior deliveries'
          }
        ]
      };

      setTimeout(() => {
        setRecommendation(mockRecommendation);
        setLoading(false);
      }, 800);
    } catch (err) {
      console.error('Failed to fetch recommendation:', err);
      setLoading(false);
    }
  }, [ndrId, orderId, attemptCount, reason]);

  useEffect(() => {
    fetchRecommendation();
  }, [fetchRecommendation]);

  const handleAction = async (action: string) => {
    setExecuting(action);
    try {
      // await api.logistics.reattemptNDR(ndrId, notes);
      await new Promise(r => setTimeout(r, 500)); // Mock delay
      
      success(`${ACTION_CONFIG[action]?.label || action} initiated`);
      onActionTaken?.(action, notes);
    } catch (err) {
      toastError('Failed to execute action');
    } finally {
      setExecuting(null);
    }
  };

  if (loading) {
    return (
      <div style={{
        padding: '16px',
        background: 'var(--card-bg)',
        borderRadius: '10px',
        border: '1px solid var(--card-border)',
        display: 'flex',
        alignItems: 'center',
        gap: '10px'
      }}>
        <Loader2 size={16} className="animate-spin" style={{ color: 'var(--purple)' }} />
        <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
          AI analyzing NDR data...
        </span>
      </div>
    );
  }

  if (!recommendation) return null;

  const primaryAction = ACTION_CONFIG[recommendation.action];

  return (
    <div style={{
      background: 'var(--card-bg)',
      borderRadius: '12px',
      border: '1px solid var(--card-border)',
      overflow: 'hidden'
    }}>
      {/* Header */}
      <div style={{
        padding: '14px 16px',
        background: 'linear-gradient(135deg, rgba(200,64,10,0.08), rgba(245,158,11,0.08))',
        borderBottom: '1px solid var(--card-border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div style={{
            width: '32px',
            height: '32px',
            borderRadius: '8px',
            background: 'rgba(200,64,10,0.15)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--purple)'
          }}>
            <AlertCircle size={16} />
          </div>
          <div>
            <div style={{ fontSize: '13px', fontWeight: 600 }}>AI Recommendation</div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              Based on {attemptCount} failed attempt{attemptCount !== 1 ? 's' : ''}
            </div>
          </div>
        </div>
        <div style={{
          padding: '4px 10px',
          background: recommendation.confidence >= 70 ? 'rgba(34,197,94,0.1)' : 'rgba(245,158,11,0.1)',
          borderRadius: '6px',
          fontSize: '11px',
          fontWeight: 700,
          color: recommendation.confidence >= 70 ? 'var(--green)' : 'var(--amber)'
        }}>
          {recommendation.confidence}% Confidence
        </div>
      </div>

      {/* Primary Recommendation */}
      <div style={{ padding: '16px' }}>
        <div style={{
          padding: '14px',
          background: primaryAction.bgColor,
          border: `1px solid ${primaryAction.color}30`,
          borderRadius: '10px',
          marginBottom: '12px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
            <span style={{ color: primaryAction.color }}>{primaryAction.icon}</span>
            <span style={{ fontSize: '14px', fontWeight: 700, color: primaryAction.color }}>
              {primaryAction.label}
            </span>
            <span style={{
              marginLeft: 'auto',
              fontSize: '10px',
              padding: '2px 8px',
              background: recommendation.estimatedSuccessRate >= 70 ? 'rgba(34,197,94,0.2)' : 'rgba(245,158,11,0.2)',
              color: recommendation.estimatedSuccessRate >= 70 ? 'var(--green)' : 'var(--amber)',
              borderRadius: '10px',
              fontWeight: 600
            }}>
              {recommendation.estimatedSuccessRate}% Success Rate
            </span>
          </div>
          <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 }}>
            {recommendation.reason}
          </p>
        </div>

        {/* Suggested Message */}
        {recommendation.suggestedMessage && (
          <div style={{
            padding: '12px',
            background: 'var(--cream)',
            borderRadius: '8px',
            marginBottom: '12px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
              <MessageSquare size={12} style={{ color: 'var(--text-muted)' }} />
              <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)' }}>
                Suggested Message
              </span>
            </div>
            <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: 0 }}>
              {recommendation.suggestedMessage}
            </p>
          </div>
        )}

        {/* Notes Input */}
        <textarea
          value={notes}
          onChange={e => setNotes(e.target.value)}
          placeholder="Add notes for this action..."
          rows={2}
          style={{
            width: '100%',
            padding: '10px 12px',
            borderRadius: '8px',
            border: '1px solid var(--card-border)',
            fontSize: '12px',
            marginBottom: '12px',
            resize: 'vertical',
            fontFamily: 'var(--font)'
          }}
        />

        {/* Action Buttons */}
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            onClick={() => handleAction(recommendation.action)}
            disabled={!!executing}
            style={{
              flex: 1,
              padding: '12px',
              background: primaryAction.color,
              color: '#fff',
              border: 'none',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: 600,
              cursor: executing ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              opacity: executing ? 0.7 : 1
            }}
          >
            {executing === recommendation.action ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <CheckCircle2 size={14} />
            )}
            Accept & Execute
          </button>
          <button
            onClick={() => setShowDetails(!showDetails)}
            style={{
              padding: '12px',
              background: 'var(--cream2)',
              border: '1px solid var(--card-border)',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            {showDetails ? 'Hide' : 'Details'}
            <ChevronRight 
              size={14} 
              style={{ 
                transform: showDetails ? 'rotate(90deg)' : 'rotate(0deg)',
                transition: 'transform 0.2s'
              }} 
            />
          </button>
        </div>
      </div>

      {/* Details Panel */}
      {showDetails && (
        <div style={{
          padding: '16px',
          borderTop: '1px solid var(--card-border)',
          background: 'var(--cream)'
        }}>
          <div style={{ fontSize: '12px', fontWeight: 600, marginBottom: '12px' }}>
            Analysis Factors
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {recommendation.factors.map((factor, i) => (
              <div
                key={i}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '10px 12px',
                  background: 'var(--bg)',
                  borderRadius: '6px'
                }}
              >
                <div style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  background: factor.impact === 'positive' ? 'var(--green)' : 
                             factor.impact === 'negative' ? 'var(--red)' : 'var(--amber)'
                }} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: '12px', fontWeight: 600 }}>{factor.name}</div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                    {factor.description}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Alternative Actions */}
          <div style={{ marginTop: '16px' }}>
            <div style={{ fontSize: '12px', fontWeight: 600, marginBottom: '10px' }}>
              Alternative Actions
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {Object.entries(ACTION_CONFIG)
                .filter(([key]) => key !== recommendation.action)
                .map(([key, config]) => (
                  <button
                    key={key}
                    onClick={() => handleAction(key)}
                    disabled={!!executing}
                    style={{
                      padding: '8px 12px',
                      background: config.bgColor,
                      border: `1px solid ${config.color}40`,
                      borderRadius: '6px',
                      fontSize: '11px',
                      fontWeight: 600,
                      color: config.color,
                      cursor: executing ? 'not-allowed' : 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px',
                      opacity: executing ? 0.6 : 1
                    }}
                  >
                    {executing === key ? (
                      <Loader2 size={12} className="animate-spin" />
                    ) : (
                      config.icon
                    )}
                    {config.label}
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
