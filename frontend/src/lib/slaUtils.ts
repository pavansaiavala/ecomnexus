export interface SLABadgeInfo {
  status: 'ON_TRACK' | 'WARNING' | 'BREACHED';
  hoursRemaining: number;
  hoursElapsed: number;
  progress: number; // 0–100
  label: string;
  color: string;
}

/**
 * Computes SLA badge state based on when an order entered a status.
 *
 * @param enteredAt   ISO timestamp of when the order entered the current status
 * @param slaHours    Maximum hours allowed in this status (SLA breach threshold)
 * @param slaWarningHours  Hours at which to show a warning (default: 75% of slaHours)
 */
export function computeSlaBadge(
  enteredAt: string | null | undefined,
  slaHours: number | null | undefined,
  slaWarningHours?: number | null
): SLABadgeInfo | null {
  if (!enteredAt || !slaHours) return null;

  const now = Date.now();
  const entered = new Date(enteredAt).getTime();
  if (isNaN(entered)) return null;

  const hoursElapsed = (now - entered) / (1000 * 60 * 60);
  const hoursRemaining = Math.max(0, slaHours - hoursElapsed);
  const progress = Math.min(100, (hoursElapsed / slaHours) * 100);

  const warningThreshold = slaWarningHours ?? slaHours * 0.75;

  if (hoursElapsed >= slaHours) {
    return {
      status: 'BREACHED',
      hoursRemaining: 0,
      hoursElapsed,
      progress: 100,
      label: `SLA breached +${Math.round(hoursElapsed - slaHours)}h`,
      color: '#ef4444',
    };
  }

  if (hoursElapsed >= warningThreshold) {
    return {
      status: 'WARNING',
      hoursRemaining,
      hoursElapsed,
      progress,
      label: `${Math.round(hoursRemaining)}h to SLA`,
      color: '#eab308',
    };
  }

  return {
    status: 'ON_TRACK',
    hoursRemaining,
    hoursElapsed,
    progress,
    label: `${Math.round(hoursRemaining)}h remaining`,
    color: '#22c55e',
  };
}
