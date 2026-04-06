import { cn, getStatusColor } from '../../lib/utils';
import type { OrderStatus } from '../../types';

interface BadgeProps {
  children?: React.ReactNode;
  variant?: 'default' | 'success' | 'warning' | 'error' | 'info';
  status?: OrderStatus;
  className?: string;
}

const variantStyles: Record<string, string> = {
  default: 'bg-slate-100 text-slate-700',
  success: 'bg-green-100 text-green-800',
  warning: 'bg-amber-100 text-amber-800',
  error: 'bg-red-100 text-red-800',
  info: 'bg-blue-100 text-blue-800',
};

export default function Badge({ children, variant = 'default', status, className }: BadgeProps) {
  const colorClass = status ? getStatusColor(status) : variantStyles[variant];

  return (
    <span className={cn('badge', colorClass, className)}>
      {status ? status.replace(/_/g, ' ') : children}
    </span>
  );
}
