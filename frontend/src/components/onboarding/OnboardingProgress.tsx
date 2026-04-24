interface OnboardingProgressProps {
  percent: number;
}

export default function OnboardingProgress({ percent }: OnboardingProgressProps) {
  return (
    <div
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 100,
        height: '3px',
        background: 'var(--bg-tertiary)',
        width: '100%',
        flexShrink: 0,
      }}
    >
      <div
        style={{
          height: '3px',
          background: 'var(--grad-sun-veggie)',
          width: `${Math.min(100, Math.max(0, percent))}%`,
          transition: 'width 0.6s ease',
          borderRadius: '0 2px 2px 0',
        }}
      />
    </div>
  );
}
