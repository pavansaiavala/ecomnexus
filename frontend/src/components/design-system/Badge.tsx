import type { ReactNode } from 'react';

type BadgeVariant = 
  | 'default' 
  | 'primary' 
  | 'success' 
  | 'warning' 
  | 'danger' 
  | 'info'
  | 'purple'
  | 'orange'
  | 'teal';

interface BadgeProps {
  children: ReactNode;
  variant?: BadgeVariant;
  dot?: boolean;
  className?: string;
}

const variantStyles: Record<BadgeVariant, string> = {
  default: 'bg-[var(--cream-2)] text-[var(--text-secondary)]',
  primary: 'bg-[var(--blue-bg)] text-blue-700',
  success: 'bg-[var(--green-bg)] text-green-700',
  warning: 'bg-[var(--amber-bg)] text-amber-700',
  danger: 'bg-[var(--red-bg)] text-red-700',
  info: 'bg-[var(--blue-bg)] text-blue-700',
  purple: 'bg-[var(--purple-bg)] text-purple-700',
  orange: 'bg-[var(--orange-bg)] text-orange-700',
  teal: 'bg-[var(--teal-bg)] text-teal-700',
};

const dotColors: Record<BadgeVariant, string> = {
  default: 'bg-[var(--text-muted)]',
  primary: 'bg-[var(--blue)]',
  success: 'bg-[var(--green)]',
  warning: 'bg-[var(--amber)]',
  danger: 'bg-[var(--red)]',
  info: 'bg-[var(--blue)]',
  purple: 'bg-[var(--purple)]',
  orange: 'bg-[var(--orange)]',
  teal: 'bg-[var(--teal)]',
};

export default function Badge({ 
  children, 
  variant = 'default', 
  dot = false,
  className = '' 
}: BadgeProps) {
  return (
    <span
      className={`
        inline-flex items-center gap-1.5 
        px-2.5 py-1 
        rounded-md 
        text-[11px] font-semibold tracking-wide
        ${variantStyles[variant]}
        ${className}
      `}
    >
      {dot && (
        <span className={`w-1.5 h-1.5 rounded-full ${dotColors[variant]}`} />
      )}
      {children}
    </span>
  );
}
