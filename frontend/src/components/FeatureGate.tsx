import React from 'react';
import { Sparkles, Lock, ArrowRight, CheckCircle2 } from 'lucide-react';

// Plan tiers in order of increasing capability
type PlanTier = 'FREE' | 'STARTER' | 'GROWTH' | 'BUSINESS' | 'ENTERPRISE';

const PLAN_ORDER: PlanTier[] = ['FREE', 'STARTER', 'GROWTH', 'BUSINESS', 'ENTERPRISE'];

// Feature availability by plan
const FEATURE_MATRIX: Record<string, PlanTier> = {
  // Core features - available on all plans
  'orders_basic': 'FREE',
  'inventory_basic': 'FREE',
  'customers_basic': 'FREE',
  
  // Starter plan features
  'api_access': 'STARTER',
  'webhooks': 'STARTER',
  'custom_reports': 'STARTER',
  'bulk_operations': 'STARTER',
  
  // Growth plan features
  'b2b_portal': 'GROWTH',
  'whatsapp_messaging': 'GROWTH',
  'tally_integration': 'GROWTH',
  'advanced_analytics': 'GROWTH',
  'automation_rules': 'GROWTH',
  'loyalty_program': 'GROWTH',
  
  // Business plan features
  'ondc_network': 'BUSINESS',
  'ai_features': 'BUSINESS',
  'multi_warehouse': 'BUSINESS',
  'white_label': 'BUSINESS',
  'dedicated_support': 'BUSINESS',
  
  // Enterprise features
  'custom_integrations': 'ENTERPRISE',
  'sla_guarantee': 'ENTERPRISE',
  'dedicated_infra': 'ENTERPRISE',
};

interface FeatureGateProps {
  feature: string;
  currentPlan?: PlanTier;
  children: React.ReactNode;
  fallback?: React.ReactNode;
  showUpgradePrompt?: boolean;
}

interface UseFeatureGateResult {
  hasAccess: boolean;
  requiredPlan: PlanTier;
  canUpgrade: boolean;
}

// Hook to check feature access
export function useFeatureGate(feature: string, currentPlan: PlanTier = 'FREE'): UseFeatureGateResult {
  const requiredPlan = FEATURE_MATRIX[feature] || 'FREE';
  const currentPlanIndex = PLAN_ORDER.indexOf(currentPlan);
  const requiredPlanIndex = PLAN_ORDER.indexOf(requiredPlan);
  
  return {
    hasAccess: currentPlanIndex >= requiredPlanIndex,
    requiredPlan,
    canUpgrade: currentPlanIndex < requiredPlanIndex
  };
}

// Check if current plan meets minimum requirement
function hasPlanAccess(currentPlan: PlanTier, minPlan: PlanTier): boolean {
  const currentIndex = PLAN_ORDER.indexOf(currentPlan);
  const minIndex = PLAN_ORDER.indexOf(minPlan);
  return currentIndex >= minIndex;
}

// Plan display names and colors
const PLAN_STYLES: Record<PlanTier, { label: string; color: string; bg: string; gradient: string }> = {
  FREE: {
    label: 'Free',
    color: '#6b7280',
    bg: 'rgba(107,114,128,0.1)',
    gradient: 'linear-gradient(135deg, rgba(107,114,128,0.1), rgba(156,163,175,0.1))'
  },
  STARTER: {
    label: 'Starter',
    color: '#22c55e',
    bg: 'rgba(34,197,94,0.1)',
    gradient: 'linear-gradient(135deg, rgba(34,197,94,0.1), rgba(74,222,128,0.1))'
  },
  GROWTH: {
    label: 'Growth',
    color: '#3b82f6',
    bg: 'rgba(59,130,246,0.1)',
    gradient: 'linear-gradient(135deg, rgba(59,130,246,0.1), rgba(96,165,250,0.1))'
  },
  BUSINESS: {
    label: 'Business',
    color: '#8b5cf6',
    bg: 'rgba(139,92,246,0.1)',
    gradient: 'linear-gradient(135deg, rgba(139,92,246,0.1), rgba(167,139,250,0.1))'
  },
  ENTERPRISE: {
    label: 'Enterprise',
    color: '#f59e0b',
    bg: 'rgba(245,158,11,0.1)',
    gradient: 'linear-gradient(135deg, rgba(245,158,11,0.1), rgba(251,191,36,0.1))'
  }
};

// Feature descriptions for upgrade prompts
const FEATURE_DESCRIPTIONS: Record<string, { title: string; description: string; benefits: string[] }> = {
  'b2b_portal': {
    title: 'B2B Portal',
    description: 'Enable wholesale ordering with custom price tiers and credit limits.',
    benefits: ['Quote management', 'Credit limit tracking', 'Multi-level approvals', 'Consolidated invoicing']
  },
  'whatsapp_messaging': {
    title: 'WhatsApp Business',
    description: 'Send order updates and marketing messages via WhatsApp.',
    benefits: ['Order notifications', 'Shipping updates', 'Abandoned cart recovery', 'Customer support']
  },
  'tally_integration': {
    title: 'Tally Integration',
    description: 'Sync your invoices directly with Tally ERP.',
    benefits: ['Automatic Day Book export', 'Real-time sync', 'GST-compliant ledgers', 'XML export']
  },
  'ondc_network': {
    title: 'ONDC Network',
    description: 'Sell on the Open Network for Digital Commerce.',
    benefits: ['Reach millions of buyers', 'Beckn protocol compliant', 'Catalog syndication', 'Multi-channel orders']
  },
  'ai_features': {
    title: 'AI-Powered Features',
    description: 'Leverage artificial intelligence for smarter operations.',
    benefits: ['Smart order routing', 'Churn prediction', 'Demand forecasting', 'Automated responses']
  },
  'advanced_analytics': {
    title: 'Advanced Analytics',
    description: 'Deep insights into your business performance.',
    benefits: ['Custom dashboards', 'Predictive analytics', 'Cohort analysis', 'Revenue attribution']
  },
  'loyalty_program': {
    title: 'Loyalty Program',
    description: 'Reward your customers and increase retention.',
    benefits: ['Points system', 'Tier management', 'Referral tracking', 'Personalized rewards']
  },
  'automation_rules': {
    title: 'Automation Rules',
    description: 'Automate repetitive tasks with custom workflows.',
    benefits: ['Visual workflow builder', 'Conditional logic', 'Multi-step actions', 'Scheduled tasks']
  },
  'api_access': {
    title: 'API Access',
    description: 'Build custom integrations with our REST API.',
    benefits: ['Full API access', 'Webhook support', 'API key management', 'Rate limit increases']
  },
  'webhooks': {
    title: 'Webhook Integration',
    description: 'Receive real-time notifications for events.',
    benefits: ['Event subscriptions', 'Custom endpoints', 'Retry logic', 'Delivery logs']
  },
  'default': {
    title: 'Premium Feature',
    description: 'This feature is available on a higher tier plan.',
    benefits: ['Enhanced capabilities', 'Priority support', 'Advanced options', 'Scalability']
  }
};

export default function FeatureGate({
  feature,
  currentPlan = 'FREE',
  children,
  fallback,
  showUpgradePrompt = true
}: FeatureGateProps) {
  const { hasAccess, requiredPlan, canUpgrade } = useFeatureGate(feature, currentPlan);
  
  if (hasAccess) {
    return <>{children}</>;
  }

  if (fallback) {
    return <>{fallback}</>;
  }

  if (!showUpgradePrompt) {
    return null;
  }

  const featureInfo = FEATURE_DESCRIPTIONS[feature] || FEATURE_DESCRIPTIONS.default;
  const planStyle = PLAN_STYLES[requiredPlan];
  const currentPlanStyle = PLAN_STYLES[currentPlan];

  return (
    <div style={{
      padding: '32px',
      background: planStyle.gradient,
      border: `1px dashed ${planStyle.color}40`,
      borderRadius: '12px',
      textAlign: 'center'
    }}>
      {/* Icon */}
      <div style={{
        width: '64px',
        height: '64px',
        borderRadius: '16px',
        background: planStyle.bg,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        margin: '0 auto 20px'
      }}>
        <Sparkles size={32} color={planStyle.color} />
      </div>

      {/* Title */}
      <h3 style={{
        fontSize: '20px',
        fontWeight: 700,
        marginBottom: '8px',
        color: 'var(--text-primary)'
      }}>
        {featureInfo.title}
      </h3>

      {/* Description */}
      <p style={{
        fontSize: '14px',
        color: 'var(--text-muted)',
        marginBottom: '16px',
        maxWidth: '400px',
        marginLeft: 'auto',
        marginRight: 'auto',
        lineHeight: 1.5
      }}>
        {featureInfo.description}
      </p>

      {/* Current vs Required Plan */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '12px',
        marginBottom: '20px'
      }}>
        <span style={{
          padding: '6px 12px',
          borderRadius: '6px',
          background: currentPlanStyle.bg,
          color: currentPlanStyle.color,
          fontSize: '12px',
          fontWeight: 700
        }}>
          {currentPlanStyle.label}
        </span>
        <ArrowRight size={16} color="var(--text-muted)" />
        <span style={{
          padding: '6px 12px',
          borderRadius: '6px',
          background: planStyle.bg,
          color: planStyle.color,
          fontSize: '12px',
          fontWeight: 700
        }}>
          {planStyle.label}
        </span>
      </div>

      {/* Benefits */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(2, 1fr)',
        gap: '8px',
        maxWidth: '400px',
        margin: '0 auto 24px',
        textAlign: 'left'
      }}>
        {featureInfo.benefits.map((benefit, index) => (
          <div
            key={index}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '13px',
              color: 'var(--text-primary)'
            }}
          >
            <CheckCircle2 size={14} color={planStyle.color} />
            {benefit}
          </div>
        ))}
      </div>

      {/* Upgrade Button */}
      <button
        onClick={() => window.open(`/settings/billing?upgrade=${requiredPlan}&feature=${feature}`, '_blank')}
        style={{
          padding: '12px 28px',
          background: planStyle.color,
          color: '#fff',
          border: 'none',
          borderRadius: '10px',
          fontSize: '14px',
          fontWeight: 600,
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '8px',
          transition: 'all 0.2s',
          boxShadow: `0 4px 12px ${planStyle.color}40`
        }}
      >
        Upgrade to {planStyle.label}
        <ArrowRight size={16} />
      </button>

      {/* Compare Plans Link */}
      <a
        href="/settings/billing"
        style={{
          display: 'block',
          marginTop: '16px',
          fontSize: '13px',
          color: 'var(--text-muted)',
          textDecoration: 'none'
        }}
      >
        Compare all plans
      </a>
    </div>
  );
}

// Compact version for inline usage
export function FeatureGateBadge({ feature, currentPlan = 'FREE' }: { feature: string; currentPlan?: PlanTier }) {
  const { hasAccess, requiredPlan } = useFeatureGate(feature, currentPlan);
  
  if (hasAccess) {
    return null;
  }

  const planStyle = PLAN_STYLES[requiredPlan];

  return (
    <span style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: '4px',
      padding: '2px 8px',
      borderRadius: '4px',
      background: planStyle.bg,
      color: planStyle.color,
      fontSize: '10px',
      fontWeight: 700,
      textTransform: 'uppercase'
    }}>
      <Lock size={10} />
      {planStyle.label}
    </span>
  );
}

// Wrapper for disabled elements
export function FeatureGateOverlay({
  feature,
  currentPlan = 'FREE',
  children
}: {
  feature: string;
  currentPlan?: PlanTier;
  children: React.ReactNode;
}) {
  const { hasAccess, requiredPlan } = useFeatureGate(feature, currentPlan);
  const planStyle = PLAN_STYLES[requiredPlan];

  if (hasAccess) {
    return <>{children}</>;
  }

  return (
    <div style={{ position: 'relative' }}>
      <div style={{ filter: 'blur(2px)', opacity: 0.5, pointerEvents: 'none' }}>
        {children}
      </div>
      <div style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(255,255,255,0.8)',
        borderRadius: '8px'
      }}>
        <button
          onClick={() => window.open(`/settings/billing?upgrade=${requiredPlan}&feature=${feature}`, '_blank')}
          style={{
            padding: '10px 20px',
            background: planStyle.color,
            color: '#fff',
            border: 'none',
            borderRadius: '8px',
            fontSize: '13px',
            fontWeight: 600,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '6px'
          }}
        >
          <Lock size={14} />
          Unlock with {planStyle.label}
        </button>
      </div>
    </div>
  );
}

// Feature list with plan indicators
export function FeatureList({ currentPlan = 'FREE' }: { currentPlan?: PlanTier }) {
  const features = Object.entries(FEATURE_MATRIX);
  
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {features.map(([feature, minPlan]) => {
        const hasAccess = hasPlanAccess(currentPlan, minPlan);
        const planStyle = PLAN_STYLES[minPlan];
        
        return (
          <div
            key={feature}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '10px 12px',
              borderRadius: '6px',
              background: hasAccess ? 'rgba(34,197,94,0.05)' : 'var(--cream)'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              {hasAccess ? (
                <CheckCircle2 size={16} color="var(--green)" />
              ) : (
                <Lock size={16} color="var(--text-muted)" />
              )}
              <span style={{
                fontSize: '13px',
                color: hasAccess ? 'var(--text-primary)' : 'var(--text-muted)'
              }}>
                {feature.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
              </span>
            </div>
            <span style={{
              fontSize: '10px',
              padding: '2px 8px',
              borderRadius: '4px',
              background: planStyle.bg,
              color: planStyle.color,
              fontWeight: 600
            }}>
              {planStyle.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}
