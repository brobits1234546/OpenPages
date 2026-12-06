import { ArrowUpRight, Clock } from 'lucide-react';
import type { DownloadLimitLiftInfo } from '../services/userApi';

interface DownloadLimitLiftNoticeProps {
  liftInfo: DownloadLimitLiftInfo | null;
  weeklyUsed?: number;
  weeklyLimit?: number;
  variant?: 'editorial' | 'compact';
  showEmailHint?: boolean;
  onUpgradePro?: () => void;
  className?: string;
}

export function DownloadLimitLiftNotice({
  liftInfo,
  weeklyUsed = 4,
  weeklyLimit = 4,
  variant = 'editorial',
  showEmailHint = true,
  onUpgradePro,
  className = '',
}: DownloadLimitLiftNoticeProps) {
  if (variant === 'compact') {
    if (!liftInfo) return null;
    return (
      <div
        role="status"
        className={`rounded-xl border border-[#141414]/10 dark:border-white/10 bg-[#ECE7E2]/50 dark:bg-white/[0.03] px-3.5 py-2.5 text-[12.5px] text-[#4A453F] dark:text-[#BDB6AC] tabular-nums ${className}`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2 min-w-0">
            <Clock className="w-3.5 h-3.5 text-[#008C96] dark:text-[#29C8D3] shrink-0" />
            <span className="truncate">
              {liftInfo.isLifted ? (
                'Weekly downloads are ready again'
              ) : (
                <>
                  Limit lifts{' '}
                  <strong className="font-semibold text-[#141414] dark:text-[#F5F2EE]">
                    {liftInfo.dateTimeLabel}
                  </strong>
                </>
              )}
            </span>
          </div>
          <span className="text-[12px] font-semibold text-[#008C96] dark:text-[#29C8D3] shrink-0">
            {liftInfo.countdownLabel}
          </span>
        </div>
        {showEmailHint && !liftInfo.isLifted && (
          <p className="mt-1 pl-5.5 text-[11.5px] text-[#6B655D] dark:text-[#8E887E]">
            We&apos;ll email you when your free download slots reopen.
          </p>
        )}
      </div>
    );
  }

  return (
    <div
      role="status"
      className={`rounded-xl border border-[#141414]/12 dark:border-white/12 bg-[#ECE7E2]/60 dark:bg-white/[0.035] px-4 py-3 tabular-nums ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <div className="inline-flex items-center gap-2 text-[13px] font-medium text-[#141414] dark:text-[#F5F2EE]">
          <Clock className="w-3.5 h-3.5 text-[#008C96] dark:text-[#29C8D3] shrink-0" />
          <span>
            Weekly limit reached ({weeklyUsed}/{weeklyLimit})
            {liftInfo && !liftInfo.isLifted && (
              <>
                {' '}
                · Lifts{' '}
                <strong className="font-semibold">{liftInfo.dateTimeLabel}</strong>
              </>
            )}
          </span>
        </div>

        {liftInfo && (
          <span className="text-[12px] font-semibold text-[#008C96] dark:text-[#29C8D3]">
            {liftInfo.countdownLabel}
          </span>
        )}
      </div>

      <div className="mt-1.5 pl-5.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[12px] text-[#5E5851] dark:text-[#9CA3AF]">
        <span>
          {liftInfo?.isLifted
            ? 'Your download quota has reopened — refresh to continue.'
            : showEmailHint
            ? "We'll send an email as soon as your next free slot opens."
            : 'Free plan includes 4 rolling weekly EPUB downloads.'}
        </span>

        {onUpgradePro && (
          <button
            type="button"
            onClick={onUpgradePro}
            className="inline-flex items-center gap-0.5 font-semibold text-[#008C96] dark:text-[#29C8D3] hover:underline cursor-pointer"
          >
            <span>Unlock unlimited</span>
            <ArrowUpRight className="w-3 h-3" />
          </button>
        )}
      </div>
    </div>
  );
}
