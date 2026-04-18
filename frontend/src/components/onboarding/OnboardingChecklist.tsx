import React, { useState, useEffect } from 'react';
import {
  CheckCircle2, Circle, ChevronRight, Building2, Users, Package,
  Warehouse, Truck, CreditCard, Bell, ShoppingCart, X,
  Sparkles, Loader2
} from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

interface OnboardingStep {
  id: string;
  label: string;
  description: string;
  link: string;
  icon: React.ElementType;
  optional?: boolean;
}

const ONBOARDING_STEPS: OnboardingStep[] = [
  {
    id: 'company_info',
    label: 'Complete company info',
    description: 'Add your business details and GST information',
    link: '/settings?tab=finance',
    icon: Building2
  },
  {
    id: 'first_user',
    label: 'Invite your team',
    description: 'Add at least one team member',
    link: '/users',
    icon: Users
  },
  {
    id: 'first_product',
    label: 'Add your first product',
    description: 'Create a product in your catalog',
    link: '/products?create=true',
    icon: Package
  },
  {
    id: 'first_warehouse',
    label: 'Configure warehouse',
    description: 'Set up your primary warehouse location',
    link: '/settings?tab=warehouses',
    icon: Warehouse
  },
  {
    id: 'carrier_config',
    label: 'Connect a carrier',
    description: 'Link at least one shipping carrier',
    link: '/settings?tab=logistics',
    icon: Truck
  },
  {
    id: 'payment_gateway',
    label: 'Connect payment gateway',
    description: 'Enable payment processing',
    link: '/settings?tab=integrations',
    icon: CreditCard
  },
  {
    id: 'notification_tpl',
    label: 'Review notification templates',
    description: 'Customize your customer communications',
    link: '/settings?tab=notifications',
    icon: Bell,
    optional: true
  },
  {
    id: 'first_order',
    label: 'Create test order',
    description: 'Process a test order to verify setup',
    link: '/orders?create=true',
    icon: ShoppingCart
  },
];

interface OnboardingProgress {
  completed: string[];
  completionPercentage: number;
  tenantCreatedAt: string;
}

interface OnboardingChecklistProps {
  dismissible?: boolean;
  onDismiss?: () => void;
}

export default function OnboardingChecklist({ dismissible = true, onDismiss }: OnboardingChecklistProps) {
  const [progress, setProgress] = useState<OnboardingProgress | null>(null);
  const [loading, setLoading] = useState(true);
  const [collapsed, setCollapsed] = useState(false);
  const { success } = useToast();

  useEffect(() => {
    loadProgress();
  }, []);

  const loadProgress = async () => {
    try {
      // Try to fetch from API first
      const data = await api.settings?.getOnboardingProgress?.();
      if (data) {
        setProgress(data);
      } else {
        // Fallback to local storage or default
        const stored = localStorage.getItem('nexus_onboarding_progress');
        if (stored) {
          setProgress(JSON.parse(stored));
        } else {
          setProgress({
            completed: [],
            completionPercentage: 0,
            tenantCreatedAt: new Date().toISOString()
          });
        }
      }
    } catch (e) {
      console.error('Failed to load onboarding progress');
      // Use local fallback
      const stored = localStorage.getItem('nexus_onboarding_progress');
      if (stored) {
        setProgress(JSON.parse(stored));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleStepClick = (step: OnboardingStep) => {
    // Navigate to the step's link
    window.location.href = step.link;
  };

  const handleMarkComplete = async (stepId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    
    const newCompleted = [...(progress?.completed || []), stepId];
    const percentage = Math.round((newCompleted.length / ONBOARDING_STEPS.length) * 100);
    
    const updated = {
      ...progress,
      completed: newCompleted,
      completionPercentage: percentage
    } as OnboardingProgress;
    
    setProgress(updated);
    localStorage.setItem('nexus_onboarding_progress', JSON.stringify(updated));
    
    try {
      await api.settings?.updateOnboardingProgress?.({ stepId, completed: true });
    } catch (e) {
      // Silent fail - local storage already updated
    }
    
    success('Step marked as complete');
  };

  const handleDismiss = () => {
    if (onDismiss) {
      onDismiss();
    }
    localStorage.setItem('nexus_onboarding_dismissed', 'true');
  };

  // Check if checklist should be hidden
  const isDismissed = localStorage.getItem('nexus_onboarding_dismissed') === 'true';
  const isComplete = progress?.completionPercentage === 100;
  
  if (isDismissed || isComplete) {
    return null;
  }

  if (loading) {
    return (
      <div style={{
        padding: '24px',
        background: '#fff',
        borderRadius: '12px',
        marginBottom: '16px',
        border: '1px solid var(--card-border)',
        boxShadow: 'var(--shadow)',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center'
      }}>
        <Loader2 size={20} className="animate-spin" style={{ color: 'var(--orange)' }} />
      </div>
    );
  }

  const completedCount = progress?.completed?.length || 0;
  const totalSteps = ONBOARDING_STEPS.length;
  const percentage = Math.round((completedCount / totalSteps) * 100);

  return (
    <div style={{
      padding: '24px',
      background: '#fff',
      borderRadius: '12px',
      marginBottom: '16px',
      border: '1px solid var(--card-border)',
      boxShadow: 'var(--shadow)',
      position: 'relative'
    }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{
            width: '44px',
            height: '44px',
            borderRadius: '12px',
            background: 'linear-gradient(135deg, var(--orange), var(--purple))',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            <Sparkles size={22} color="#fff" />
          </div>
          <div>
            <h3 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '2px' }}>
              Welcome to Nexus! Let's get you set up.
            </h3>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
              Complete these steps to get the most out of your account
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{
            fontSize: '14px',
            fontWeight: 700,
            color: percentage === 100 ? 'var(--green)' : 'var(--orange)'
          }}>
            {percentage}%
          </span>
          {dismissible && (
            <button
              onClick={handleDismiss}
              style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                padding: '4px',
                color: 'var(--text-muted)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
              title="Dismiss"
            >
              <X size={18} />
            </button>
          )}
        </div>
      </div>

      {/* Progress Bar */}
      <div style={{
        height: '6px',
        background: 'var(--cream-2)',
        borderRadius: '3px',
        marginBottom: '20px',
        overflow: 'hidden'
      }}>
        <div style={{
          width: `${percentage}%`,
          height: '100%',
          background: percentage === 100 ? 'var(--green)' : 'var(--orange)',
          borderRadius: '3px',
          transition: 'width 0.3s ease'
        }} />
      </div>

      {/* Steps */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {ONBOARDING_STEPS.map((step, index) => {
          const isCompleted = progress?.completed?.includes(step.id);
          const Icon = step.icon;

          if (collapsed && isCompleted) {
            return null;
          }

          return (
            <div
              key={step.id}
              onClick={() => handleStepClick(step)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                padding: '12px 16px',
                borderRadius: '10px',
                background: isCompleted ? 'rgba(34,197,94,0.05)' : 'var(--cream)',
                border: `1px solid ${isCompleted ? 'rgba(34,197,94,0.2)' : 'transparent'}`,
                cursor: 'pointer',
                transition: 'all 0.2s',
                opacity: isCompleted ? 0.8 : 1
              }}
            >
              <button
                onClick={(e) => !isCompleted && handleMarkComplete(step.id, e)}
                style={{
                  width: '24px',
                  height: '24px',
                  borderRadius: '50%',
                  border: `2px solid ${isCompleted ? 'var(--green)' : 'var(--card-border)'}`,
                  background: isCompleted ? 'var(--green)' : 'transparent',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: isCompleted ? 'default' : 'pointer',
                  flexShrink: 0,
                  padding: 0
                }}
              >
                {isCompleted && <CheckCircle2 size={14} color="#fff" />}
              </button>

              <div style={{
                width: '36px',
                height: '36px',
                borderRadius: '8px',
                background: isCompleted ? 'var(--green)' : 'var(--card-bg)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}>
                <Icon size={18} style={{ color: isCompleted ? '#fff' : 'var(--text-muted)' }} />
              </div>

              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{
                    fontSize: '14px',
                    fontWeight: 600,
                    textDecoration: isCompleted ? 'line-through' : 'none',
                    color: isCompleted ? 'var(--text-muted)' : 'var(--text-primary)'
                  }}>
                    {step.label}
                  </span>
                  {step.optional && (
                    <span style={{
                      fontSize: '10px',
                      padding: '2px 6px',
                      background: 'var(--cream-2)',
                      borderRadius: '4px',
                      color: 'var(--text-muted)'
                    }}>
                      Optional
                    </span>
                  )}
                </div>
                <p style={{
                  fontSize: '12px',
                  color: 'var(--text-muted)',
                  marginTop: '2px'
                }}>
                  {step.description}
                </p>
              </div>

              <ChevronRight size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
            </div>
          );
        })}
      </div>

      {/* Collapse Toggle */}
      {completedCount > 0 && (
        <button
          onClick={() => setCollapsed(!collapsed)}
          style={{
            marginTop: '16px',
            padding: '8px 16px',
            background: 'none',
            border: 'none',
            color: 'var(--text-muted)',
            fontSize: '13px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '6px'
          }}
        >
          {collapsed ? `Show completed (${completedCount})` : 'Hide completed'}
        </button>
      )}
    </div>
  );
}

// Compact version for sidebar/dashboard
export function OnboardingProgressMini() {
  const [progress, setProgress] = useState<OnboardingProgress | null>(null);

  useEffect(() => {
    const stored = localStorage.getItem('nexus_onboarding_progress');
    if (stored) {
      setProgress(JSON.parse(stored));
    }
  }, []);

  const percentage = progress?.completionPercentage || 0;
  const isDismissed = localStorage.getItem('nexus_onboarding_dismissed') === 'true';

  if (isDismissed || percentage === 100) {
    return null;
  }

  return (
    <div style={{
      padding: '16px',
      background: 'linear-gradient(135deg, rgba(255,107,53,0.1), rgba(139,92,246,0.1))',
      borderRadius: '10px',
      marginBottom: '16px'
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
        <span style={{ fontSize: '13px', fontWeight: 600 }}>Setup Progress</span>
        <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--orange)' }}>{percentage}%</span>
      </div>
      <div style={{
        height: '4px',
        background: 'rgba(0,0,0,0.1)',
        borderRadius: '2px',
        overflow: 'hidden'
      }}>
        <div style={{
          width: `${percentage}%`,
          height: '100%',
          background: 'var(--orange)',
          borderRadius: '2px',
          transition: 'width 0.3s ease'
        }} />
      </div>
      <a
        href="/dashboard?onboarding=true"
        style={{
          display: 'inline-block',
          marginTop: '8px',
          fontSize: '12px',
          color: 'var(--orange)',
          textDecoration: 'none',
          fontWeight: 600
        }}
      >
        Continue setup →
      </a>
    </div>
  );
}
