import { Clock, AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';

interface SLABadgeProps {
  deadline?: string;
  type?: 'ship' | 'deliver';
  size?: 'sm' | 'md' | 'lg';
  showProgress?: boolean;
  className?: string;
}

interface SLAMetrics {
  status: 'healthy' | 'at_risk' | 'breached' | 'completed';
  timeRemaining: number; // in minutes
  percentageRemaining: number;
  label: string;
  color: string;
  bgColor: string;
}

export default function SLABadge({ 
  deadline, 
  type = 'ship',
  size = 'md',
  showProgress = true,
  className = ''
}: SLABadgeProps) {
  if (!deadline) {
    const styles = getSizeStyles(size);
    return (
      <span style={{
        color: 'var(--text-muted)',
        fontSize: styles.fontSize,
        padding: styles.padding,
        borderRadius: styles.borderRadius
      }} className={className}>
        —
      </span>
    );
  }

  const metrics = calculateSLAMetrics(deadline);
  const icon = getIcon(metrics.status, size);

  const sizeStyles = getSizeStyles(size);

  return (
    <div 
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: size === 'sm' ? '4px' : '6px',
        padding: sizeStyles.padding,
        background: metrics.bgColor,
        borderRadius: sizeStyles.borderRadius,
        border: `1px solid ${metrics.color}30`,
        fontSize: sizeStyles.fontSize,
        fontWeight: 600,
        color: metrics.color,
        whiteSpace: 'nowrap'
      }}
      className={className}
      title={getTooltipText(metrics, type)}
    >
      {icon}
      
      {showProgress && metrics.status !== 'completed' && metrics.status !== 'breached' && (
        <div style={{
          width: size === 'sm' ? '24px' : size === 'md' ? '32px' : '40px',
          height: size === 'sm' ? '2px' : '3px',
          background: 'rgba(0,0,0,0.1)',
          borderRadius: '2px',
          overflow: 'hidden'
        }}>
          <div style={{
            width: `${metrics.percentageRemaining}%`,
            height: '100%',
            background: metrics.color,
            borderRadius: '2px',
            transition: 'width 0.3s ease'
          }} />
        </div>
      )}
      
      <span style={{ fontFamily: 'var(--mono)' }}>{metrics.label}</span>
      
      {metrics.status === 'breached' && (
        <span style={{
          fontSize: '9px',
          padding: '1px 4px',
          background: metrics.color,
          color: '#fff',
          borderRadius: '3px',
          marginLeft: '2px'
        }}>
          BREACH
        </span>
      )}
    </div>
  );
}

function calculateSLAMetrics(deadline: string): SLAMetrics {
  const deadlineDate = new Date(deadline);
  const now = new Date();
  const diffMs = deadlineDate.getTime() - now.getTime();
  const diffMinutes = Math.floor(diffMs / (1000 * 60));
  
  // Assume 24 hours SLA for calculation of percentage
  const totalSLAMinutes = 24 * 60;
  const percentageRemaining = Math.max(0, Math.min(100, (diffMinutes / totalSLAMinutes) * 100));

  if (diffMinutes < 0) {
    const hoursOverdue = Math.abs(Math.floor(diffMinutes / 60));
    return {
      status: 'breached',
      timeRemaining: diffMinutes,
      percentageRemaining: 0,
      label: hoursOverdue > 24 
        ? `${Math.floor(hoursOverdue / 24)}d overdue`
        : `${hoursOverdue}h overdue`,
      color: 'var(--red)',
      bgColor: 'rgba(239,68,68,0.1)'
    };
  }

  if (diffMinutes === 0) {
    return {
      status: 'breached',
      timeRemaining: 0,
      percentageRemaining: 0,
      label: 'Due now',
      color: 'var(--red)',
      bgColor: 'rgba(239,68,68,0.1)'
    };
  }

  // Format time remaining
  let label: string;
  if (diffMinutes < 60) {
    label = `${diffMinutes}m`;
  } else if (diffMinutes < 24 * 60) {
    const hours = Math.floor(diffMinutes / 60);
    const mins = diffMinutes % 60;
    label = mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  } else {
    const days = Math.floor(diffMinutes / (24 * 60));
    const hours = Math.floor((diffMinutes % (24 * 60)) / 60);
    label = hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  }

  // Determine status based on remaining time
  if (percentageRemaining > 60) {
    return {
      status: 'healthy',
      timeRemaining: diffMinutes,
      percentageRemaining,
      label,
      color: 'var(--green)',
      bgColor: 'rgba(34,197,94,0.1)'
    };
  } else if (percentageRemaining > 20) {
    return {
      status: 'at_risk',
      timeRemaining: diffMinutes,
      percentageRemaining,
      label,
      color: 'var(--amber)',
      bgColor: 'rgba(245,158,11,0.1)'
    };
  } else {
    return {
      status: 'at_risk',
      timeRemaining: diffMinutes,
      percentageRemaining,
      label,
      color: 'var(--orange)',
      bgColor: 'rgba(249,115,22,0.08)'
    };
  }
}

function getIcon(status: SLAMetrics['status'], size: SLABadgeProps['size']) {
  const iconSize = size === 'sm' ? 10 : size === 'md' ? 12 : 14;
  
  switch (status) {
    case 'healthy':
      return <CheckCircle2 size={iconSize} />;
    case 'at_risk':
      return <AlertTriangle size={iconSize} />;
    case 'breached':
      return <XCircle size={iconSize} />;
    case 'completed':
      return <CheckCircle2 size={iconSize} />;
    default:
      return <Clock size={iconSize} />;
  }
}

function getSizeStyles(size: SLABadgeProps['size']) {
  switch (size) {
    case 'sm':
      return {
        padding: '2px 6px',
        borderRadius: '4px',
        fontSize: '10px'
      };
    case 'lg':
      return {
        padding: '6px 12px',
        borderRadius: '8px',
        fontSize: '13px'
      };
    default:
      return {
        padding: '4px 10px',
        borderRadius: '6px',
        fontSize: '11px'
      };
  }
}

function getTooltipText(metrics: SLAMetrics, type: SLABadgeProps['type']): string {
  const typeLabel = type === 'ship' ? 'Ship' : 'Deliver';
  
  switch (metrics.status) {
    case 'healthy':
      return `${typeLabel} SLA: ${metrics.timeRemaining} minutes remaining`;
    case 'at_risk':
      return `${typeLabel} SLA: At risk - ${metrics.timeRemaining} minutes remaining`;
    case 'breached':
      return `${typeLabel} SLA: Breached by ${Math.abs(metrics.timeRemaining)} minutes`;
    case 'completed':
      return `${typeLabel} SLA: Completed on time`;
    default:
      return `${typeLabel} SLA`;
  }
}

// Batch SLA display component for orders list
interface SLABatchDisplayProps {
  shipDeadline?: string;
  deliverDeadline?: string;
  compact?: boolean;
}

export function SLABatchDisplay({ shipDeadline, deliverDeadline, compact = false }: SLABatchDisplayProps) {
  if (compact) {
    // Show only the most urgent SLA
    const shipMetrics = shipDeadline ? calculateSLAMetrics(shipDeadline) : null;
    const deliverMetrics = deliverDeadline ? calculateSLAMetrics(deliverDeadline) : null;
    
    let urgent = shipMetrics;
    if (deliverMetrics && (!urgent || deliverMetrics.timeRemaining < urgent.timeRemaining)) {
      urgent = deliverMetrics;
    }
    
    if (!urgent) return <span style={{ color: 'var(--text-muted)', fontSize: '11px' }}>—</span>;
    
    return (
      <SLABadge 
        deadline={shipDeadline && deliverMetrics && deliverMetrics.timeRemaining < shipMetrics!.timeRemaining 
          ? deliverDeadline 
          : shipDeadline}
        type={shipDeadline && deliverMetrics && deliverMetrics.timeRemaining < shipMetrics!.timeRemaining 
          ? 'deliver' 
          : 'ship'}
        size="sm"
        showProgress={false}
      />
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
      {shipDeadline && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span style={{ fontSize: '10px', color: 'var(--text-muted)', width: '40px' }}>Ship:</span>
          <SLABadge deadline={shipDeadline} type="ship" size="sm" />
        </div>
      )}
      {deliverDeadline && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span style={{ fontSize: '10px', color: 'var(--text-muted)', width: '40px' }}>Deliver:</span>
          <SLABadge deadline={deliverDeadline} type="deliver" size="sm" />
        </div>
      )}
    </div>
  );
}
