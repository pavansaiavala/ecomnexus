import { useState } from 'react';
import { Sparkles, TrendingUp, TrendingDown, Minus, AlertTriangle, Info, Brain, Cpu, Zap } from 'lucide-react';

interface AIBadgeProps {
  score: number; // 0-100 confidence score
  label?: string;
  size?: 'sm' | 'md' | 'lg';
  showTooltip?: boolean;
  tooltipContent?: string;
  trend?: 'up' | 'down' | 'neutral';
  variant?: 'score' | 'prediction' | 'recommendation' | 'grade';
  grade?: 'A' | 'B' | 'C' | 'D' | 'F';
  className?: string;
}

export default function AIBadge({
  score,
  label,
  size = 'md',
  showTooltip = true,
  tooltipContent,
  trend,
  variant = 'score',
  grade,
  className = ''
}: AIBadgeProps) {
  const [showTip, setShowTip] = useState(false);

  const getColorForScore = (s: number): { bg: string; color: string; border: string } => {
    if (s >= 80) return { bg: 'rgba(34,197,94,0.12)', color: 'var(--green)', border: 'rgba(34,197,94,0.3)' };
    if (s >= 60) return { bg: 'rgba(245,158,11,0.12)', color: 'var(--amber)', border: 'rgba(245,158,11,0.3)' };
    if (s >= 40) return { bg: 'rgba(255,107,53,0.12)', color: 'var(--orange)', border: 'rgba(255,107,53,0.3)' };
    return { bg: 'rgba(239,68,68,0.12)', color: 'var(--red)', border: 'rgba(239,68,68,0.3)' };
  };

  const getColorForGrade = (g: string): { bg: string; color: string; border: string } => {
    switch (g) {
      case 'A': return { bg: 'rgba(34,197,94,0.12)', color: 'var(--green)', border: 'rgba(34,197,94,0.3)' };
      case 'B': return { bg: 'rgba(59,130,246,0.12)', color: 'var(--blue)', border: 'rgba(59,130,246,0.3)' };
      case 'C': return { bg: 'rgba(245,158,11,0.12)', color: 'var(--amber)', border: 'rgba(245,158,11,0.3)' };
      case 'D': return { bg: 'rgba(255,107,53,0.12)', color: 'var(--orange)', border: 'rgba(255,107,53,0.3)' };
      case 'F': return { bg: 'rgba(239,68,68,0.12)', color: 'var(--red)', border: 'rgba(239,68,68,0.3)' };
      default: return { bg: 'var(--cream2)', color: 'var(--text-muted)', border: 'var(--cream3)' };
    }
  };

  const colors = grade ? getColorForGrade(grade) : getColorForScore(score);

  const sizeStyles = {
    sm: { padding: '2px 8px', fontSize: '10px', iconSize: 10, borderRadius: '4px' },
    md: { padding: '4px 10px', fontSize: '11px', iconSize: 12, borderRadius: '6px' },
    lg: { padding: '6px 14px', fontSize: '13px', iconSize: 14, borderRadius: '8px' }
  };

  const styles = sizeStyles[size];

  const getTrendIcon = () => {
    if (!trend) return null;
    const iconProps = { size: styles.iconSize, style: { marginLeft: '4px' } };
    switch (trend) {
      case 'up': return <TrendingUp {...iconProps} />;
      case 'down': return <TrendingDown {...iconProps} />;
      case 'neutral': return <Minus {...iconProps} />;
    }
  };

  const getDisplayText = () => {
    if (variant === 'grade' && grade) return `Grade ${grade}`;
    if (label) return label;
    return `${Math.round(score)}%`;
  };

  return (
    <div 
      style={{ position: 'relative', display: 'inline-block' }}
      onMouseEnter={() => showTooltip && setShowTip(true)}
      onMouseLeave={() => setShowTip(false)}
      className={className}
    >
      <div
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '5px',
          padding: styles.padding,
          background: colors.bg,
          color: colors.color,
          border: `1px solid ${colors.border}`,
          borderRadius: styles.borderRadius,
          fontSize: styles.fontSize,
          fontWeight: 700,
          cursor: showTooltip ? 'help' : 'default',
          whiteSpace: 'nowrap'
        }}
      >
        <Sparkles size={styles.iconSize} />
        <span>{getDisplayText()}</span>
        {getTrendIcon()}
      </div>

      {/* Tooltip */}
      {showTip && showTooltip && (
        <div style={{
          position: 'absolute',
          bottom: '100%',
          left: '50%',
          transform: 'translateX(-50%)',
          marginBottom: '8px',
          padding: '10px 14px',
          background: '#1a1a1a',
          color: '#fff',
          borderRadius: '8px',
          fontSize: '11px',
          fontWeight: 400,
          whiteSpace: 'nowrap',
          zIndex: 100,
          boxShadow: '0 4px 16px rgba(0,0,0,0.2)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
            <Sparkles size={12} />
            <span style={{ fontWeight: 600 }}>AI Confidence</span>
          </div>
          <div style={{ color: '#ccc' }}>
            {tooltipContent || `Confidence score: ${Math.round(score)}%`}
          </div>
          {/* Arrow */}
          <div style={{
            position: 'absolute',
            top: '100%',
            left: '50%',
            transform: 'translateX(-50%)',
            border: '6px solid transparent',
            borderTopColor: '#1a1a1a'
          }} />
        </div>
      )}
    </div>
  );
}

// Specialized AI badges for different use cases

interface OrderRiskBadgeProps {
  riskScore: number; // 0-100, higher = more risky
  size?: 'sm' | 'md' | 'lg';
  showDetails?: boolean;
}

export function OrderRiskBadge({ riskScore, size = 'md', showDetails = false }: OrderRiskBadgeProps) {
  // Invert score for display (lower risk = higher confidence)
  const confidenceScore = 100 - riskScore;
  
  let label: string;
  let trend: 'up' | 'down' | 'neutral';
  
  if (riskScore < 30) {
    label = 'Low Risk';
    trend = 'down';
  } else if (riskScore < 60) {
    label = 'Medium Risk';
    trend = 'neutral';
  } else if (riskScore < 80) {
    label = 'High Risk';
    trend = 'up';
  } else {
    label = 'Critical';
    trend = 'up';
  }

  const tooltip = `Risk Score: ${riskScore}/100. ${riskScore > 70 ? 'Recommend manual review.' : 'Within normal parameters.'}`;

  if (!showDetails) {
    return (
      <AIBadge
        score={confidenceScore}
        label={label}
        size={size}
        trend={trend}
        tooltipContent={tooltip}
      />
    );
  }

  // Detailed view with risk factors
  const riskFactors = [
    { name: 'Address', score: Math.random() * 100 },
    { name: 'Payment', score: Math.random() * 100 },
    { name: 'History', score: Math.random() * 100 }
  ];

  return (
    <div style={{
      padding: '12px',
      background: riskScore > 70 ? 'rgba(239,68,68,0.08)' : 'rgba(34,197,94,0.08)',
      borderRadius: '8px',
      border: `1px solid ${riskScore > 70 ? 'rgba(239,68,68,0.2)' : 'rgba(34,197,94,0.2)'}`
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
        <span style={{ fontSize: '12px', fontWeight: 600 }}>Risk Assessment</span>
        <AIBadge score={confidenceScore} label={label} size="sm" trend={trend} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        {riskFactors.map(factor => (
          <div key={factor.name} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '10px', color: 'var(--text-muted)', width: '50px' }}>{factor.name}</span>
            <div style={{ flex: 1, height: '4px', background: 'var(--cream2)', borderRadius: '2px' }}>
              <div style={{
                width: `${factor.score}%`,
                height: '100%',
                background: factor.score > 70 ? 'var(--red)' : factor.score > 40 ? 'var(--amber)' : 'var(--green)',
                borderRadius: '2px'
              }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

interface ChurnPredictionBadgeProps {
  churnRisk: number; // 0-100
  customerValue?: 'high' | 'medium' | 'low';
  size?: 'sm' | 'md' | 'lg';
}

export function ChurnPredictionBadge({ churnRisk, customerValue = 'medium', size = 'md' }: ChurnPredictionBadgeProps) {
  const confidenceScore = 100 - churnRisk;
  
  let label: string;
  if (churnRisk < 30) label = 'Loyal';
  else if (churnRisk < 50) label = 'At Risk';
  else if (churnRisk < 70) label = 'Likely to Churn';
  else label = 'Critical';

  const valueColors = {
    high: 'var(--red)',
    medium: 'var(--amber)',
    low: 'var(--text-muted)'
  };

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
      <AIBadge
        score={confidenceScore}
        label={label}
        size={size}
        trend={churnRisk > 50 ? 'up' : 'down'}
        tooltipContent={`Churn risk: ${churnRisk}%. Customer value: ${customerValue}`}
      />
      {customerValue === 'high' && churnRisk > 40 && (
        <span style={{
          fontSize: '10px',
          padding: '2px 6px',
          background: 'rgba(239,68,68,0.1)',
          color: 'var(--red)',
          borderRadius: '4px',
          fontWeight: 600
        }}>
          HIGH VALUE
        </span>
      )}
    </div>
  );
}

interface QCGradeBadgeProps {
  suggestedGrade: 'A' | 'B' | 'C';
  confidence: number;
  size?: 'sm' | 'md' | 'lg';
}

export function QCGradeBadge({ suggestedGrade, confidence, size = 'md' }: QCGradeBadgeProps) {
  const gradeDescriptions: Record<string, string> = {
    A: 'Like new - resell at full price',
    B: 'Minor wear - resell with discount',
    C: 'Significant wear - liquidation'
  };

  return (
    <AIBadge
      score={confidence}
      label={`QC Grade ${suggestedGrade}`}
      size={size}
      variant="grade"
      grade={suggestedGrade}
      tooltipContent={`AI suggests Grade ${suggestedGrade}: ${gradeDescriptions[suggestedGrade]}`}
    />
  );
}

interface DemandForecastBadgeProps {
  forecastChange: number; // percentage change
  confidence: number;
  period?: string;
  size?: 'sm' | 'md' | 'lg';
}

export function DemandForecastBadge({ 
  forecastChange, 
  confidence, 
  period = 'next 30 days', 
  size = 'md' 
}: DemandForecastBadgeProps) {
  const trend = forecastChange > 5 ? 'up' : forecastChange < -5 ? 'down' : 'neutral';
  const label = `${forecastChange > 0 ? '+' : ''}${forecastChange}% ${period}`;

  return (
    <AIBadge
      score={confidence}
      label={label}
      size={size}
      trend={trend}
      tooltipContent={`AI forecast: ${forecastChange}% demand change expected over ${period} (confidence: ${Math.round(confidence)}%)`}
    />
  );
}

interface AutoGenerateBadgeProps {
  type: 'description' | 'title' | 'tags' | 'meta';
  onGenerate: () => void;
  isGenerating?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

// ─── VerdictAIBadge — Sprint 7/12 shared AI output language ──────────────────
// Used in TicketVerdictBanner and any other AI verdict display.
// confidence: 0-100  |  model: OLLAMA | CLAUDE | GEMINI  |  label: display text

export type AIModel = 'OLLAMA' | 'CLAUDE' | 'GEMINI' | 'ZERON';

interface VerdictAIBadgeProps {
  label: string;
  confidence: number;       // 0-100
  model?: AIModel;
  size?: 'sm' | 'md' | 'lg';
  showModel?: boolean;
}

export function VerdictAIBadge({
  label,
  confidence,
  model,
  size = 'md',
  showModel = true,
}: VerdictAIBadgeProps) {
  const getConfidenceStyle = (c: number): { bg: string; color: string; border: string } => {
    if (c >= 85) return { bg: 'rgba(34,197,94,0.12)', color: 'var(--green)',  border: 'rgba(34,197,94,0.3)' };
    if (c >= 65) return { bg: 'rgba(245,158,11,0.12)', color: 'var(--amber)', border: 'rgba(245,158,11,0.3)' };
    return         { bg: 'rgba(239,68,68,0.12)',  color: 'var(--red)',   border: 'rgba(239,68,68,0.3)' };
  };

  const modelIcon = (m: AIModel) => {
    switch (m) {
      case 'CLAUDE':  return <Brain size={10} />;
      case 'GEMINI':  return <Zap size={10} />;
      case 'OLLAMA':  return <Cpu size={10} />;
      default:        return <Sparkles size={10} />;
    }
  };

  const sizeMap = {
    sm: { padding: '2px 7px',  fontSize: '10px', iconSize: 10 },
    md: { padding: '3px 9px',  fontSize: '11px', iconSize: 12 },
    lg: { padding: '5px 12px', fontSize: '13px', iconSize: 14 },
  };
  const s = sizeMap[size];
  const colors = getConfidenceStyle(confidence);

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'nowrap' }}>
      {/* ✨ label + confidence */}
      <span style={{
        display: 'inline-flex', alignItems: 'center', gap: '4px',
        padding: s.padding, fontSize: s.fontSize, fontWeight: 700,
        background: colors.bg, color: colors.color,
        border: `1px solid ${colors.border}`, borderRadius: '6px',
        whiteSpace: 'nowrap',
      }}>
        <Sparkles size={s.iconSize} />
        {label}
        <span style={{ opacity: 0.8, fontWeight: 500 }}>· {Math.round(confidence)}%</span>
      </span>

      {/* model badge */}
      {showModel && model && (
        <span style={{
          display: 'inline-flex', alignItems: 'center', gap: '3px',
          padding: '2px 6px', fontSize: '9px', fontWeight: 700, letterSpacing: '0.05em',
          background: 'rgba(139,92,246,0.1)', color: 'var(--purple)',
          border: '1px solid rgba(139,92,246,0.2)', borderRadius: '4px',
          whiteSpace: 'nowrap',
        }}>
          {modelIcon(model)}
          {model}
        </span>
      )}
    </div>
  );
}

export function AutoGenerateBadge({
  type,
  onGenerate,
  isGenerating = false,
  size = 'md'
}: AutoGenerateBadgeProps) {
  const labels: Record<string, string> = {
    description: 'AI Description',
    title: 'AI Title',
    tags: 'AI Tags',
    meta: 'AI Meta'
  };

  const sizeStyles = {
    sm: { padding: '4px 8px', fontSize: '10px' },
    md: { padding: '6px 12px', fontSize: '11px' },
    lg: { padding: '8px 16px', fontSize: '12px' }
  };

  return (
    <button
      onClick={onGenerate}
      disabled={isGenerating}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '5px',
        padding: sizeStyles[size].padding,
        background: 'linear-gradient(135deg, var(--purple), #8b5cf6)',
        color: '#fff',
        border: 'none',
        borderRadius: '6px',
        fontSize: sizeStyles[size].fontSize,
        fontWeight: 600,
        cursor: isGenerating ? 'not-allowed' : 'pointer',
        opacity: isGenerating ? 0.7 : 1
      }}
    >
      {isGenerating ? (
        <>
          <div style={{
            width: '12px',
            height: '12px',
            border: '2px solid rgba(255,255,255,0.3)',
            borderTopColor: '#fff',
            borderRadius: '50%',
            animation: 'spin 0.8s linear infinite'
          }} />
          Generating...
        </>
      ) : (
        <>
          <Sparkles size={12} />
          {labels[type]}
        </>
      )}
    </button>
  );
}
