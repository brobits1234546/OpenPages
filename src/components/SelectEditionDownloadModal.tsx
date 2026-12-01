import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Download,
  FileText,
  FolderDown,
  Loader2,
  Pause,
  Play,
  RotateCcw,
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
import { BookCoverArt } from './BookCoverArt';

interface SelectEditionDownloadModalProps {
  open: boolean;
  details: FullBookDetails;
  onClose: () => void;
  onOpenDownloads?: () => void;
  onDownloadComplete?: (record: LocalDownloadMetadata) => void;
}

const GPU_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export function SelectEditionDownloadModal({
  open,
  details,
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
  const hadActiveJobRef = useRef(false);

  const targetFileName = buildCorrectEpubFilename(details.book.title);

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

  const handleStartDownload = () => {
    if (!selectedEdition) return;
    setDiscoveryError(null);
    setCompletedRecord(null);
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
      return `Renaming to "${targetFileName}"...`;
    }
    if (job.stage === 'saving') {
      return 'Saving locally as EPUB...';
    }
    return `Downloading EPUB · ${job.progress}%`;
  };

  if (typeof document === 'undefined') {
    return null;
  }

  return createPortal(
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
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
          />

          {/* Right Slide-Over Sidebar */}
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.24, ease: GPU_EASE }}
            className="relative z-10 h-full w-full sm:w-[440px] md:w-[480px] max-w-full flex flex-col border-l border-[#141414]/15 dark:border-white/12 bg-[#F4F0EC] dark:bg-[#15171D] text-[#141414] dark:text-[#F3F4F6] shadow-[-16px_0_40px_rgba(0,0,0,0.22)]"
          >
            {/* Sidebar Header */}
            <div className="px-5 py-4 border-b border-[#141414]/10 dark:border-white/10 flex items-center justify-between gap-3 shrink-0 bg-[#ECE7E2]/65 dark:bg-[#191C24]">
              <div>
                <h2
                  id="select-edition-title"
                  className="font-display font-bold text-[19px] leading-tight text-[#141414] dark:text-[#F9FAFB]"
                >
                  Select Edition
                </h2>
                <p className="text-[12.5px] text-[#5A5651] dark:text-[#9CA3AF] mt-0.5">
                  Pick an edition to download, rename, and save locally
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close edition sidebar"
                className="w-9 h-9 rounded-xl border border-[#141414]/12 dark:border-white/12 bg-white/70 dark:bg-white/5 text-[#4E4A45] dark:text-[#9CA3AF] hover:text-[#141414] dark:hover:text-white inline-flex items-center justify-center cursor-pointer transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Book Context & Target Renamed File Strip */}
            <div className="px-5 py-3.5 bg-[#ECE7E2]/80 dark:bg-white/[0.03] border-b border-[#141414]/10 dark:border-white/10 flex items-center gap-3.5 shrink-0">
              <div className="w-12 aspect-[0.68] rounded-md overflow-hidden border border-[#141414]/15 dark:border-white/12 shrink-0">
                <BookCoverArt
                  id={details.book.id}
                  coverUrl={details.coverUrls[0] || details.book.coverUrl}
                  title={details.book.title}
                  author={details.authors[0] || details.book.author}
                  accentHex={details.book.accentHex}
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-display font-bold text-[14.5px] text-[#141414] dark:text-[#F9FAFB] truncate">
                  {details.book.title}
                </div>
                <div className="text-[12.5px] text-[#55514C] dark:text-[#9CA3AF] truncate">
                  {details.authors[0] || details.book.author}
                </div>
                <div className="mt-1.5 px-2.5 py-1 rounded-lg border border-[#00A9B5]/25 bg-[#00A9B5]/10 inline-flex items-center gap-1.5 text-[11.5px] font-mono text-[#008C96] dark:text-[#00A9B5] max-w-full">
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate" title={targetFileName}>
                    {targetFileName}
                  </span>
                </div>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {completedRecord && (
                <div className="rounded-xl border border-[#00A9B5]/35 bg-[#00A9B5]/10 p-4 space-y-3">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-[#008C96] dark:text-[#00A9B5] shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="font-display font-bold text-[15px] text-[#141414] dark:text-[#F9FAFB]">
                        Download Complete
                      </div>
                      <p className="text-[13px] text-[#3D3A36] dark:text-[#D1D5DB]">
                        Renamed and saved locally as{' '}
                        <span className="font-mono font-semibold text-[#141414] dark:text-white break-all">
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
                      className="h-9 px-3.5 rounded-xl border border-[#141414]/20 dark:border-white/15 bg-white dark:bg-[#1E2129] text-[12.5px] font-semibold text-[#141414] dark:text-[#F3F4F6] hover:border-[#00A9B5] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <FolderDown className="w-3.5 h-3.5" />
                      <span>Save Copy Again</span>
                    </button>

                    {onOpenDownloads && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenDownloads();
                        }}
                        className="h-9 px-4 rounded-xl bg-[#141414] dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] hover:bg-[#00A9B5] dark:hover:bg-[#00A9B5] dark:hover:text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Open Downloads</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Active / Paused / Error Progress Panel */}
              {anyActiveJob && (
                <div
                  className={`rounded-xl border p-4 space-y-3 ${
                    anyActiveJob.status === 'error'
                      ? 'border-red-500/35 bg-red-500/10'
                      : anyActiveJob.status === 'paused'
                      ? 'border-amber-600/35 bg-amber-500/10'
                      : 'border-[#00A9B5]/35 bg-[#ECE7E2]/90 dark:bg-[#1B1F28]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-[12.5px] font-semibold">
                        {anyActiveJob.status === 'error' ? (
                          <AlertCircle className="w-3.5 h-3.5 text-red-600 dark:text-red-400 shrink-0" />
                        ) : anyActiveJob.status === 'paused' ? (
                          <Pause className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                        ) : (
                          <Loader2 className="w-3.5 h-3.5 text-[#008C96] dark:text-[#00A9B5] animate-spin shrink-0" />
                        )}
                        <span
                          className={
                            anyActiveJob.status === 'error'
                              ? 'text-red-700 dark:text-red-300'
                              : anyActiveJob.status === 'paused'
                              ? 'text-amber-800 dark:text-amber-300'
                              : 'text-[#008C96] dark:text-[#00A9B5]'
                          }
                        >
                          {anyActiveJob.status === 'error'
                            ? 'Download Error'
                            : anyActiveJob.status === 'paused'
                            ? 'Paused'
                            : 'Downloading'}
                        </span>
                      </div>
                      <div className="text-[13px] font-medium text-[#141414] dark:text-[#F3F4F6] mt-1">
                        {getStageLabel(anyActiveJob)}
                      </div>
                      {anyActiveJob.receivedBytes > 0 && (
                        <div className="text-[11.5px] text-[#5A5651] dark:text-[#9CA3AF] tabular-nums mt-0.5">
                          {formatEpubSize(anyActiveJob.receivedBytes)}
                          {anyActiveJob.totalBytes > 0
                            ? ` / ${formatEpubSize(anyActiveJob.totalBytes)}`
                            : ' downloaded'}
                        </div>
                      )}
                    </div>

                    <span className="text-[13.5px] font-bold tabular-nums text-[#141414] dark:text-[#F9FAFB] shrink-0">
                      {anyActiveJob.progress}%
                    </span>
                  </div>

                  <div className="h-2 w-full rounded-full bg-[#141414]/12 dark:bg-white/12 overflow-hidden">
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
                        className="h-8 px-3 rounded-lg border border-[#141414]/18 dark:border-white/15 bg-white dark:bg-[#15171D] text-[12px] font-semibold text-[#141414] dark:text-[#F3F4F6] hover:border-[#00A9B5] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Pause className="w-3.5 h-3.5" />
                        <span>Pause</span>
                      </button>
                    ) : anyActiveJob.status === 'paused' ? (
                      <button
                        type="button"
                        onClick={() => resumeDownload(anyActiveJob.id)}
                        className="h-8 px-3 rounded-lg bg-[#141414] dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] hover:bg-[#00A9B5] dark:hover:bg-[#00A9B5] dark:hover:text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Resume</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => resumeDownload(anyActiveJob.id)}
                        className="h-8 px-3 rounded-lg bg-[#141414] dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] hover:bg-[#00A9B5] dark:hover:bg-[#00A9B5] dark:hover:text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Retry</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => cancelActiveDownload(anyActiveJob.id)}
                      className="h-8 px-3 rounded-lg border border-[#141414]/15 dark:border-white/15 text-[12px] font-semibold text-[#5A5651] dark:text-[#9CA3AF] hover:text-red-600 dark:hover:text-red-400 inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Cancel</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Editions List */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-semibold text-[#141414] dark:text-[#F3F4F6]">
                    Available Editions
                  </span>
                  {!loadingEditions && (
                    <span className="text-[12px] font-medium tabular-nums text-[#6B6660] dark:text-[#9CA3AF]">
                      {editions.length} {editions.length === 1 ? 'edition' : 'editions'}
                    </span>
                  )}
                </div>

                {loadingEditions ? (
                  <div className="space-y-2.5 py-1">
                    {[0, 1, 2].map((idx) => (
                      <div
                        key={`ed-skel-${idx}`}
                        className="h-[78px] rounded-xl border border-[#141414]/10 dark:border-white/10 bg-[#ECE7E2]/70 dark:bg-white/[0.04] animate-pulse"
                      />
                    ))}
                    <div className="pt-1 text-center text-[12.5px] text-[#5A5651] dark:text-[#9CA3AF]">
                      Finding downloadable EPUB editions...
                    </div>
                  </div>
                ) : editions.length === 0 ? (
                  <div className="py-8 text-center text-[13.5px] text-[#5A5651] dark:text-[#9CA3AF] rounded-xl border border-[#141414]/10 dark:border-white/10 bg-[#ECE7E2]/50 dark:bg-white/[0.02]">
                    No downloadable EPUB editions were found for this title.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {editions.map((edition, idx) => {
                      const isSelected = selectedEdition?.id === edition.id;
                      const isSavedLocally = existingIds.has(edition.id);
                      const jobForEdition = activeJobs.find(
                        (j) => j.edition.id === edition.id
                      );
                      return (
                        <button
                          key={edition.id}
                          type="button"
                          onClick={() => setSelectedEditionId(edition.id)}
                          className={`w-full text-left p-3.5 rounded-xl border transition-all flex items-start gap-3 cursor-pointer ${
                            isSelected
                              ? 'border-[#141414] dark:border-[#00A9B5] bg-white dark:bg-[#1C2029]'
                              : 'border-[#141414]/12 dark:border-white/10 bg-[#ECE7E2]/65 dark:bg-white/[0.03] hover:border-[#141414]/35 dark:hover:border-white/25'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                              isSelected
                                ? 'border-[#141414] bg-[#141414] text-white dark:border-[#00A9B5] dark:bg-[#00A9B5]'
                                : 'border-[#141414]/35 dark:border-white/30'
                            }`}
                          >
                            {isSelected && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
                          </span>

                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="font-display font-bold text-[14px] text-[#141414] dark:text-[#F9FAFB] truncate">
                                Edition {idx + 1}: {edition.title}
                              </span>
                              <span className="text-[12px] font-semibold tabular-nums text-[#5A5651] dark:text-[#9CA3AF] shrink-0">
                                {edition.sizeLabel}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[#55514C] dark:text-[#9CA3AF] tabular-nums">
                              <span>{edition.formatLabel}</span>
                              <span aria-hidden="true">·</span>
                              <span className="truncate max-w-[180px]">{edition.creator}</span>
                              {edition.year && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{edition.year}</span>
                                </>
                              )}
                              {jobForEdition && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-semibold text-[#008C96] dark:text-[#00A9B5]">
                                    {jobForEdition.status === 'paused'
                                      ? `Paused ${jobForEdition.progress}%`
                                      : jobForEdition.status === 'error'
                                      ? 'Interrupted'
                                      : `${jobForEdition.progress}%`}
                                  </span>
                                </>
                              )}
                              {!jobForEdition && isSavedLocally && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-semibold text-[#008C96] dark:text-[#00A9B5]">
                                    Saved locally
                                  </span>
                                </>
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
                <div className="p-3 rounded-xl border border-red-500/30 bg-red-500/10 text-[12.5px] font-medium text-red-700 dark:text-red-300">
                  {discoveryError}
                </div>
              )}
            </div>

            {/* Sidebar Footer */}
            <div className="px-5 py-4 border-t border-[#141414]/10 dark:border-white/10 bg-[#ECE7E2]/75 dark:bg-[#191C24] flex items-center justify-between gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="h-10 px-4 rounded-xl border border-[#141414]/15 dark:border-white/15 bg-white/85 dark:bg-white/5 text-[13px] font-semibold text-[#141414] dark:text-[#F3F4F6] hover:border-[#141414] dark:hover:border-white/35 cursor-pointer transition-colors"
              >
                {completedRecord ? 'Done' : anyActiveJob ? 'Hide' : 'Close'}
              </button>

              {selectedJob ? (
                selectedJob.status === 'downloading' ? (
                  <button
                    type="button"
                    onClick={() => pauseDownload(selectedJob.id)}
                    className="h-10 px-5 rounded-xl bg-[#141414] dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] hover:bg-amber-600 dark:hover:bg-amber-500 dark:hover:text-white text-[13px] font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
                  >
                    <Pause className="w-4 h-4" />
                    <span>Pause Download</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => resumeDownload(selectedJob.id)}
                    className="h-10 px-5 rounded-xl bg-[#00A9B5] text-white hover:bg-[#008C96] text-[13px] font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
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
                  className="h-10 px-5 rounded-xl bg-[#141414] dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] hover:bg-[#00A9B5] dark:hover:bg-[#00A9B5] dark:hover:text-white disabled:opacity-45 text-[13px] font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
                >
                  <Download className="w-4 h-4" />
                  <span>{completedRecord ? 'Download Again' : 'Download Book'}</span>
                </button>
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
