const GRACE_DAYS = 30;

export interface ConsortiumLifecycleInput {
  status?: string;
  closedAt?: string | null;
}

export interface ConsortiumLifecycle {
  isClosed: boolean;
  isExpired: boolean;
  daysRemaining: number | null;
}

/** Mirrors the backend's consortiumLifecycle.js -- a consortium goes
 *  read-only 30 days after its status flips to Closed. */
export function getConsortiumLifecycle(consortium: ConsortiumLifecycleInput): ConsortiumLifecycle {
  if (consortium.status !== 'Closed' || !consortium.closedAt) {
    return { isClosed: consortium.status === 'Closed', isExpired: false, daysRemaining: null };
  }
  const daysElapsed = Math.floor((Date.now() - new Date(consortium.closedAt).getTime()) / 86400000);
  return {
    isClosed: true,
    isExpired: daysElapsed >= GRACE_DAYS,
    daysRemaining: Math.max(0, GRACE_DAYS - daysElapsed),
  };
}
