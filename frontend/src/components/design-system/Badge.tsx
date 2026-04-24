import type { ReactNode } from 'react';

type BadgeVariant =
  | 'default'
  | 'primary'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'
  | 'accent'
  | 'teal';

interface BadgeProps {
  children: ReactNode;
  variant?: BadgeVariant;
  dot?: boolean;
  className?: string;
}

const variantStyles: Record<BadgeVariant, string> = {
  default: 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] border-[var(--border-light)]',
  primary: 'bg-[var(--blue-soft)] text-[var(--blue-dark)] border-[var(--blue-light)]',
  success: 'bg-[var(--green-soft)] text-[var(--green-dark)] border-[var(--green-light)]',
  warning: 'bg-[var(--accent-soft)] text-[var(--accent-dark)] border-[var(--accent-light)]',
  danger: 'bg-[var(--red-soft)] text-[var(--red-dark)] border-[var(--red-light)]',
  info: 'bg-[var(--blue-soft)] text-[var(--blue-dark)] border-[var(--blue-light)]',
  accent: 'bg-[var(--accent-soft)] text-[var(--accent-dark)] border-[var(--accent-light)]',
  teal: 'bg-[var(--secondary-soft)] text-[var(--secondary-dark)] border-[var(--secondary-light)]',
};

const dotColors: Record<BadgeVariant, string> = {
  default: 'bg-[var(--text-muted)]',
  primary: 'bg-[var(--blue)]',
  success: 'bg-[var(--green)]',
  warning: 'bg-[var(--accent)]',
  danger: 'bg-[var(--red)]',
  info: 'bg-[var(--blue)]',
  accent: 'bg-[var(--accent)]',
  teal: 'bg-[var(--secondary)]',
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
        px-2 py-0.5
        rounded-[var(--radius-xs)]
        text-[11px] font-medium tracking-wide font-mono
        border
        ${variantStyles[variant]}
        ${className}
      `}
    >
      {dot && (
        <span className={`w-1 h-1 rounded-full ${dotColors[variant]}`} aria-hidden="true" />
      )}
      {children}
    </span>
  );
}
