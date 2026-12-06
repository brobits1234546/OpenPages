import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Clock,
  Download,
  FileCheck2,
  FolderDown,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { BookCoverId, CatalogBook } from '../data/books';
import {
  cancelActiveDownload,
  clearAllLocalDownloads,
  getActiveDownloads,
  getDownloadedBooksMetadataSync,
  listLocalDownloads,
  pauseAllDownloads,
  pauseDownload,
  removeLocalDownload,
  resumeAllDownloads,
  resumeDownload,
  saveLocalDownloadToDevice,
  subscribeDownloads,
  type ActiveDownloadItem,
  type DownloadSourceKind,
  type LocalDownloadMetadata,
} from '../services/downloadService';
import { formatEpubSize } from '../services/epubService';
import type { UserEntitlements } from '../services/userApi';
import { BookCoverArt } from './BookCoverArt';
import { TiltBookCard } from './TiltBookCard';
import { useDownloadLimitLift } from '../hooks/useDownloadLimitLift';

interface DownloadsViewProps {
  entitlements?: UserEntitlements;
  onUpgradePro?: () => void;
  onOpenBook: (book: CatalogBook) => void;
  onReadBook: (bookId: BookCoverId) => void;
  onBrowseBooks: () => void;
}

type DownloadFilterTab = 'all' | 'full-epub' | 'converted';
type DownloadSortOrder = 'newest' | 'title' | 'size';

function formatDownloadTimestamp(ts: number): string {
  const diffMs = Date.now() - ts;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 2) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(ts).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function getSourceKindLabel(kind: DownloadSourceKind): string {
  if (kind === 'archive-epub') return 'Full EPUB';
  if (kind === 'archive-text') return 'Archive → EPUB';
  return 'Excerpts EPUB';
}

export function DownloadsView({
  entitlements,
  onUpgradePro,
  onOpenBook,
  onReadBook,
  onBrowseBooks,
}: DownloadsViewProps) {
  const [downloads, setDownloads] = useState<LocalDownloadMetadata[]>(() =>
    getDownloadedBooksMetadataSync()
  );
  const [activeDownloads, setActiveDownloads] = useState<ActiveDownloadItem[]>(() =>
    getActiveDownloads()
  );
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState<DownloadFilterTab>('all');
  const [sortOrder, setSortOrder] = useState<DownloadSortOrder>('newest');
  const { isAtFreeLimit, liftInfo } = useDownloadLimitLift(
    entitlements,
    !entitlements?.isPro
  );

  useEffect(() => {
    let mounted = true;
    const refresh = () => {
      setActiveDownloads(getActiveDownloads());
      void listLocalDownloads().then((rows) => {
        if (mounted) {
          setDownloads(rows);
          setLoading(false);
        }
      });
    };

    refresh();
    const unsubscribe = subscribeDownloads(refresh);
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const totalBytes = useMemo(
    () => downloads.reduce((sum, item) => sum + (item.fileSize || 0), 0),
    [downloads]
  );

  const downloadingCount = useMemo(
    () => activeDownloads.filter((d) => d.status === 'downloading').length,
    [activeDownloads]
  );

  const pausedCount = useMemo(
    () => activeDownloads.filter((d) => d.status === 'paused').length,
    [activeDownloads]
  );

  const fullEpubCount = useMemo(
    () => downloads.filter((d) => d.sourceKind === 'archive-epub').length,
    [downloads]
  );

  const convertedCount = useMemo(
    () => downloads.filter((d) => d.sourceKind !== 'archive-epub').length,
    [downloads]
  );

  const filteredDownloads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const byTab = downloads.filter((item) => {
      if (filterTab === 'full-epub') return item.sourceKind === 'archive-epub';
      if (filterTab === 'converted') return item.sourceKind !== 'archive-epub';
      return true;
    });

    const bySearch = q
      ? byTab.filter(
          (item) =>
            item.book.title.toLowerCase().includes(q) ||
            item.book.author.toLowerCase().includes(q) ||
            item.fileName.toLowerCase().includes(q) ||
            item.editionTitle.toLowerCase().includes(q)
        )
      : byTab;

    const sorted = [...bySearch];
    if (sortOrder === 'title') {
      sorted.sort((a, b) => a.book.title.localeCompare(b.book.title));
    } else if (sortOrder === 'size') {
      sorted.sort((a, b) => (b.fileSize || 0) - (a.fileSize || 0));
    } else {
      sorted.sort((a, b) => b.downloadedAt - a.downloadedAt);
    }
    return sorted;
  }, [downloads, filterTab, searchQuery, sortOrder]);

  return (
    <div className="space-y-7">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-[26px] sm:text-[32px] tracking-[-0.02em] text-[#141414] dark:text-[#F9FAFB]">
            Downloads
          </h1>
          <p className="text-[14px] text-[#55514C] dark:text-[#9CA3AF] mt-1 tabular-nums">
            Manage EPUB transfers, pause or resume anytime, and read saved editions offline.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {downloads.length > 0 && (
            <>
              <div className="flex items-center rounded-xl bg-[#ECE7E2]/95 dark:bg-[#15171D] border border-[#141414]/15 dark:border-white/12 focus-within:border-[#141414]/45 dark:focus-within:border-[#00A9B5] h-10 px-3 w-full sm:w-[235px]">
                <Search className="w-3.5 h-3.5 text-[#5A5651] dark:text-[#9CA3AF] mr-2 shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search saved EPUBs..."
                  aria-label="Filter downloaded EPUBs"
                  className="w-full min-w-0 bg-transparent text-[13px] text-[#141414] dark:text-[#F3F4F6] placeholder:text-[#76716B] dark:placeholder:text-[#6B7280] focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear filter"
                    className="text-[#5A5651] dark:text-[#9CA3AF] hover:text-[#141414] dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <select
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value as DownloadSortOrder)}
                aria-label="Sort downloaded EPUBs"
                className="h-10 px-3 rounded-xl border border-[#141414]/15 dark:border-white/12 bg-[#ECE7E2]/95 dark:bg-[#15171D] text-[13px] font-medium text-[#141414] dark:text-[#F3F4F6] focus:outline-none focus:border-[#00A9B5] cursor-pointer"
              >
                <option value="newest">Newest First</option>
                <option value="title">Title A–Z</option>
                <option value="size">Largest File</option>
              </select>

              <button
                type="button"
                onClick={() => void clearAllLocalDownloads()}
                className="h-10 px-3.5 rounded-xl border border-[#141414]/15 dark:border-white/15 bg-[#ECE7E2] dark:bg-[#15171D] text-[12.5px] font-semibold text-[#4E4A45] dark:text-[#D1D5DB] hover:text-red-600 dark:hover:text-red-400 hover:border-red-500/35 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear All</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Unified Summary Band */}
      <div className="border-y border-[#141414]/12 dark:border-white/10 py-4 grid grid-cols-3 gap-4 sm:divide-x divide-[#141414]/10 dark:divide-white/10">
        <div className="sm:pr-6">
          <div className="text-[12px] font-medium text-[#5A5651] dark:text-[#9CA3AF]">
            Saved EPUBs
          </div>
          <div className="font-display font-bold text-[24px] sm:text-[28px] leading-none text-[#141414] dark:text-[#F9FAFB] tabular-nums mt-1.5">
            {downloads.length}
          </div>
          <div className="text-[12px] text-[#6A655F] dark:text-[#9CA3AF] mt-1 tabular-nums">
            {fullEpubCount} full · {convertedCount} converted
          </div>
        </div>

        <div className="sm:px-6">
          <div className="text-[12px] font-medium text-[#5A5651] dark:text-[#9CA3AF]">
            Active Queue
          </div>
          <div className="font-display font-bold text-[24px] sm:text-[28px] leading-none text-[#008C96] dark:text-[#00A9B5] tabular-nums mt-1.5">
            {activeDownloads.length}
          </div>
          <div className="text-[12px] text-[#6A655F] dark:text-[#9CA3AF] mt-1 tabular-nums">
            {downloadingCount} active · {pausedCount} paused
          </div>
        </div>

        <div className="sm:pl-6">
          <div className="text-[12px] font-medium text-[#5A5651] dark:text-[#9CA3AF]">
            {entitlements?.isPro ? 'Download Plan' : 'Weekly Quota'}
          </div>
          {entitlements?.isPro ? (
            <>
              <div className="font-display font-bold text-[24px] sm:text-[28px] leading-none text-[#008C96] dark:text-[#29C8D3] mt-1.5">
                Unlimited
              </div>
              <div className="text-[12px] text-[#6A655F] dark:text-[#9CA3AF] mt-1 tabular-nums">
                OpenPages Pro · {totalBytes > 0 ? formatEpubSize(totalBytes) : '0 B'} saved
              </div>
            </>
          ) : (
            <>
              <div className="font-display font-bold text-[24px] sm:text-[28px] leading-none text-[#141414] dark:text-[#F9FAFB] tabular-nums mt-1.5">
                {entitlements?.weeklyDownloadsUsed ?? 0} / {entitlements?.weeklyDownloadLimit ?? 4}
              </div>
              {isAtFreeLimit && liftInfo ? (
                <div className="text-[12px] text-[#55514C] dark:text-[#A1A1AA] mt-1.5 space-y-1 tabular-nums">
                  <div className="inline-flex items-center gap-1.5 font-medium text-[#141414] dark:text-[#F3F4F6]">
                    <Clock className="w-3 h-3 text-[#008C96] dark:text-[#29C8D3] shrink-0" />
                    <span>
                      {liftInfo.isLifted
                        ? 'Ready again · Refresh'
                        : `Lifts ${liftInfo.dateTimeLabel} · ${liftInfo.countdownLabel}`}
                    </span>
                  </div>
                  {onUpgradePro && (
                    <div>
                      <button
                        type="button"
                        onClick={onUpgradePro}
                        className="font-semibold text-[#008C96] dark:text-[#29C8D3] hover:underline cursor-pointer"
                      >
                        Unlock Unlimited
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-[12px] text-[#6A655F] dark:text-[#9CA3AF] mt-1 flex flex-wrap items-center gap-x-2 tabular-nums">
                  <span>Free Plan</span>
                  {onUpgradePro && (
                    <button
                      type="button"
                      onClick={onUpgradePro}
                      className="font-semibold text-[#008C96] dark:text-[#29C8D3] hover:underline cursor-pointer"
                    >
                      Unlock Unlimited
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Active / Paused / Interrupted Transfer Queue */}
      {activeDownloads.length > 0 && (
        <section
          aria-label="Download Queue"
          className="rounded-2xl border border-[#141414]/12 dark:border-white/10 bg-[#ECE7E2]/80 dark:bg-[#15171D] p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#141414]/10 dark:border-white/10">
            <div className="flex items-center gap-2.5">
              <h2 className="font-display font-bold text-[16px] text-[#141414] dark:text-[#F9FAFB]">
                Transfer Queue
              </h2>
              <span className="text-[12px] font-semibold tabular-nums text-[#008C96] dark:text-[#00A9B5]">
                {activeDownloads.length} {activeDownloads.length === 1 ? 'item' : 'items'}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {downloadingCount > 0 && (
                <button
                  type="button"
                  onClick={() => pauseAllDownloads()}
                  className="h-8 px-3 rounded-lg border border-[#141414]/18 dark:border-white/15 bg-white/80 dark:bg-white/5 text-[12px] font-semibold text-[#141414] dark:text-[#F3F4F6] hover:border-amber-600/50 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Pause className="w-3.5 h-3.5" />
                  <span>Pause All</span>
                </button>
              )}

              {pausedCount > 0 && (
                <button
                  type="button"
                  onClick={() => resumeAllDownloads()}
                  className="h-8 px-3 rounded-lg bg-[#00A9B5] text-white hover:bg-[#008C96] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Resume All</span>
                </button>
              )}
            </div>
          </div>

          <div className="space-y-3">
            {activeDownloads.map((item) => {
              const isPaused = item.status === 'paused';
              const isError = item.status === 'error';
              const statusText = isPaused
                ? 'Paused'
                : isError
                ? item.errorMessage || 'Transfer interrupted'
                : item.stage === 'renaming'
                ? `Renaming to "${item.targetFileName}"...`
                : item.stage === 'saving'
                ? 'Saving locally to device...'
                : `Downloading ${item.edition.title}...`;

              return (
                <div
                  key={item.id}
                  className={`rounded-xl border p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-3.5 sm:gap-4 transition-colors ${
                    isError
                      ? 'border-red-500/35 bg-red-500/[0.06]'
                      : isPaused
                      ? 'border-amber-600/35 bg-amber-500/[0.06]'
                      : 'border-[#00A9B5]/35 bg-[#F4F0EC] dark:bg-[#1B1E26]'
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    <div className="w-11 aspect-[0.68] rounded-md overflow-hidden border border-[#141414]/12 dark:border-white/10 shrink-0">
                      <BookCoverArt
                        id={item.book.id}
                        coverUrl={item.book.coverUrl}
                        title={item.book.title}
                        author={item.book.author}
                        accentHex={item.book.accentHex}
                      />
                    </div>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-display font-bold text-[14.5px] text-[#141414] dark:text-[#F9FAFB] truncate">
                          {item.targetFileName}
                        </span>
                        <span
                          className={`text-[12.5px] font-bold tabular-nums shrink-0 ${
                            isError
                              ? 'text-red-600 dark:text-red-400'
                              : isPaused
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-[#008C96] dark:text-[#00A9B5]'
                          }`}
                        >
                          {item.progress}%
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[12px] text-[#55514C] dark:text-[#9CA3AF]">
                        <span className="inline-flex items-center gap-1.5 truncate">
                          {isError ? (
                            <AlertCircle className="w-3.5 h-3.5 text-red-600 dark:text-red-400 shrink-0" />
                          ) : isPaused ? (
                            <Pause className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                          ) : (
                            <Loader2 className="w-3.5 h-3.5 text-[#008C96] dark:text-[#00A9B5] animate-spin shrink-0" />
                          )}
                          <span className="truncate">{statusText}</span>
                        </span>

                        {item.receivedBytes > 0 && (
                          <span className="tabular-nums shrink-0 font-medium">
                            {formatEpubSize(item.receivedBytes)}
                            {item.totalBytes > 0 ? ` / ${formatEpubSize(item.totalBytes)}` : ''}
                          </span>
                        )}
                      </div>

                      <div className="h-2 w-full rounded-full bg-[#141414]/12 dark:bg-white/10 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-[width] duration-150 ${
                            isError
                              ? 'bg-red-500'
                              : isPaused
                              ? 'bg-amber-500'
                              : 'bg-[#00A9B5]'
                          }`}
                          style={{ width: `${item.progress}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Per-Item Pause / Resume / Cancel Buttons */}
                  <div className="flex items-center gap-2 sm:shrink-0 justify-end">
                    {item.status === 'downloading' ? (
                      <button
                        type="button"
                        onClick={() => pauseDownload(item.id)}
                        aria-label={`Pause download of ${item.book.title}`}
                        className="h-9 px-3.5 rounded-xl border border-[#141414]/18 dark:border-white/15 bg-white dark:bg-[#15171D] text-[12.5px] font-semibold text-[#141414] dark:text-[#F3F4F6] hover:border-amber-600/50 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Pause className="w-3.5 h-3.5" />
                        <span>Pause</span>
                      </button>
                    ) : item.status === 'paused' ? (
                      <button
                        type="button"
                        onClick={() => resumeDownload(item.id)}
                        aria-label={`Resume download of ${item.book.title}`}
                        className="h-9 px-3.5 rounded-xl bg-[#00A9B5] text-white hover:bg-[#008C96] text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Resume</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => resumeDownload(item.id)}
                        aria-label={`Retry download of ${item.book.title}`}
                        className="h-9 px-3.5 rounded-xl bg-[#141414] dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] hover:bg-[#00A9B5] dark:hover:bg-[#00A9B5] dark:hover:text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Retry</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => cancelActiveDownload(item.id)}
                      aria-label={`Cancel download of ${item.book.title}`}
                      className="h-9 px-3 rounded-xl border border-[#141414]/15 dark:border-white/15 text-[12.5px] font-semibold text-[#5A5651] dark:text-[#9CA3AF] hover:text-red-600 dark:hover:text-red-400 hover:border-red-500/35 inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Cancel</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Filter Tabs for Saved Library */}
      {downloads.length > 0 && (
        <div className="flex items-center gap-6 border-b border-[#141414]/10 dark:border-white/10 overflow-x-auto">
          {[
            { id: 'all' as const, label: 'All Saved', count: downloads.length },
            { id: 'full-epub' as const, label: 'Full EPUB', count: fullEpubCount },
            {
              id: 'converted' as const,
              label: 'Converted & Excerpts',
              count: convertedCount,
            },
          ].map((tab) => {
            const active = filterTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterTab(tab.id)}
                className={`pb-3 text-[13.5px] font-semibold whitespace-nowrap border-b-2 transition-colors cursor-pointer inline-flex items-center gap-2 ${
                  active
                    ? 'border-[#141414] dark:border-[#00A9B5] text-[#141414] dark:text-[#F9FAFB]'
                    : 'border-transparent text-[#6A655F] dark:text-[#9CA3AF] hover:text-[#141414] dark:hover:text-white'
                }`}
              >
                <span>{tab.label}</span>
                <span className="text-[12px] tabular-nums opacity-75">{tab.count}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Downloaded Books List */}
      {loading && downloads.length === 0 ? (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {[0, 1].map((idx) => (
            <div
              key={`dl-skel-${idx}`}
              className="h-[168px] rounded-2xl border border-[#141414]/10 dark:border-white/10 bg-[#ECE7E2]/65 dark:bg-[#15171D] animate-pulse"
            />
          ))}
        </div>
      ) : downloads.length === 0 && activeDownloads.length === 0 ? (
        <div className="py-16 text-center space-y-4 rounded-2xl bg-[#ECE7E2]/70 dark:bg-[#15171D] border border-[#141414]/10 dark:border-white/10 px-6">
          <div className="w-12 h-12 rounded-2xl bg-[#141414]/8 dark:bg-white/8 mx-auto flex items-center justify-center text-[#141414] dark:text-[#F3F4F6]">
            <Download className="w-5 h-5" />
          </div>
          <h2 className="font-display font-bold text-[19px] text-[#141414] dark:text-[#F9FAFB]">
            No downloaded EPUBs yet
          </h2>
          <p className="text-[14.5px] text-[#55514C] dark:text-[#9CA3AF] max-w-[430px] mx-auto">
            Open any book detail page and click Download EPUB to pick an edition from the side
            panel, pause or resume anytime, and save it locally with the exact book title.
          </p>
          <button
            type="button"
            onClick={onBrowseBooks}
            className="h-10 px-6 rounded-xl bg-[#141414] dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] text-[13.5px] font-semibold cursor-pointer hover:bg-[#00A9B5] dark:hover:bg-[#00A9B5] dark:hover:text-white transition-colors"
          >
            Browse Books
          </button>
        </div>
      ) : filteredDownloads.length === 0 ? (
        <div className="py-12 text-center space-y-2 rounded-2xl bg-[#ECE7E2]/65 dark:bg-[#15171D] border border-[#141414]/10 dark:border-white/10 px-6">
          <p className="font-display font-bold text-[16px] text-[#141414] dark:text-[#F9FAFB]">
            {searchQuery
              ? `No downloads match "${searchQuery}"`
              : 'No downloads in this category'}
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setFilterTab('all');
            }}
            className="text-[13px] font-semibold text-[#008C96] dark:text-[#00A9B5] hover:underline cursor-pointer"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {filteredDownloads.map((item) => (
            <article
              key={item.id}
              className="rounded-2xl border border-[#141414]/12 dark:border-white/10 bg-[#ECE7E2]/80 dark:bg-[#15171D] hover:border-[#141414]/35 dark:hover:border-white/25 transition-colors p-4 sm:p-5 flex items-start gap-4 sm:gap-5"
            >
              <TiltBookCard
                ariaLabel={`Inspect ${item.book.title}`}
                onClick={() => onOpenBook(item.book)}
                tiltIntensity={5}
                className="w-[82px] sm:w-[106px] aspect-[0.68] shrink-0"
              >
                <BookCoverArt
                  id={item.book.id}
                  coverUrl={item.book.coverUrl}
                  title={item.book.title}
                  author={item.book.author}
                  accentHex={item.book.accentHex}
                />
              </TiltBookCard>

              <div className="min-w-0 flex-1 space-y-2.5">
                <div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] font-medium text-[#5E5A54] dark:text-[#9CA3AF] tabular-nums">
                    <span className="text-[#008C96] dark:text-[#00A9B5] font-semibold">
                      {getSourceKindLabel(item.sourceKind)}
                    </span>
                    {item.fileSize > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{formatEpubSize(item.fileSize)}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{formatDownloadTimestamp(item.downloadedAt)}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenBook(item.book)}
                    className="block text-left font-display font-bold text-[16px] leading-snug text-[#141414] dark:text-[#F3F4F6] hover:underline line-clamp-2 cursor-pointer mt-1"
                  >
                    {item.book.title}
                  </button>

                  <div className="text-[12.5px] text-[#55514C] dark:text-[#9CA3AF] truncate mt-0.5">
                    {item.book.author} · {item.editionTitle}
                  </div>
                </div>

                {/* Renamed File Readout */}
                <div className="px-2.5 py-1.5 rounded-lg border border-[#141414]/10 dark:border-white/10 bg-[#F4F0EC] dark:bg-white/[0.04] flex items-center gap-2 text-[11.5px] font-mono text-[#008C96] dark:text-[#00A9B5]">
                  <FileCheck2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate" title={item.fileName}>
                    {item.fileName}
                  </span>
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => onReadBook(item.bookId)}
                    className="h-9 px-3.5 rounded-xl bg-[#141414] dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] text-[12.5px] font-semibold inline-flex items-center gap-1.5 hover:bg-[#00A9B5] dark:hover:bg-[#00A9B5] dark:hover:text-white transition-colors cursor-pointer"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Read EPUB</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void saveLocalDownloadToDevice(item.id)}
                    className="h-9 px-3.5 rounded-xl border border-[#141414]/18 dark:border-white/15 bg-white/85 dark:bg-white/5 text-[#141414] dark:text-[#F3F4F6] hover:border-[#00A9B5] text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <FolderDown className="w-3.5 h-3.5" />
                    <span>Save File</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void removeLocalDownload(item.id)}
                    aria-label={`Remove ${item.fileName} from local downloads`}
                    className="ml-auto h-9 px-2.5 rounded-xl text-[12px] font-medium text-[#6A655F] dark:text-[#9CA3AF] hover:text-red-600 dark:hover:text-red-400 inline-flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Remove</span>
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
