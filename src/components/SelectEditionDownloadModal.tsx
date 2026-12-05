import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  BookDown,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  FolderDown,
  HardDrive,
  Layers,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import type { FullBookDetails } from '../services/booksApi';
import {
  buildCorrectEpubFilename,
  cancelActiveDownload,
  discoverDownloadableEditions,
  downloadBookEditionAsEpub,
  getActiveDownloads,
  getDownloadedBooksMetadataSync,
  pauseDownload,
  resumeDownload,
  saveLocalDownloadToDevice,
  subscribeDownloads,
  type ActiveDownloadItem,
  type DownloadableEdition,
  type LocalDownloadMetadata,
} from '../services/downloadService';
import { formatEpubSize } from '../services/epubService';
import {
  syncDownloadCountToDb,
  type UserEntitlements,
} from '../services/userApi';
import { BookCoverArt } from './BookCoverArt';
import {
  isDarkDashboardTheme,
  normalizeDashboardTheme,
  type DashboardTheme,
} from '../constants/themes';
import { useDownloadLimitLift } from '../hooks/useDownloadLimitLift';

interface SelectEditionDownloadModalProps {
  open: boolean;
  details: FullBookDetails;
  entitlements?: UserEntitlements;
  onEntitlementsChange?: (next: UserEntitlements) => void;
  onRequireProUpgrade?: () => void;
  onClose: () => void;
  onOpenDownloads?: () => void;
  onDownloadComplete?: (record: LocalDownloadMetadata) => void;
}

const GPU_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

function detectDashboardTheme(): DashboardTheme {
  if (typeof document === 'undefined') return 'light';
  const attr =
    document.documentElement.dataset.dashTheme ||
    document.querySelector('[data-dash-theme]')?.getAttribute('data-dash-theme');
  if (attr) return normalizeDashboardTheme(attr);
  if (document.querySelector('.dark')) return 'dark';
  try {
    return normalizeDashboardTheme(
      window.localStorage.getItem('openpages_dashboard_theme_v2')
    );
  } catch {
    return 'light';
  }
}

export function SelectEditionDownloadModal({
  open,
  details,
  entitlements,
  onEntitlementsChange,
  onRequireProUpgrade,
  onClose,
  onOpenDownloads,
  onDownloadComplete,
}: SelectEditionDownloadModalProps) {
  const [editions, setEditions] = useState<DownloadableEdition[]>([]);
  const [loadingEditions, setLoadingEditions] = useState(true);
  const [selectedEditionId, setSelectedEditionId] = useState<string | null>(null);
  const [activeJobs, setActiveJobs] = useState<ActiveDownloadItem[]>(() =>
    getActiveDownloads().filter((job) => job.bookId === details.book.id)
  );
  const [completedRecord, setCompletedRecord] = useState<LocalDownloadMetadata | null>(
    null
  );
  const [discoveryError, setDiscoveryError] = useState<string | null>(null);
  const [existingIds, setExistingIds] = useState<Set<string>>(() => new Set());
  const [dashTheme, setDashTheme] = useState<DashboardTheme>(() =>
    detectDashboardTheme()
  );
  const [checkingQuota, setCheckingQuota] = useState(false);
  const hadActiveJobRef = useRef(false);

  const isPro = Boolean(entitlements?.isPro);
  const weeklyLimit = entitlements?.weeklyDownloadLimit ?? 4;
  const weeklyUsed = entitlements?.weeklyDownloadsUsed ?? 0;
  const weeklyRemaining = isPro
    ? null
    : Math.max(0, entitlements?.weeklyDownloadsRemaining ?? weeklyLimit - weeklyUsed);
  const isAtFreeLimit = !isPro && weeklyRemaining !== null && weeklyRemaining <= 0;
  const { liftInfo } = useDownloadLimitLift(entitlements, open && !isPro);

  const targetFileName = buildCorrectEpubFilename(details.book.title);

  // Sync active theme so portaled drawer always matches dashboard light/dark mode
  useEffect(() => {
    if (!open) return;
    setDashTheme(detectDashboardTheme());
  }, [open]);

  // Sync active jobs and locally saved editions in real time
  useEffect(() => {
    if (!open) return;

    const syncState = () => {
      const bookJobs = getActiveDownloads().filter(
        (job) => job.bookId === details.book.id
      );
      setActiveJobs(bookJobs);

      const savedForBook = getDownloadedBooksMetadataSync().filter(
        (item) => item.bookId === details.book.id
      );
      setExistingIds(new Set(savedForBook.map((item) => item.editionId)));

      if (bookJobs.length > 0) {
        hadActiveJobRef.current = true;
      } else if (hadActiveJobRef.current && savedForBook.length > 0) {
        hadActiveJobRef.current = false;
        setCompletedRecord(savedForBook[0]);
      }
    };

    syncState();
    return subscribeDownloads(syncState);
  }, [open, details.book.id]);

  // Load downloadable EPUB editions whenever sidebar opens
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setLoadingEditions(true);
    setDiscoveryError(null);
    setCompletedRecord(null);
    hadActiveJobRef.current = getActiveDownloads().some(
      (job) => job.bookId === details.book.id
    );

    discoverDownloadableEditions(details, controller.signal)
      .then((found) => {
        if (controller.signal.aborted) return;
        setEditions(found);
        const runningJob = getActiveDownloads().find(
          (job) => job.bookId === details.book.id
        );
        setSelectedEditionId(runningJob?.edition.id ?? found[0]?.id ?? null);
        setLoadingEditions(false);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setLoadingEditions(false);
        setDiscoveryError('Could not load available editions right now.');
      });

    return () => controller.abort();
  }, [open, details]);

  // Close cleanly on Escape key (background downloads keep running)
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const selectedEdition =
    editions.find((item) => item.id === selectedEditionId) ?? editions[0] ?? null;

  const selectedJob = selectedEdition
    ? activeJobs.find((job) => job.edition.id === selectedEdition.id) ?? null
    : null;

  const anyActiveJob = selectedJob ?? activeJobs[0] ?? null;
  const isDownloadingSelected = selectedJob?.status === 'downloading';

  const handleStartDownload = async () => {
    if (!selectedEdition || checkingQuota) return;
    if (isAtFreeLimit) {
      onClose();
      onRequireProUpgrade?.();
      return;
    }

    setDiscoveryError(null);
    setCompletedRecord(null);
    setCheckingQuota(true);

    try {
      const quotaRes = await syncDownloadCountToDb({
        increment: true,
        bookId: details.book.id,
      });
      if (quotaRes.entitlements) {
        onEntitlementsChange?.(quotaRes.entitlements);
      }
    } catch (err) {
      const typedErr = err as Error & {
        code?: string;
        status?: number;
        entitlements?: UserEntitlements;
      };
      setCheckingQuota(false);
      if (typedErr.entitlements) {
        onEntitlementsChange?.(typedErr.entitlements);
      }
      if (typedErr.code === 'PRO_REQUIRED' || typedErr.status === 403) {
        onClose();
        onRequireProUpgrade?.();
        return;
      }
      setDiscoveryError(
        typedErr.message || 'Could not verify download quota right now.'
      );
      return;
    }

    setCheckingQuota(false);
    hadActiveJobRef.current = true;

    void downloadBookEditionAsEpub(details, selectedEdition)
      .then((saved) => {
        setCompletedRecord(saved);
        onDownloadComplete?.(saved);
      })
      .catch(() => {
        // Errors and cancellations are surfaced via activeJobs subscription state
      });

    onClose();
    onOpenDownloads?.();
  };

  const getStageLabel = (job: ActiveDownloadItem) => {
    if (job.status === 'paused') {
      return 'Download paused · Resume anytime';
    }
    if (job.status === 'error') {
      return job.errorMessage || 'Download interrupted · Ready to retry';
    }
    if (job.stage === 'renaming') {
      return `Preparing "${targetFileName}"...`;
    }
    if (job.stage === 'saving') {
      return 'Saving locally as EPUB...';
    }
    return `Downloading EPUB · ${job.progress}%`;
  };

  if (typeof document === 'undefined') {
    return null;
  }

  const isDarkTheme = isDarkDashboardTheme(dashTheme);

  return createPortal(
    <div data-dash-theme={dashTheme} className={isDarkTheme ? 'dark' : ''}>
      <AnimatePresence>
        {open && (
          <div
            className="fixed inset-0 z-50 flex justify-end"
            role="dialog"
            aria-modal="true"
            aria-labelledby="select-edition-title"
          >
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, ease: GPU_EASE }}
              onClick={onClose}
              className="fixed inset-0 bg-black/60 backdrop-blur-[3px]"
            />

            {/* Right Slide-Over Drawer */}
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.24, ease: GPU_EASE }}
              className="relative z-10 h-full w-full sm:w-[460px] md:w-[500px] max-w-full flex flex-col border-l border-[#141414]/20 dark:border-white/15 bg-[#F6F3EF] dark:bg-[#11141B] text-[#141414] dark:text-[#F9FAFB] shadow-[-20px_0_48px_rgba(0,0,0,0.3)]"
            >
              {/* Drawer Header */}
              <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-[#141414]/15 dark:border-white/12 flex items-start justify-between gap-3 shrink-0 bg-[#ECE7E2] dark:bg-[#171B24]">
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#141414] dark:bg-[#00A9B5] text-[#F5F2EE] dark:text-[#0B0E14] inline-flex items-center justify-center shrink-0 mt-0.5 shadow-sm">
                    <BookDown className="w-5 h-5" strokeWidth={2.2} />
                  </div>
                  <div className="min-w-0">
                    <h2
                      id="select-edition-title"
                      className="font-display font-extrabold text-[20px] sm:text-[21px] leading-tight tracking-[-0.02em] text-[#141414] dark:text-white"
                    >
                      Select Edition
                    </h2>
                    <p className="text-[13.5px] font-semibold leading-snug text-[#2F2C28] dark:text-[#CBD5E1] mt-1 tabular-nums">
                      {isPro
                        ? 'Unlimited offline EPUB downloads · OpenPages Pro'
                        : isAtFreeLimit
                        ? `Free weekly download limit reached (${weeklyUsed} / ${weeklyLimit})${
                            liftInfo && !liftInfo.isLifted
                              ? ` · Lifts ${liftInfo.dateTimeLabel}`
                              : ''
                          }`
                        : `${weeklyRemaining} of ${weeklyLimit} weekly downloads left on Free Plan`}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close edition sidebar"
                  className="w-9 h-9 rounded-xl border border-[#141414]/20 dark:border-white/15 bg-white dark:bg-white/10 text-[#141414] dark:text-white hover:bg-[#141414] hover:text-white dark:hover:bg-white/20 inline-flex items-center justify-center cursor-pointer transition-colors shrink-0"
                >
                  <X className="w-4 h-4" strokeWidth={2.4} />
                </button>
              </div>

              {/* Book Preview & Output Filename Card */}
              <div className="px-5 sm:px-6 py-4 bg-white/80 dark:bg-[#151922] border-b border-[#141414]/12 dark:border-white/10 flex items-center gap-4 shrink-0">
                <div className="w-[54px] sm:w-[60px] aspect-[0.68] rounded-lg overflow-hidden border border-[#141414]/20 dark:border-white/15 shrink-0 shadow-sm">
                  <BookCoverArt
                    id={details.book.id}
                    coverUrl={details.coverUrls[0] || details.book.coverUrl}
                    title={details.book.title}
                    author={details.authors[0] || details.book.author}
                    accentHex={details.book.accentHex}
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="font-display font-extrabold text-[15.5px] leading-snug text-[#141414] dark:text-white truncate">
                    {details.book.title}
                  </div>
                  <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[#3F3B36] dark:text-[#CBD5E1] truncate">
                    <User className="w-3.5 h-3.5 shrink-0 opacity-75" />
                    <span className="truncate">
                      {details.authors[0] || details.book.author}
                    </span>
                  </div>
                  <div className="pt-1 flex items-center gap-2 min-w-0">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#008C96]/35 dark:border-[#00A9B5]/40 bg-[#00A9B5]/12 dark:bg-[#00A9B5]/15 text-[12px] font-mono font-bold text-[#006D75] dark:text-[#5CE1EB] max-w-full">
                      <FileText className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} />
                      <span className="truncate" title={targetFileName}>
                        {targetFileName}
                      </span>
                    </span>
                  </div>
                </div>
              </div>

              {/* Scrollable Content */}
              <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
                {isAtFreeLimit && (
                  <div className="rounded-xl border border-[#D97706]/35 bg-[#FEF3C7]/75 dark:bg-[#2A2012]/90 px-4 py-3.5 space-y-1.5 text-[13px] text-[#78350F] dark:text-[#FDE68A] tabular-nums">
                    <div className="flex items-center gap-2 font-bold text-[#92400E] dark:text-[#FCD34D]">
                      <Clock className="w-4 h-4 shrink-0" />
                      <span>
                        Weekly Download Limit Reached ({weeklyUsed} / {weeklyLimit})
                      </span>
                    </div>
                    <p className="leading-relaxed">
                      {liftInfo ? (
                        liftInfo.isLifted ? (
                          liftInfo.summaryText
                        ) : (
                          <>
                            Your limit will be lifted off at{' '}
                            <strong className="font-bold text-[#141414] dark:text-white">
                              {liftInfo.dateTimeLabel}
                            </strong>{' '}
                            ({liftInfo.countdownLabel}) — or upgrade to Pro for unlimited
                            downloads.
                          </>
                        )
                      ) : (
                        'You have used all 4 free weekly downloads. Upgrade to Pro for unlimited downloads.'
                      )}
                    </p>
                  </div>
                )}

                {completedRecord && (
                  <div className="rounded-2xl border-2 border-[#00A9B5]/45 bg-[#00A9B5]/10 dark:bg-[#00A9B5]/15 p-4 space-y-3">
                    <div className="flex items-start gap-3">
                      <CheckCircle2
                        className="w-5 h-5 text-[#007B84] dark:text-[#5CE1EB] shrink-0 mt-0.5"
                        strokeWidth={2.4}
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="font-display font-extrabold text-[15.5px] text-[#141414] dark:text-white">
                          Download Complete
                        </div>
                        <p className="text-[13.5px] font-medium text-[#2A2825] dark:text-[#E2E8F0]">
                          Saved locally as{' '}
                          <span className="font-mono font-bold text-[#141414] dark:text-white break-all">
                            {completedRecord.fileName}
                          </span>
                          {completedRecord.fileSize > 0
                            ? ` (${formatEpubSize(completedRecord.fileSize)})`
                            : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => void saveLocalDownloadToDevice(completedRecord.id)}
                        className="h-9 px-3.5 rounded-xl border border-[#141414]/25 dark:border-white/20 bg-white dark:bg-[#1C212C] text-[12.5px] font-bold text-[#141414] dark:text-white hover:border-[#00A9B5] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <FolderDown className="w-4 h-4" />
                        <span>Save Copy Again</span>
                      </button>

                      {onOpenDownloads && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenDownloads();
                          }}
                          className="h-9 px-4 rounded-xl bg-[#141414] dark:bg-[#F9FAFB] text-white dark:text-[#111318] hover:bg-[#00A9B5] dark:hover:bg-[#00A9B5] dark:hover:text-white text-[12.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <Download className="w-4 h-4" />
                          <span>Open Downloads</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Active / Paused / Error Progress Panel */}
                {anyActiveJob && (
                  <div
                    className={`rounded-2xl border-2 p-4 space-y-3 ${
                      anyActiveJob.status === 'error'
                        ? 'border-red-500/50 bg-red-500/10'
                        : anyActiveJob.status === 'paused'
                        ? 'border-amber-600/45 bg-amber-500/10'
                        : 'border-[#00A9B5]/45 bg-white dark:bg-[#191E28]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-[13px] font-bold">
                          {anyActiveJob.status === 'error' ? (
                            <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                          ) : anyActiveJob.status === 'paused' ? (
                            <Pause className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                          ) : (
                            <Loader2 className="w-4 h-4 text-[#007B84] dark:text-[#5CE1EB] animate-spin shrink-0" />
                          )}
                          <span
                            className={
                              anyActiveJob.status === 'error'
                                ? 'text-red-700 dark:text-red-300'
                                : anyActiveJob.status === 'paused'
                                ? 'text-amber-800 dark:text-amber-300'
                                : 'text-[#007B84] dark:text-[#5CE1EB]'
                            }
                          >
                            {anyActiveJob.status === 'error'
                              ? 'Download Error'
                              : anyActiveJob.status === 'paused'
                              ? 'Paused'
                              : 'Downloading'}
                          </span>
                        </div>
                        <div className="text-[13.5px] font-bold text-[#141414] dark:text-white mt-1">
                          {getStageLabel(anyActiveJob)}
                        </div>
                        {anyActiveJob.receivedBytes > 0 && (
                          <div className="text-[12px] font-semibold text-[#474440] dark:text-[#CBD5E1] tabular-nums mt-0.5">
                            {formatEpubSize(anyActiveJob.receivedBytes)}
                            {anyActiveJob.totalBytes > 0
                              ? ` / ${formatEpubSize(anyActiveJob.totalBytes)}`
                              : ' downloaded'}
                          </div>
                        )}
                      </div>

                      <span className="font-display font-extrabold text-[16px] tabular-nums text-[#141414] dark:text-white shrink-0">
                        {anyActiveJob.progress}%
                      </span>
                    </div>

                    <div className="h-2.5 w-full rounded-full bg-[#141414]/15 dark:bg-white/15 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-[width] duration-150 ${
                          anyActiveJob.status === 'error'
                            ? 'bg-red-500'
                            : anyActiveJob.status === 'paused'
                            ? 'bg-amber-500'
                            : 'bg-[#00A9B5]'
                        }`}
                        style={{ width: `${anyActiveJob.progress}%` }}
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {anyActiveJob.status === 'downloading' ? (
                        <button
                          type="button"
                          onClick={() => pauseDownload(anyActiveJob.id)}
                          className="h-8 px-3.5 rounded-lg border border-[#141414]/20 dark:border-white/20 bg-white dark:bg-[#11141B] text-[12.5px] font-bold text-[#141414] dark:text-white hover:border-[#00A9B5] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <Pause className="w-3.5 h-3.5" />
                          <span>Pause</span>
                        </button>
                      ) : anyActiveJob.status === 'paused' ? (
                        <button
                          type="button"
                          onClick={() => resumeDownload(anyActiveJob.id)}
                          className="h-8 px-3.5 rounded-lg bg-[#141414] dark:bg-[#F9FAFB] text-white dark:text-[#111318] hover:bg-[#00A9B5] dark:hover:bg-[#00A9B5] dark:hover:text-white text-[12.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>Resume</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => resumeDownload(anyActiveJob.id)}
                          className="h-8 px-3.5 rounded-lg bg-[#141414] dark:bg-[#F9FAFB] text-white dark:text-[#111318] hover:bg-[#00A9B5] dark:hover:bg-[#00A9B5] dark:hover:text-white text-[12.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Retry</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => cancelActiveDownload(anyActiveJob.id)}
                        className="h-8 px-3 rounded-lg border border-[#141414]/20 dark:border-white/20 text-[12.5px] font-bold text-[#3D3A36] dark:text-[#CBD5E1] hover:text-red-600 dark:hover:text-red-400 inline-flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Cancel</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Editions List */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="inline-flex items-center gap-2">
                      <Layers
                        className="w-4 h-4 text-[#007B84] dark:text-[#5CE1EB]"
                        strokeWidth={2.3}
                      />
                      <span className="font-display font-extrabold text-[14.5px] text-[#141414] dark:text-white">
                        Available Editions
                      </span>
                    </div>
                    {!loadingEditions && (
                      <span className="text-[12.5px] font-bold tabular-nums text-[#3F3B36] dark:text-[#CBD5E1]">
                        {editions.length} {editions.length === 1 ? 'edition' : 'editions'}
                      </span>
                    )}
                  </div>

                  {loadingEditions ? (
                    <div className="space-y-3 py-1">
                      {[0, 1, 2].map((idx) => (
                        <div
                          key={`ed-skel-${idx}`}
                          className="h-[92px] rounded-2xl border border-[#141414]/12 dark:border-white/10 bg-[#E6E0D9] dark:bg-white/[0.06] animate-pulse"
                        />
                      ))}
                      <div className="pt-1 flex items-center justify-center gap-2 text-[13px] font-semibold text-[#3F3B36] dark:text-[#CBD5E1]">
                        <Loader2 className="w-4 h-4 animate-spin text-[#008C96] dark:text-[#00A9B5]" />
                        <span>Finding downloadable EPUB editions...</span>
                      </div>
                    </div>
                  ) : editions.length === 0 ? (
                    <div className="py-10 px-5 text-center space-y-2 rounded-2xl border border-[#141414]/15 dark:border-white/12 bg-white/75 dark:bg-[#171B24]">
                      <AlertCircle className="w-6 h-6 mx-auto text-[#55514C] dark:text-[#9CA3AF]" />
                      <div className="font-display font-bold text-[15px] text-[#141414] dark:text-white">
                        No EPUB Editions Found
                      </div>
                      <p className="text-[13px] font-medium text-[#4A4641] dark:text-[#CBD5E1]">
                        No downloadable EPUB editions were found for this title right now.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {editions.map((edition, idx) => {
                        const isSelected = selectedEdition?.id === edition.id;
                        const isSavedLocally = existingIds.has(edition.id);
                        const jobForEdition = activeJobs.find(
                          (j) => j.edition.id === edition.id
                        );
                        const isRecommended = idx === 0;

                        return (
                          <button
                            key={edition.id}
                            type="button"
                            onClick={() => setSelectedEditionId(edition.id)}
                            className={`group w-full text-left p-4 rounded-2xl border-2 transition-all flex items-start gap-3.5 cursor-pointer ${
                              isSelected
                                ? 'border-[#141414] dark:border-[#00A9B5] bg-white dark:bg-[#1A202C] shadow-[0_10px_28px_-14px_rgba(0,0,0,0.28)]'
                                : 'border-[#141414]/14 dark:border-white/12 bg-white/65 dark:bg-[#161A23] hover:border-[#141414]/45 dark:hover:border-white/30 hover:bg-white dark:hover:bg-[#1B202B]'
                            }`}
                          >
                            {/* Bold Selection Check Indicator */}
                            <span
                              aria-hidden="true"
                              className={`mt-0.5 w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                                isSelected
                                  ? 'border-[#141414] bg-[#141414] text-white dark:border-[#00A9B5] dark:bg-[#00A9B5] dark:text-[#0B0E14]'
                                  : 'border-[#141414]/40 dark:border-white/35 bg-transparent'
                              }`}
                            >
                              {isSelected && <Check className="w-3 h-3" strokeWidth={3.2} />}
                            </span>

                            <div className="min-w-0 flex-1 space-y-2">
                              {/* Top Line: Edition Label + Size */}
                              <div className="flex items-start justify-between gap-2.5">
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                    <span className="text-[11.5px] font-extrabold uppercase tracking-[0.08em] text-[#007B84] dark:text-[#5CE1EB] tabular-nums">
                                      Edition {String(idx + 1).padStart(2, '0')}
                                    </span>
                                    {isRecommended && (
                                      <span className="inline-flex items-center gap-1 text-[11.5px] font-bold text-[#15803D] dark:text-[#4ADE80]">
                                        <ShieldCheck className="w-3.5 h-3.5" strokeWidth={2.4} />
                                        <span>Recommended</span>
                                      </span>
                                    )}
                                  </div>
                                  <div className="font-display font-extrabold text-[15px] leading-snug text-[#141414] dark:text-white line-clamp-2 mt-0.5">
                                    {edition.title}
                                  </div>
                                </div>

                                <div className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#ECE7E2] dark:bg-white/10 text-[12px] font-mono font-bold tabular-nums text-[#141414] dark:text-white shrink-0">
                                  <HardDrive className="w-3.5 h-3.5 opacity-80" />
                                  <span>{edition.sizeLabel}</span>
                                </div>
                              </div>

                              {/* Structured Icon Metadata Row */}
                              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 pt-1 border-t border-[#141414]/10 dark:border-white/10 text-[12.5px] font-semibold text-[#2E2C29] dark:text-[#D1D5DB] tabular-nums">
                                <span className="inline-flex items-center gap-1.5">
                                  <BookOpen className="w-3.5 h-3.5 text-[#007B84] dark:text-[#5CE1EB] shrink-0" />
                                  <span>{edition.formatLabel}</span>
                                </span>

                                <span className="inline-flex items-center gap-1.5 min-w-0 max-w-[190px]">
                                  <User className="w-3.5 h-3.5 opacity-75 shrink-0" />
                                  <span className="truncate">{edition.creator}</span>
                                </span>

                                {edition.year && (
                                  <span className="inline-flex items-center gap-1">
                                    <Calendar className="w-3.5 h-3.5 opacity-75 shrink-0" />
                                    <span>{edition.year}</span>
                                  </span>
                                )}

                                {jobForEdition && (
                                  <span className="inline-flex items-center gap-1 font-bold text-[#007B84] dark:text-[#5CE1EB]">
                                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                                    <span>
                                      {jobForEdition.status === 'paused'
                                        ? `Paused ${jobForEdition.progress}%`
                                        : jobForEdition.status === 'error'
                                        ? 'Interrupted'
                                        : `${jobForEdition.progress}%`}
                                    </span>
                                  </span>
                                )}

                                {!jobForEdition && isSavedLocally && (
                                  <span className="inline-flex items-center gap-1 font-bold text-[#15803D] dark:text-[#4ADE80]">
                                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                    <span>Saved locally</span>
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {discoveryError && (
                  <div className="p-3.5 rounded-xl border border-red-500/40 bg-red-500/12 flex items-center gap-2.5 text-[13px] font-bold text-red-700 dark:text-red-300">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{discoveryError}</span>
                  </div>
                )}
              </div>

              {/* Drawer Footer */}
              <div className="px-5 sm:px-6 py-4 border-t border-[#141414]/15 dark:border-white/12 bg-[#ECE7E2] dark:bg-[#171B24] space-y-3 shrink-0">
                {selectedEdition && !loadingEditions && (
                  <div className="flex items-center justify-between gap-2 text-[12.5px] font-semibold text-[#2E2C29] dark:text-[#CBD5E1] tabular-nums">
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <FolderDown className="w-3.5 h-3.5 text-[#007B84] dark:text-[#5CE1EB] shrink-0" />
                      <span className="truncate">
                        Ready: <strong className="font-bold text-[#141414] dark:text-white">{selectedEdition.formatLabel}</strong>
                      </span>
                    </span>
                    <span className="font-mono font-bold text-[#141414] dark:text-white shrink-0">
                      {selectedEdition.sizeLabel}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={onClose}
                    className="h-11 px-4 rounded-xl border-2 border-[#141414]/20 dark:border-white/20 bg-white dark:bg-white/5 text-[13.5px] font-bold text-[#141414] dark:text-white hover:border-[#141414] dark:hover:border-white/45 cursor-pointer transition-colors"
                  >
                    {completedRecord ? 'Done' : anyActiveJob ? 'Hide' : 'Close'}
                  </button>

                  {selectedJob ? (
                    selectedJob.status === 'downloading' ? (
                      <button
                        type="button"
                        onClick={() => pauseDownload(selectedJob.id)}
                        className="flex-1 h-11 px-5 rounded-xl bg-[#141414] dark:bg-[#F9FAFB] text-white dark:text-[#111318] hover:bg-amber-600 dark:hover:bg-amber-500 dark:hover:text-white text-[14px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
                      >
                        <Pause className="w-4 h-4" />
                        <span>Pause Download</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => resumeDownload(selectedJob.id)}
                        className="flex-1 h-11 px-5 rounded-xl bg-[#00A9B5] text-white hover:bg-[#008C96] text-[14px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
                      >
                        <Play className="w-4 h-4" />
                        <span>
                          {selectedJob.status === 'error' ? 'Retry Download' : 'Resume Download'}
                        </span>
                      </button>
                    )
                  ) : (
                    <button
                      type="button"
                      disabled={loadingEditions || !selectedEdition || isDownloadingSelected}
                      onClick={handleStartDownload}
                      className="flex-1 h-11 px-5 rounded-xl bg-[#141414] dark:bg-[#00A9B5] text-white dark:text-[#0B0E14] hover:bg-[#00A9B5] hover:text-white dark:hover:bg-[#19C4D0] disabled:opacity-45 text-[14px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors whitespace-nowrap shadow-sm"
                    >
                      <Download className="w-4 h-4" strokeWidth={2.4} />
                      <span>
                        {isAtFreeLimit
                          ? 'Limit Reached · Upgrade to Pro'
                          : completedRecord
                          ? 'Download Again'
                          : 'Download Book'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </div>,
    document.body
  );
}
