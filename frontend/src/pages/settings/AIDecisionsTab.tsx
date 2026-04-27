import { useState, useEffect, useCallback } from 'react';
import { 
  Brain, Filter, Clock, CheckCircle2, XCircle, AlertTriangle,
  ChevronDown, ChevronUp, RefreshCw, Search, Download, 
  Eye, Undo2, Sparkles, ArrowRight, TrendingUp, Activity
} from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import api from '../../services/api';

interface AIDecision {
  id: string;
  timestamp: string;
  decision_type: string;
  entity_type: string;
  entity_id: string;
  entity_name?: string;
  ai_recommendation: string;
  human_override?: string;
  confidence: number;
  outcome?: 'success' | 'failure' | 'pending' | 'overridden';
  factors: Array<{
    name: string;
    weight: number;
    value: string | number;
  }>;
  model_version: string;
  execution_time_ms: number;
}

interface FilterState {
  decisionType: string;
  entityType: string;
  outcome: string;
  dateRange: string;
  confidenceMin: number;
}

const DECISION_TYPES = [
  { value: '', label: 'All Types' },
  { value: 'risk_assessment', label: 'Risk Assessment' },
  { value: 'ndr_triage', label: 'NDR Triage' },
  { value: 'qc_grading', label: 'QC Grading' },
  { value: 'churn_prediction', label: 'Churn Prediction' },
  { value: 'demand_forecast', label: 'Demand Forecast' },
  { value: 'priority_assignment', label: 'Priority Assignment' },
  { value: 'fraud_detection', label: 'Fraud Detection' }
];

const ENTITY_TYPES = [
  { value: '', label: 'All Entities' },
  { value: 'order', label: 'Orders' },
  { value: 'customer', label: 'Customers' },
  { value: 'return', label: 'Returns' },
  { value: 'product', label: 'Products' }
];

const OUTCOMES = [
  { value: '', label: 'All Outcomes' },
  { value: 'success', label: 'Success' },
  { value: 'failure', label: 'Failure' },
  { value: 'pending', label: 'Pending' },
  { value: 'overridden', label: 'Overridden' }
];

export default function AIDecisionsTab() {
  const [decisions, setDecisions] = useState<AIDecision[]>([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState<FilterState>({
    decisionType: '',
    entityType: '',
    outcome: '',
    dateRange: '7d',
    confidenceMin: 0
  });
  const [expandedDecision, setExpandedDecision] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [stats, setStats] = useState({
    totalDecisions: 0,
    avgConfidence: 0,
    overrideRate: 0,
    successRate: 0
  });
  const { success, error: toastError } = useToast();

  const fetchDecisions = useCallback(async () => {
    try {
      setLoading(true);
      // Mock data for demonstration
      const mockDecisions: AIDecision[] = [
        {
          id: '1',
          timestamp: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
          decision_type: 'risk_assessment',
          entity_type: 'order',
          entity_id: 'ORD-2024-001',
          entity_name: 'ORD-2024-001',
          ai_recommendation: 'High Risk - Manual Review Required',
          confidence: 87,
          outcome: 'success',
          factors: [
            { name: 'Address Verification', weight: 0.3, value: 'Failed' },
            { name: 'Payment Method', weight: 0.25, value: 'New Card' },
            { name: 'Order Value', weight: 0.2, value: '₹45,000' },
            { name: 'Customer History', weight: 0.25, value: 'New Customer' }
          ],
          model_version: 'risk-v2.1.3',
          execution_time_ms: 145
        },
        {
          id: '2',
          timestamp: new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString(),
          decision_type: 'ndr_triage',
          entity_type: 'order',
          entity_id: 'ORD-2024-002',
          entity_name: 'ORD-2024-002',
          ai_recommendation: 'Reattempt Delivery - Evening Slot',
          human_override: 'Customer Call First',
          confidence: 72,
          outcome: 'success',
          factors: [
            { name: 'Attempt History', weight: 0.4, value: '1 Failed' },
            { name: 'Customer Response', weight: 0.35, value: 'No Response' },
            { name: 'Address Quality', weight: 0.25, value: 'Complete' }
          ],
          model_version: 'ndr-v1.8.2',
          execution_time_ms: 89
        },
        {
          id: '3',
          timestamp: new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString(),
          decision_type: 'qc_grading',
          entity_type: 'return',
          entity_id: 'RET-2024-015',
          entity_name: 'RET-2024-015',
          ai_recommendation: 'Grade B - Minor Wear',
          confidence: 91,
          outcome: 'success',
          factors: [
            { name: 'Visual Inspection', weight: 0.5, value: 'Minor Scratches' },
            { name: 'Functional Test', weight: 0.3, value: 'Pass' },
            { name: 'Packaging', weight: 0.2, value: 'Damaged' }
          ],
          model_version: 'qc-v3.0.1',
          execution_time_ms: 234
        },
        {
          id: '4',
          timestamp: new Date(Date.now() - 8 * 60 * 60 * 1000).toISOString(),
          decision_type: 'churn_prediction',
          entity_type: 'customer',
          entity_id: 'CUST-8821',
          entity_name: 'John Smith',
          ai_recommendation: 'At Risk - Retention Offer Recommended',
          confidence: 78,
          outcome: 'pending',
          factors: [
            { name: 'Purchase Frequency', weight: 0.3, value: 'Decreased 40%' },
            { name: 'Last Order', weight: 0.25, value: '45 days ago' },
            { name: 'Support Tickets', weight: 0.25, value: '2 Open' },
            { name: 'NPS Score', weight: 0.2, value: '6/10' }
          ],
          model_version: 'churn-v1.4.0',
          execution_time_ms: 167
        },
        {
          id: '5',
          timestamp: new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString(),
          decision_type: 'demand_forecast',
          entity_type: 'product',
          entity_id: 'PROD-4451',
          entity_name: 'Wireless Earbuds Pro',
          ai_recommendation: 'Increase Stock by 35%',
          confidence: 84,
          outcome: 'success',
          factors: [
            { name: 'Historical Sales', weight: 0.35, value: 'Trending Up' },
            { name: 'Seasonality', weight: 0.25, value: 'Holiday Season' },
            { name: 'Marketing Spend', weight: 0.2, value: 'Increased' },
            { name: 'Competitor Pricing', weight: 0.2, value: 'Stable' }
          ],
          model_version: 'forecast-v2.5.1',
          execution_time_ms: 312
        }
      ];

      setDecisions(mockDecisions);
      
      // Calculate stats
      const total = mockDecisions.length;
      const avgConf = mockDecisions.reduce((acc, d) => acc + d.confidence, 0) / total;
      const overridden = mockDecisions.filter(d => d.human_override).length;
      const successful = mockDecisions.filter(d => d.outcome === 'success').length;
      
      setStats({
        totalDecisions: total,
        avgConfidence: Math.round(avgConf),
        overrideRate: Math.round((overridden / total) * 100),
        successRate: Math.round((successful / total) * 100)
      });
    } catch (err) {
      console.error('Failed to fetch decisions:', err);
      toastError('Failed to load AI decision log');
    } finally {
      setLoading(false);
    }
  }, [toastError]);

  useEffect(() => {
    fetchDecisions();
  }, [fetchDecisions]);

  const handleExport = () => {
    const csv = [
      ['Timestamp', 'Type', 'Entity', 'Recommendation', 'Confidence', 'Outcome'].join(','),
      ...filteredDecisions.map(d => [
        d.timestamp,
        d.decision_type,
        `${d.entity_type}:${d.entity_id}`,
        `"${d.ai_recommendation}"`,
        d.confidence,
        d.outcome || 'pending'
      ].join(','))
    ].join('\n');

    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ai-decisions-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    
    success('Decision log exported');
  };

  const handleOverride = async (decisionId: string, overrideValue: string) => {
    try {
      // await api.zeron.overrideDecision(decisionId, overrideValue);
      setDecisions(prev => prev.map(d => 
        d.id === decisionId 
          ? { ...d, human_override: overrideValue, outcome: 'overridden' as 'overridden' }
          : d
      ));
      success('Decision overridden');
    } catch (err) {
      toastError('Failed to override decision');
    }
  };

  const filteredDecisions = decisions.filter(d => {
    if (filters.decisionType && d.decision_type !== filters.decisionType) return false;
    if (filters.entityType && d.entity_type !== filters.entityType) return false;
    if (filters.outcome && d.outcome !== filters.outcome) return false;
    if (d.confidence < filters.confidenceMin) return false;
    if (searchQuery && !d.entity_name?.toLowerCase().includes(searchQuery.toLowerCase())) return false;
    return true;
  });

  const getDecisionIcon = (type: string) => {
    switch (type) {
      case 'risk_assessment': return <AlertTriangle size={14} />;
      case 'ndr_triage': return <Activity size={14} />;
      case 'qc_grading': return <CheckCircle2 size={14} />;
      case 'churn_prediction': return <TrendingUp size={14} />;
      case 'demand_forecast': return <TrendingUp size={14} />;
      default: return <Brain size={14} />;
    }
  };

  const getDecisionColor = (type: string) => {
    switch (type) {
      case 'risk_assessment': return { bg: 'rgba(239,68,68,0.1)', color: 'var(--red)' };
      case 'ndr_triage': return { bg: 'rgba(245,158,11,0.1)', color: 'var(--amber)' };
      case 'qc_grading': return { bg: 'rgba(34,197,94,0.1)', color: 'var(--green)' };
      case 'churn_prediction': return { bg: 'rgba(200,64,10,0.1)', color: 'var(--purple)' };
      case 'demand_forecast': return { bg: 'rgba(59,130,246,0.1)', color: 'var(--blue)' };
      default: return { bg: 'var(--cream2)', color: 'var(--text-muted)' };
    }
  };

  const getOutcomeBadge = (outcome?: string) => {
    switch (outcome) {
      case 'success':
        return <span style={{ fontSize: '11px', padding: '2px 8px', background: 'rgba(34,197,94,0.1)', color: 'var(--green)', borderRadius: '10px', fontWeight: 600 }}>Success</span>;
      case 'failure':
        return <span style={{ fontSize: '11px', padding: '2px 8px', background: 'rgba(239,68,68,0.1)', color: 'var(--red)', borderRadius: '10px', fontWeight: 600 }}>Failed</span>;
      case 'pending':
        return <span style={{ fontSize: '11px', padding: '2px 8px', background: 'rgba(245,158,11,0.1)', color: 'var(--amber)', borderRadius: '10px', fontWeight: 600 }}>Pending</span>;
      case 'overridden':
        return <span style={{ fontSize: '11px', padding: '2px 8px', background: 'rgba(59,130,246,0.1)', color: 'var(--blue)', borderRadius: '10px', fontWeight: 600 }}>Overridden</span>;
      default:
        return <span style={{ fontSize: '11px', padding: '2px 8px', background: 'var(--cream2)', color: 'var(--text-muted)', borderRadius: '10px' }}>—</span>;
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Stats Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '16px' }}>
        {[
          { label: 'Total Decisions', value: stats.totalDecisions, icon: Brain, color: 'var(--purple)' },
          { label: 'Avg Confidence', value: `${stats.avgConfidence}%`, icon: Sparkles, color: 'var(--blue)' },
          { label: 'Override Rate', value: `${stats.overrideRate}%`, icon: Undo2, color: 'var(--amber)' },
          { label: 'Success Rate', value: `${stats.successRate}%`, icon: CheckCircle2, color: 'var(--green)' }
        ].map((stat, i) => (
          <div key={i} style={{
            padding: '16px 20px',
            background: 'var(--card-bg)',
            borderRadius: 'var(--radius)',
            border: '1px solid var(--card-border)',
            display: 'flex',
            alignItems: 'center',
            gap: '14px'
          }}>
            <div style={{
              width: '44px',
              height: '44px',
              borderRadius: '10px',
              background: `${stat.color}15`,
              color: stat.color,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <stat.icon size={20} />
            </div>
            <div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '2px' }}>{stat.label}</div>
              <div style={{ fontSize: '22px', fontWeight: 700 }}>{stat.value}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div style={{
        padding: '16px 20px',
        background: 'var(--card-bg)',
        borderRadius: 'var(--radius)',
        border: '1px solid var(--card-border)',
        display: 'flex',
        flexWrap: 'wrap',
        gap: '12px',
        alignItems: 'center'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Filter size={16} style={{ color: 'var(--text-muted)' }} />
          <span style={{ fontSize: '13px', fontWeight: 600 }}>Filters</span>
        </div>

        <select
          value={filters.decisionType}
          onChange={e => setFilters(f => ({ ...f, decisionType: e.target.value }))}
          style={{
            padding: '8px 12px',
            borderRadius: '6px',
            border: '1px solid var(--card-border)',
            fontSize: '12px',
            background: 'var(--cream)'
          }}
        >
          {DECISION_TYPES.map(t => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>

        <select
          value={filters.entityType}
          onChange={e => setFilters(f => ({ ...f, entityType: e.target.value }))}
          style={{
            padding: '8px 12px',
            borderRadius: '6px',
            border: '1px solid var(--card-border)',
            fontSize: '12px',
            background: 'var(--cream)'
          }}
        >
          {ENTITY_TYPES.map(t => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>

        <select
          value={filters.outcome}
          onChange={e => setFilters(f => ({ ...f, outcome: e.target.value }))}
          style={{
            padding: '8px 12px',
            borderRadius: '6px',
            border: '1px solid var(--card-border)',
            fontSize: '12px',
            background: 'var(--cream)'
          }}
        >
          {OUTCOMES.map(t => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>

        <div style={{ flex: 1, minWidth: '200px', position: 'relative' }}>
          <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input
            type="text"
            placeholder="Search entities..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            style={{
              width: '100%',
              padding: '8px 12px 8px 32px',
              borderRadius: '6px',
              border: '1px solid var(--card-border)',
              fontSize: '12px'
            }}
          />
        </div>

        <button
          onClick={handleExport}
          style={{
            padding: '8px 14px',
            background: 'var(--cream2)',
            border: '1px solid var(--card-border)',
            borderRadius: '6px',
            fontSize: '12px',
            fontWeight: 600,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '6px'
          }}
        >
          <Download size={14} />
          Export
        </button>
      </div>

      {/* Decision List */}
      <div style={{
        background: 'var(--card-bg)',
        borderRadius: 'var(--radius)',
        border: '1px solid var(--card-border)',
        overflow: 'hidden'
      }}>
        {loading ? (
          <div style={{ padding: '48px', textAlign: 'center', color: 'var(--text-muted)' }}>
            <RefreshCw size={24} className="animate-spin" style={{ marginBottom: '12px' }} />
            <p>Loading decision log...</p>
          </div>
        ) : filteredDecisions.length === 0 ? (
          <div style={{ padding: '48px', textAlign: 'center', color: 'var(--text-muted)' }}>
            <Brain size={32} style={{ marginBottom: '12px', opacity: 0.5 }} />
            <p>No decisions match your filters</p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {filteredDecisions.map((decision, index) => {
              const isExpanded = expandedDecision === decision.id;
              const colors = getDecisionColor(decision.decision_type);
              
              return (
                <div
                  key={decision.id}
                  style={{
                    borderBottom: index < filteredDecisions.length - 1 ? '1px solid var(--card-border)' : 'none'
                  }}
                >
                  {/* Summary Row */}
                  <div
                    onClick={() => setExpandedDecision(isExpanded ? null : decision.id)}
                    style={{
                      padding: '16px 20px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '16px',
                      cursor: 'pointer',
                      background: isExpanded ? 'var(--cream)' : 'transparent'
                    }}
                  >
                    <div style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '8px',
                      background: colors.bg,
                      color: colors.color,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      {getDecisionIcon(decision.decision_type)}
                    </div>

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '4px' }}>
                        <span style={{ fontSize: '13px', fontWeight: 600 }}>
                          {decision.decision_type.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
                        </span>
                        <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          {decision.entity_type} • {decision.entity_name}
                        </span>
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                        {decision.ai_recommendation}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <div style={{
                        padding: '4px 10px',
                        background: decision.confidence >= 80 ? 'rgba(34,197,94,0.1)' : 'rgba(245,158,11,0.1)',
                        borderRadius: '6px',
                        fontSize: '11px',
                        fontWeight: 700,
                        color: decision.confidence >= 80 ? 'var(--green)' : 'var(--amber)'
                      }}>
                        {decision.confidence}%
                      </div>
                      {getOutcomeBadge(decision.outcome)}
                      {isExpanded ? <ChevronUp size={16} color="var(--text-muted)" /> : <ChevronDown size={16} color="var(--text-muted)" />}
                    </div>
                  </div>

                  {/* Expanded Details */}
                  {isExpanded && (
                    <div style={{
                      padding: '20px',
                      background: 'var(--cream)',
                      borderTop: '1px solid var(--card-border)'
                    }}>
                      {/* Factors */}
                      <div style={{ marginBottom: '16px' }}>
                        <div style={{ fontSize: '12px', fontWeight: 600, marginBottom: '10px', color: 'var(--text-secondary)' }}>
                          Decision Factors
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px' }}>
                          {decision.factors.map((factor, i) => (
                            <div
                              key={i}
                              style={{
                                padding: '10px 12px',
                                background: 'var(--bg)',
                                borderRadius: '6px',
                                border: '1px solid var(--card-border)'
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{factor.name}</span>
                                <span style={{ fontSize: '10px', fontWeight: 600, color: 'var(--text-secondary)' }}>
                                  {(factor.weight * 100).toFixed(0)}%
                                </span>
                              </div>
                              <div style={{ fontSize: '12px', fontWeight: 600 }}>{factor.value}</div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Technical Details */}
                      <div style={{
                        padding: '12px',
                        background: 'var(--bg)',
                        borderRadius: '6px',
                        border: '1px solid var(--card-border)',
                        marginBottom: '16px'
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '20px', flexWrap: 'wrap' }}>
                          <div>
                            <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginBottom: '2px' }}>Model Version</div>
                            <div style={{ fontSize: '12px', fontFamily: 'var(--mono)' }}>{decision.model_version}</div>
                          </div>
                          <div>
                            <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginBottom: '2px' }}>Execution Time</div>
                            <div style={{ fontSize: '12px', fontFamily: 'var(--mono)' }}>{decision.execution_time_ms}ms</div>
                          </div>
                          <div>
                            <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginBottom: '2px' }}>Timestamp</div>
                            <div style={{ fontSize: '12px' }}>{new Date(decision.timestamp).toLocaleString('en-IN')}</div>
                          </div>
                        </div>
                      </div>

                      {/* Actions */}
                      {decision.outcome === 'pending' && !decision.human_override && (
                        <div style={{ display: 'flex', gap: '10px' }}>
                          <button
                            onClick={() => handleOverride(decision.id, 'approved')}
                            style={{
                              padding: '8px 16px',
                              background: 'var(--green)',
                              color: '#fff',
                              border: 'none',
                              borderRadius: '6px',
                              fontSize: '12px',
                              fontWeight: 600,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '5px'
                            }}
                          >
                            <CheckCircle2 size={14} />
                            Approve
                          </button>
                          <button
                            onClick={() => handleOverride(decision.id, 'rejected')}
                            style={{
                              padding: '8px 16px',
                              background: 'var(--red)',
                              color: '#fff',
                              border: 'none',
                              borderRadius: '6px',
                              fontSize: '12px',
                              fontWeight: 600,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '5px'
                            }}
                          >
                            <XCircle size={14} />
                            Reject
                          </button>
                        </div>
                      )}

                      {decision.human_override && (
                        <div style={{
                          padding: '10px 14px',
                          background: 'rgba(59,130,246,0.08)',
                          borderRadius: '6px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px'
                        }}>
                          <Undo2 size={14} style={{ color: 'var(--blue)' }} />
                          <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                            Human Override: <strong>{decision.human_override}</strong>
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
