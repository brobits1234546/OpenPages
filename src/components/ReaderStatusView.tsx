import { useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Clock,
  Search,
  Sparkles,
} from 'lucide-react';
import type { CatalogBook } from '../data/books';
import type { SavedReadingState } from '../services/archiveReaderApi';

export interface ReaderStatusEntry {
  bookId: string;
  book: CatalogBook;
  state: SavedReadingState;
  progressPct: number;
}

interface ReaderStatusViewProps {
  entries: ReaderStatusEntry[];
  savedCount: number;
  dailyPageGoal: number;
  onOpenBook: (book: CatalogBook) => void;
  onReadBook: (bookId: string) => void;
  onBrowseBooks: () => void;
}

type StatusFilter = 'all' | 'reading' | 'completed';

function formatTimestamp(ms: number): string {
  const diffMs = Date.now() - ms;
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 2) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days}d ago`;
  return new Date(ms).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

export function ReaderStatusView({
  entries,
  savedCount,
  dailyPageGoal,
  onOpenBook,
  onReadBook,
  onBrowseBooks,
}: ReaderStatusViewProps) {
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const metrics = useMemo(() => {
    let activeCount = 0;
    let completedCount = 0;
    let totalPagesReached = 0;
    let totalTrackedPages = 0;
    const categoryCounts = new Map<string, number>();

    for (const item of entries) {
      const reached = item.state.pageIndex + 1;
      const total = Math.max(1, item.state.totalPages);
      totalPagesReached += reached;
      totalTrackedPages += total;

      const isCompleted = item.progressPct >= 98 || reached >= total;
      if (isCompleted) {
        completedCount += 1;
      } else {
        activeCount += 1;
      }

      const cat = item.book.category || 'Classics';
      categoryCounts.set(cat, (categoryCounts.get(cat) ?? 0) + 1);
    }

    const overallPct =
      totalTrackedPages > 0
        ? Math.min(100, Math.round((totalPagesReached / totalTrackedPages) * 100))
        : 0;

    const categories = Array.from(categoryCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    const lastUpdatedAt = entries.length > 0 ? entries[0].state.updatedAt : null;

    return {
      activeCount,
      completedCount,
      totalPagesReached,
      totalTrackedPages,
      overallPct,
      categories,
      lastUpdatedAt,
    };
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((item) => {
      const isCompleted =
        item.progressPct >= 98 || item.state.pageIndex + 1 >= item.state.totalPages;
      if (filter === 'completed' && !isCompleted) return false;
      if (filter === 'reading' && isCompleted) return false;
      if (!q) return true;
      return (
        item.book.title.toLowerCase().includes(q) ||
        item.book.author.toLowerCase().includes(q) ||
        (item.state.chapterTitle ?? '').toLowerCase().includes(q)
      );
    });
  }, [entries, filter, searchQuery]);

  return (
    <div className="space-y-7">
      {/* Header & Status Filter Controls */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#141414]/10 dark:border-white/8">
        <div>
          <h1 className="font-display font-bold text-[25px] sm:text-[32px] tracking-[-0.02em] text-[#141414] dark:text-[#F9FAFB]">
            Reader Status
          </h1>
          <p className="text-[14px] text-[#55514C] dark:text-[#9CA3AF] mt-1 tabular-nums">
            {entries.length}{' '}
            {entries.length === 1 ? 'book tracked' : 'books tracked'} · Daily target{' '}
            {dailyPageGoal} pages
            {metrics.lastUpdatedAt
              ? ` · Updated ${formatTimestamp(metrics.lastUpdatedAt)}`
              : ''}
          </p>
        </div>

        {/* Segmented Filter Tabs */}
        <div className="inline-flex items-center gap-1 p-1 rounded-xl border border-[#141414]/12 dark:border-white/10 bg-[#ECE7E2]/70 dark:bg-[#15171D] self-start sm:self-auto">
          {(
            [
              { id: 'all', label: `All (${entries.length})` },
              { id: 'reading', label: `In Progress (${metrics.activeCount})` },
              { id: 'completed', label: `Completed (${metrics.completedCount})` },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`h-8 px-3 rounded-lg text-[12.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                  active
                    ? 'bg-[#141414] text-[#F5F2EE] dark:bg-[#F3F4F6] dark:text-[#111318]'
                    : 'text-[#4E4A45] dark:text-[#9CA3AF] hover:text-[#141414] dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 4-Column Single-Elevation KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <div className="rounded-xl border border-[#141414]/12 dark:border-white/10 bg-[#ECE7E2]/75 dark:bg-[#15171D] p-4 sm:p-5">
          <div className="text-[12px] font-medium text-[#5A5651] dark:text-[#9CA3AF]">
            Currently Reading
          </div>
          <div className="mt-1.5 font-display font-bold text-[26px] sm:text-[30px] leading-none text-[#141414] dark:text-[#F9FAFB] tabular-nums">
            {metrics.activeCount}
          </div>
          <div className="mt-2 text-[12px] text-[#5E5A54] dark:text-[#9CA3AF]">
            Active titles in progress
          </div>
        </div>

        <div className="rounded-xl border border-[#141414]/12 dark:border-white/10 bg-[#ECE7E2]/75 dark:bg-[#15171D] p-4 sm:p-5">
          <div className="text-[12px] font-medium text-[#5A5651] dark:text-[#9CA3AF]">
            Completed Books
          </div>
          <div className="mt-1.5 font-display font-bold text-[26px] sm:text-[30px] leading-none text-[#16A34A] dark:text-[#22C55E] tabular-nums">
            {metrics.completedCount}
          </div>
          <div className="mt-2 text-[12px] text-[#5E5A54] dark:text-[#9CA3AF]">
            Finished cover to cover
          </div>
        </div>

        <div className="rounded-xl border border-[#141414]/12 dark:border-white/10 bg-[#ECE7E2]/75 dark:bg-[#15171D] p-4 sm:p-5">
          <div className="text-[12px] font-medium text-[#5A5651] dark:text-[#9CA3AF]">
            Pages Reached
          </div>
          <div className="mt-1.5 font-display font-bold text-[26px] sm:text-[30px] leading-none text-[#141414] dark:text-[#F9FAFB] tabular-nums">
            {metrics.totalPagesReached.toLocaleString()}
          </div>
          <div className="mt-2 text-[12px] text-[#5E5A54] dark:text-[#9CA3AF] tabular-nums">
            Across {metrics.totalTrackedPages.toLocaleString()} indexed pages
          </div>
        </div>

        <div className="rounded-xl border border-[#141414]/12 dark:border-white/10 bg-[#ECE7E2]/75 dark:bg-[#15171D] p-4 sm:p-5">
          <div className="text-[12px] font-medium text-[#5A5651] dark:text-[#9CA3AF]">
            Saved Shelf &amp; Goal
          </div>
          <div className="mt-1.5 font-display font-bold text-[26px] sm:text-[30px] leading-none text-[#00A9B5] tabular-nums">
            {savedCount}
          </div>
          <div className="mt-2 text-[12px] text-[#5E5A54] dark:text-[#9CA3AF] tabular-nums">
            Goal: {dailyPageGoal} pages / day
          </div>
        </div>
      </div>

      {/* Aggregate Reading Completion & Subject Focus */}
      {entries.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 rounded-xl border border-[#141414]/12 dark:border-white/10 bg-[#ECE7E2]/75 dark:bg-[#15171D] p-5 flex flex-col justify-between gap-4">
            <div className="flex items-baseline justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-[15.5px] text-[#141414] dark:text-[#F9FAFB]">
                  Overall Reading Completion
                </h2>
                <p className="text-[12.5px] text-[#5A5651] dark:text-[#9CA3AF] mt-0.5">
                  Combined page progress across every book you have opened
                </p>
              </div>
              <span className="font-display font-bold text-[22px] text-[#141414] dark:text-[#F9FAFB] tabular-nums">
                {metrics.overallPct}%
              </span>
            </div>

            <div className="space-y-2">
              <div className="h-2.5 w-full rounded-full bg-[#141414]/10 dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#00A9B5] transition-[width] duration-300"
                  style={{ width: `${metrics.overallPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[12px] text-[#5A5651] dark:text-[#9CA3AF] tabular-nums">
                <span>{metrics.totalPagesReached} pages read</span>
                <span>
                  {Math.max(0, metrics.totalTrackedPages - metrics.totalPagesReached)}{' '}
                  pages remaining
                </span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-xl border border-[#141414]/12 dark:border-white/10 bg-[#ECE7E2]/75 dark:bg-[#15171D] p-5 space-y-3">
            <h2 className="font-display font-bold text-[15.5px] text-[#141414] dark:text-[#F9FAFB]">
              Subjects Tracked
            </h2>
            <div className="space-y-2.5">
              {metrics.categories.map(([cat, count]) => {
                const share = Math.round((count / Math.max(1, entries.length)) * 100);
                return (
                  <div key={cat} className="space-y-1">
                    <div className="flex items-center justify-between text-[12.5px]">
                      <span className="font-medium text-[#141414] dark:text-[#E5E7EB]">
                        {cat}
                      </span>
                      <span className="text-[#5A5651] dark:text-[#9CA3AF] tabular-nums">
                        {count} {count === 1 ? 'book' : 'books'} · {share}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#141414]/10 dark:bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#141414] dark:bg-[#F3F4F6]"
                        style={{ width: `${share}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Book-by-Book Progress Ledger */}
      {entries.length === 0 ? (
        <div className="py-16 text-center space-y-4 rounded-xl bg-[#ECE7E2]/65 dark:bg-[#15171D] border border-[#141414]/10 dark:border-white/10 px-6">
          <div className="w-11 h-11 rounded-full border border-[#141414]/15 dark:border-white/15 inline-flex items-center justify-center text-[#00A9B5]">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display font-bold text-[19px] text-[#141414] dark:text-[#F9FAFB]">
              No reader progress recorded yet
            </h2>
            <p className="text-[14.5px] text-[#55514C] dark:text-[#9CA3AF] max-w-[420px] mx-auto">
              Open any book in the reader and turn a few pages to track your reading status, completion rate, and current chapter here.
            </p>
          </div>
          <button
            type="button"
            onClick={onBrowseBooks}
            className="h-10 px-6 rounded-xl bg-[#141414] dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] text-[13.5px] font-semibold cursor-pointer hover:opacity-90 transition-opacity"
          >
            Browse Books
          </button>
        </div>
      ) : (
        <div className="rounded-xl border border-[#141414]/12 dark:border-white/10 bg-[#ECE7E2]/75 dark:bg-[#15171D] overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-[#141414]/10 dark:border-white/8 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-display font-bold text-[15.5px] text-[#141414] dark:text-[#F9FAFB]">
              Reading Progress Breakdown
            </h2>

            {entries.length > 2 && (
              <div className="flex items-center h-9 px-3 rounded-lg border border-[#141414]/15 dark:border-white/12 bg-white/80 dark:bg-[#0F1116] w-full sm:w-[250px]">
                <Search className="w-3.5 h-3.5 text-[#6A655F] dark:text-[#9CA3AF] mr-2 shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter by title or chapter..."
                  className="w-full min-w-0 bg-transparent text-[13px] text-[#141414] dark:text-[#F3F4F6] placeholder:text-[#8E8983] dark:placeholder:text-[#6B7280] focus:outline-none"
                />
              </div>
            )}
          </div>

          {filteredEntries.length === 0 ? (
            <div className="py-12 text-center text-[14px] text-[#55514C] dark:text-[#9CA3AF]">
              No matching books in this status view.
            </div>
          ) : (
            <div className="divide-y divide-[#141414]/10 dark:divide-white/8">
              {filteredEntries.map(({ bookId, book, state, progressPct }) => {
                const isCompleted =
                  progressPct >= 98 || state.pageIndex + 1 >= state.totalPages;
                return (
                  <div
                    key={`status-row-${bookId}`}
                    className="px-4 sm:px-5 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition-colors"
                  >
                    {/* Book Identity */}
                    <div className="flex items-center gap-3.5 min-w-0 md:w-[34%]">
                      <button
                        type="button"
                        onClick={() => onOpenBook(book)}
                        className="w-10 h-14 rounded-[5px] overflow-hidden shrink-0 border border-black/15 cursor-pointer"
                        style={{ backgroundColor: book.accentHex || '#141414' }}
                      >
                        {book.coverUrl ? (
                          <img
                            src={book.coverUrl}
                            alt={book.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="text-[10px] font-bold text-white flex items-center justify-center w-full h-full">
                            {book.title.slice(0, 2).toUpperCase()}
                          </span>
                        )}
                      </button>

                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onOpenBook(book)}
                          className="text-left font-display font-bold text-[14.5px] leading-snug text-[#141414] dark:text-[#F9FAFB] hover:text-[#00A9B5] truncate block max-w-full cursor-pointer"
                          title={book.title}
                        >
                          {book.title}
                        </button>
                        <div className="text-[12.5px] text-[#55514C] dark:text-[#9CA3AF] truncate">
                          {book.author}
                        </div>
                        {state.chapterTitle && (
                          <div className="text-[11.5px] text-[#6A655F] dark:text-[#6B7280] truncate mt-0.5">
                            {state.chapterTitle}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Progress Meter & Page Ratio */}
                    <div className="md:w-[28%] space-y-1.5">
                      <div className="flex items-center justify-between text-[12px] tabular-nums">
                        <span className="text-[#5A5651] dark:text-[#9CA3AF]">
                          Page {state.pageIndex + 1} of {state.totalPages}
                        </span>
                        <span className="font-semibold text-[#141414] dark:text-[#F3F4F6]">
                          {progressPct}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#141414]/10 dark:bg-white/10 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-[width] duration-300 ${
                            isCompleted ? 'bg-[#16A34A]' : 'bg-[#00A9B5]'
                          }`}
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    </div>

                    {/* Explicit Status & Timestamp */}
                    <div className="flex items-center justify-between md:justify-end gap-4 md:w-[38%]">
                      <div className="flex flex-col md:items-end gap-0.5">
                        <span
                          className={`inline-flex items-center gap-1.5 text-[12.5px] font-semibold ${
                            isCompleted
                              ? 'text-[#16A34A] dark:text-[#22C55E]'
                              : 'text-[#008C96] dark:text-[#00A9B5]'
                          }`}
                        >
                          {isCompleted ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <BookOpen className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>{isCompleted ? 'Completed' : 'In Progress'}</span>
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11.5px] text-[#6A655F] dark:text-[#9CA3AF] tabular-nums">
                          <Clock className="w-3 h-3 shrink-0" />
                          <span>{formatTimestamp(state.updatedAt)}</span>
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => onReadBook(bookId)}
                        className="h-9 px-3.5 rounded-lg bg-[#141414] dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] hover:bg-[#00A9B5] dark:hover:bg-[#00A9B5] dark:hover:text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <BookOpen className="w-3.5 h-3.5 shrink-0" />
                        <span>{isCompleted ? 'Read Again' : 'Resume'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
