import { useEffect, useState } from 'react';
import {
  getDownloadLimitLiftInfo,
  type DownloadLimitLiftInfo,
  type UserEntitlements,
} from '../services/userApi';

/**
 * Computes and keeps live-updated download limit lift-off date/time + countdown
 * whenever the user is on the Free plan with a known reset timestamp.
 */
export function useDownloadLimitLift(
  entitlements?: UserEntitlements | null,
  active = true
): {
  isAtFreeLimit: boolean;
  liftInfo: DownloadLimitLiftInfo | null;
} {
  const isPro = Boolean(entitlements?.isPro);
  const weeklyLimit = entitlements?.weeklyDownloadLimit ?? 4;
  const weeklyUsed = entitlements?.weeklyDownloadsUsed ?? 0;
  const weeklyRemaining = isPro
    ? null
    : Math.max(0, entitlements?.weeklyDownloadsRemaining ?? weeklyLimit - weeklyUsed);
  const isAtFreeLimit = Boolean(
    entitlements && !isPro && weeklyRemaining !== null && weeklyRemaining <= 0
  );
  const resetAt = !isPro ? entitlements?.weeklyDownloadResetAt ?? null : null;

  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!active || !resetAt) return;
    setNowMs(Date.now());
    const remaining = resetAt - Date.now();
    // Tick every second when under 1 hour remaining, every 30s otherwise
    const intervalMs = remaining > 0 && remaining < 60 * 60 * 1000 ? 1000 : 30_000;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [active, resetAt]);

  const liftInfo = getDownloadLimitLiftInfo(resetAt, nowMs);
  return { isAtFreeLimit, liftInfo };
}
