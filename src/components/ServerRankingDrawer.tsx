import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpRight,
  Crown,
  Heart,
  LocateFixed,
  Lock,
  Search,
  Trophy,
  X,
} from 'lucide-react';
import type { GlobalReaderRow } from '../services/userApi';

type RankingMetric = 'books' | 'pages' | 'likes';

interface ServerRankingDrawerProps {
  open: boolean;
  onClose: () => void;
  leaderboard: GlobalReaderRow[];
  loading: boolean;
  currentUserId?: string;
  myRank: number | null;
  myFinishedBooks: number;
  myIsPublic: boolean;
  pendingLikes: Record<string, boolean>;
  onToggleLike: (reader: GlobalReaderRow) => void;
  onOpenReaderProfile: (username: string) => void;
  onOpenPrivacySettings: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'OP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function detectDarkMode(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(document.querySelector('.dark'));
}

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}k`;
  return n.toLocaleString();
}

function DrawerAvatar({
  name,
  avatarUrl,
  size = 'sm',
  ringClass = 'ring-1 ring-[#141414]/12 dark:ring-white/15',
}: {
  name: string;
  avatarUrl: string;
  size?: 'sm' | 'md' | 'lg';
  ringClass?: string;
}) {
  const dims =
    size === 'lg'
      ? 'w-14 h-14 text-[16px]'
      : size === 'md'
      ? 'w-11 h-11 text-[13px]'
      : 'w-9 h-9 text-[11.5px]';

  return (
    <div
      className={`${dims} ${ringClass} rounded-full overflow-hidden shrink-0 bg-[#141414] dark:bg-[#F2EFE9] flex items-center justify-center`}
    >
      {avatarUrl ? (
        <img
          src={avatarUrl}
          alt={name}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
      ) : (
        <span className="font-display font-black tracking-[-0.03em] text-[#F5F2EE] dark:text-[#141414]">
          {getInitials(name)}
        </span>
      )}
    </div>
  );
}

export function ServerRankingDrawer({
  open,
  onClose,
  leaderboard,
  loading,
  currentUserId,
  myRank,
  myFinishedBooks,
  myIsPublic,
  pendingLikes,
  onToggleLike,
  onOpenReaderProfile,
  onOpenPrivacySettings,
}: ServerRankingDrawerProps) {
  const [filter, setFilter] = useState('');
  const [metric, setMetric] = useState<RankingMetric>('books');
  const [highlightedUserId, setHighlightedUserId] = useState<string | null>(null);
  const rowRefs = useRef<Record<string, HTMLTableRowElement | null>>({});
  const highlightTimerRef = useRef<number | null>(null);

  // Close on Escape and lock body scroll while open
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  // Ordered list by selected ranking metric with computed display rank
  const rankedRows = useMemo(() => {
    const list = [...leaderboard];
    if (metric === 'pages') {
      list.sort(
        (a, b) =>
          b.totalPagesRead - a.totalPagesRead ||
          b.finishedBooks - a.finishedBooks ||
          b.likesCount - a.likesCount
      );
    } else if (metric === 'likes') {
      list.sort(
        (a, b) =>
          b.likesCount - a.likesCount ||
          b.finishedBooks - a.finishedBooks ||
          b.totalPagesRead - a.totalPagesRead
      );
    } else {
      list.sort((a, b) => a.rank - b.rank);
    }

    return list.map((row, idx) => ({
      ...row,
      displayRank: metric === 'books' ? row.rank : idx + 1,
    }));
  }, [leaderboard, metric]);

  const filteredRows = useMemo(() => {
    const q = filter.trim().toLowerCase().replace(/^@+/, '');
    if (!q) return rankedRows;
    return rankedRows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.username.toLowerCase().includes(q)
    );
  }, [rankedRows, filter]);

  const maxMetricValue = useMemo(() => {
    if (rankedRows.length === 0) return 1;
    const top = rankedRows[0];
    const val =
      metric === 'pages'
        ? top.totalPagesRead
        : metric === 'likes'
        ? top.likesCount
        : top.finishedBooks;
    return Math.max(1, val);
  }, [rankedRows, metric]);

  const topThree = rankedRows.slice(0, 3);
  const myEntry = useMemo(
    () => (currentUserId ? rankedRows.find((r) => r.userId === currentUserId) ?? null : null),
    [rankedRows, currentUserId]
  );

  const handleJumpToMe = () => {
    if (!currentUserId) return;
    if (filter.trim()) {
      setFilter('');
    }
    window.setTimeout(() => {
      const el = rowRefs.current[currentUserId];
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setHighlightedUserId(currentUserId);
        if (highlightTimerRef.current) {
          window.clearTimeout(highlightTimerRef.current);
        }
        highlightTimerRef.current = window.setTimeout(() => {
          setHighlightedUserId(null);
        }, 1800);
      }
    }, filter.trim() ? 60 : 0);
  };

  const getMetricValue = (row: GlobalReaderRow) =>
    metric === 'pages'
      ? row.totalPagesRead
      : metric === 'likes'
      ? row.likesCount
      : row.finishedBooks;

  const metricMeta =
    metric === 'pages'
      ? { label: 'pages read', col: 'Pages', unit: 'pages' }
      : metric === 'likes'
      ? { label: 'profile likes', col: 'Likes', unit: 'likes' }
      : { label: 'books finished', col: 'Finished', unit: 'books' };

  const isDark = detectDarkMode();

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div className={isDark ? 'dark' : ''}>
      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-[110] flex justify-end">
            {/* Calibrated Scrim Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={onClose}
              className="fixed inset-0 bg-[#0D0C0B]/60 backdrop-blur-[3px]"
            />

            {/* Floating Editorial Side Sheet (Full-bleed mobile, inset rounded sheet desktop) */}
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label="Server Ranking Top 100"
              initial={{ x: '100%', opacity: 0.92 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: '100%', opacity: 0.92 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-full max-w-[640px] h-full sm:my-3 sm:mr-3 sm:h-[calc(100%-24px)] sm:rounded-2xl overflow-hidden bg-[#FAF8F5] dark:bg-[#11100F] text-[#141414] dark:text-[#F5F3EE] sm:border border-[#D8D1C7] dark:border-[#2A2622] shadow-[0_24px_80px_rgba(0,0,0,0.28)] dark:shadow-[0_24px_80px_rgba(0,0,0,0.68)] flex flex-col"
            >
              {/* Header */}
              <header className="px-5 sm:px-7 pt-5 sm:pt-6 pb-4 border-b border-[#E7E1D8] dark:border-[#24211D] flex items-start justify-between gap-4 shrink-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5">
                    <Trophy className="w-5 h-5 text-[#B47B1E] dark:text-[#E5C478] shrink-0" />
                    <h2 className="font-display text-[22px] sm:text-[25px] font-black tracking-[-0.03em] text-[#141414] dark:text-[#F5F3EE] leading-none">
                      Server Ranking
                    </h2>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-[#6E6860] dark:text-[#989288] tabular-nums">
                    <span>Top 100</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {leaderboard.length}{' '}
                      {leaderboard.length === 1 ? 'ranked reader' : 'ranked readers'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Sorted by {metricMeta.label}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close Server Ranking"
                  className="w-9 h-9 rounded-lg border border-[#DED8CE] dark:border-[#2B2723] bg-white/70 dark:bg-[#191715] flex items-center justify-center text-[#5E5952] dark:text-[#A49E94] hover:text-[#141414] dark:hover:text-[#F5F3EE] hover:border-[#141414]/40 dark:hover:border-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00A9B5] transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </header>

              {/* Top 3 Architectural Podium Stage (Hidden while filtering) */}
              {!loading && topThree.length > 0 && !filter.trim() && (
                <section
                  aria-label="Top 3 readers"
                  className="border-b border-[#E7E1D8] dark:border-[#24211D] bg-[#F3EFE8]/85 dark:bg-[#161412] shrink-0"
                >
                  <div
                    className={`grid ${
                      topThree.length === 1
                        ? 'grid-cols-1'
                        : topThree.length === 2
                        ? 'grid-cols-2'
                        : 'grid-cols-1 sm:grid-cols-3'
                    } divide-y sm:divide-y-0 sm:divide-x divide-[#E6E0D6] dark:divide-[#25221E]`}
                  >
                    {topThree.map((entry) => {
                      const rank = entry.displayRank;
                      const isFirst = rank === 1;
                      const isSecond = rank === 2;
                      const isMe = Boolean(currentUserId && entry.userId === currentUserId);
                      const value = getMetricValue(entry);

                      // On desktop 3-up, place #1 in center podium position (#2 | #1 | #3)
                      const orderClass =
                        topThree.length === 3
                          ? isFirst
                            ? 'order-1 sm:order-2'
                            : isSecond
                            ? 'order-2 sm:order-1'
                            : 'order-3 sm:order-3'
                          : '';

                      const accentRing = isFirst
                        ? 'ring-2 ring-[#C59236]/80 dark:ring-[#E5C478]/75'
                        : isSecond
                        ? 'ring-2 ring-[#88929E]/65 dark:ring-[#B6C0CB]/60'
                        : 'ring-2 ring-[#B46E42]/65 dark:ring-[#D99567]/60';

                      const rankColor = isFirst
                        ? 'text-[#A66F17] dark:text-[#E7C67A]'
                        : isSecond
                        ? 'text-[#5A6470] dark:text-[#C5CDD6]'
                        : 'text-[#965326] dark:text-[#DF9A68]';

                      const stageTint = isFirst
                        ? 'bg-gradient-to-b from-[#C89438]/[0.10] via-[#C89438]/[0.03] to-transparent dark:from-[#E5C478]/[0.09] dark:via-[#E5C478]/[0.02] dark:to-transparent'
                        : '';

                      return (
                        <button
                          key={`podium-${entry.userId}`}
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenReaderProfile(entry.username);
                          }}
                          className={`${orderClass} ${stageTint} group relative px-4 ${
                            isFirst ? 'py-4 sm:py-5' : 'py-3.5 sm:py-5 sm:pt-7'
                          } text-left sm:text-center flex sm:flex-col items-center justify-between sm:justify-end gap-3.5 sm:gap-2 hover:bg-white/60 dark:hover:bg-white/[0.03] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#00A9B5]`}
                        >
                          {/* Subtle top metallic hairline for #1 */}
                          {isFirst && (
                            <span
                              aria-hidden="true"
                              className="hidden sm:block absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#C59236] to-transparent dark:via-[#E5C478]"
                            />
                          )}

                          {/* Left/Top Cluster: Rank + Avatar + Identity */}
                          <div className="flex sm:flex-col items-center gap-3 sm:gap-2 min-w-0">
                            <div className="flex items-center justify-center gap-1 sm:mb-0.5 shrink-0">
                              {isFirst && (
                                <Crown className="w-3.5 h-3.5 text-[#B47B1E] dark:text-[#E5C478]" />
                              )}
                              <span
                                className={`font-mono text-[12px] font-black tabular-nums ${rankColor}`}
                              >
                                #{String(rank).padStart(2, '0')}
                              </span>
                            </div>

                            <div className="transition-transform duration-200 group-hover:-translate-y-0.5">
                              <DrawerAvatar
                                name={entry.name}
                                avatarUrl={entry.avatarUrl}
                                size={isFirst ? 'lg' : 'md'}
                                ringClass={accentRing}
                              />
                            </div>

                            <div className="min-w-0 sm:w-full">
                              <p className="font-display text-[13.5px] font-extrabold text-[#141414] dark:text-[#F5F3EE] truncate group-hover:underline underline-offset-2">
                                {entry.name}
                                {entry.isPro && (
                                  <span className="ml-1 text-[10px] font-extrabold uppercase tracking-[0.08em] bg-gradient-to-r from-[#008C96] via-[#0284C7] to-[#D97706] dark:from-[#29C8D3] dark:via-[#38BDF8] dark:to-[#FBBF24] bg-clip-text text-transparent">
                                    PRO
                                  </span>
                                )}
                                {isMe && (
                                  <span className="ml-1 text-[11px] font-semibold text-[#008C96] dark:text-[#29C8D3]">
                                    (You)
                                  </span>
                                )}
                              </p>
                              <p className="font-mono text-[11px] text-[#7A746B] dark:text-[#969086] truncate">
                                @{entry.username}
                              </p>
                            </div>
                          </div>

                          {/* Primary Standing Metric */}
                          <div className="text-right sm:text-center sm:mt-1 shrink-0 tabular-nums">
                            <span className="font-display text-[17px] sm:text-[18px] font-black tracking-[-0.02em] text-[#141414] dark:text-[#F5F3EE]">
                              {formatCompact(value)}
                            </span>
                            <span className="ml-1 text-[11.5px] font-medium text-[#756F67] dark:text-[#969086]">
                              {metric === 'books'
                                ? value === 1
                                  ? 'book'
                                  : 'books'
                                : metric === 'pages'
                                ? 'pages'
                                : value === 1
                                ? 'like'
                                : 'likes'}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Utility Toolbar: Search + Metric Switch */}
              <div className="px-5 sm:px-7 py-3 border-b border-[#E7E1D8] dark:border-[#24211D] bg-[#FAF8F5] dark:bg-[#11100F] flex flex-col sm:flex-row sm:items-center gap-2.5 shrink-0">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-3.5 h-3.5 text-[#8A847C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    placeholder="Find reader in Top 100..."
                    aria-label="Filter Top 100 ranking by name or username"
                    className="w-full h-9 pl-8.5 pr-8 rounded-lg border border-[#DCD5CA] dark:border-[#2C2824] bg-white dark:bg-[#171614] text-[13px] text-[#141414] dark:text-[#F5F3EE] placeholder:text-[#8E887E] focus:outline-none focus:border-[#141414] dark:focus:border-[#F5F3EE] transition-colors"
                  />
                  {filter && (
                    <button
                      type="button"
                      onClick={() => setFilter('')}
                      aria-label="Clear ranking filter"
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded flex items-center justify-center text-[#8A847C] hover:text-[#141414] dark:hover:text-[#F5F3EE] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Metric Segmented Control */}
                <div
                  role="tablist"
                  aria-label="Ranking metric"
                  className="inline-flex items-center p-0.5 rounded-lg bg-[#ECE7DF] dark:bg-[#1C1A17] self-start sm:self-auto shrink-0"
                >
                  {(
                    [
                      { id: 'books', label: 'Books' },
                      { id: 'pages', label: 'Pages' },
                      { id: 'likes', label: 'Likes' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={metric === tab.id}
                      onClick={() => setMetric(tab.id)}
                      className={`px-3 py-1.5 rounded-md text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        metric === tab.id
                          ? 'bg-white dark:bg-[#2B2824] text-[#141414] dark:text-[#F5F3EE] shadow-xs'
                          : 'text-[#6A645C] dark:text-[#969086] hover:text-[#141414] dark:hover:text-[#F5F3EE]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Scrollable Top 100 Ledger */}
              <div className="flex-1 min-h-0 overflow-y-auto">
                {loading ? (
                  <div className="divide-y divide-[#EDE8E0] dark:divide-[#211F1C] animate-pulse">
                    {Array.from({ length: 8 }).map((_, i) => (
                      <div
                        key={i}
                        className="px-5 sm:px-7 py-3.5 flex items-center justify-between gap-4"
                      >
                        <div className="flex items-center gap-3.5">
                          <div className="w-6 h-4 rounded bg-[#E6E0D6] dark:bg-[#22201D]" />
                          <div className="w-9 h-9 rounded-full bg-[#E6E0D6] dark:bg-[#22201D]" />
                          <div className="space-y-1.5">
                            <div className="w-28 h-3.5 rounded bg-[#E6E0D6] dark:bg-[#22201D]" />
                            <div className="w-20 h-2.5 rounded bg-[#EFEAE2] dark:bg-[#1C1A18]" />
                          </div>
                        </div>
                        <div className="w-14 h-4 rounded bg-[#E6E0D6] dark:bg-[#22201D]" />
                      </div>
                    ))}
                  </div>
                ) : filteredRows.length === 0 ? (
                  <div className="py-16 px-6 text-center">
                    <p className="font-display text-[15px] font-bold text-[#141414] dark:text-[#F5F3EE]">
                      {filter.trim()
                        ? `No ranked readers match "${filter.trim()}"`
                        : 'No ranked readers yet'}
                    </p>
                    <p className="mt-1 text-[13px] text-[#756F67] dark:text-[#969086]">
                      {filter.trim()
                        ? 'Try another name or handle.'
                        : 'Finish books with a public profile to appear on the Top 100.'}
                    </p>
                    {filter.trim() && (
                      <button
                        type="button"
                        onClick={() => setFilter('')}
                        className="mt-3 text-[12.5px] font-semibold text-[#141414] dark:text-[#F5F3EE] underline underline-offset-4 cursor-pointer"
                      >
                        Clear filter
                      </button>
                    )}
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse">
                    <thead className="sticky top-0 z-10 bg-[#FAF8F5]/95 dark:bg-[#11100F]/95 backdrop-blur-md border-b border-[#E7E1D8] dark:border-[#24211D]">
                      <tr className="text-[11.5px] font-semibold text-[#7A746B] dark:text-[#928C82]">
                        <th className="py-2.5 pl-5 sm:pl-7 pr-2 w-14">Rank</th>
                        <th className="py-2.5 px-2">Reader</th>
                        <th className="py-2.5 px-2 text-right w-24">
                          {metricMeta.col}
                        </th>
                        <th className="py-2.5 pl-2 pr-5 sm:pr-7 text-right w-24">
                          {metric === 'likes' ? 'Books' : 'Likes'}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFEAE2] dark:divide-[#1F1D1A]">
                      {filteredRows.map((row) => {
                        const isMe = Boolean(currentUserId && row.userId === currentUserId);
                        const isHighlighted = highlightedUserId === row.userId;
                        const isLiking = Boolean(pendingLikes[row.userId]);
                        const primaryVal = getMetricValue(row);
                        const ratio = Math.max(
                          primaryVal > 0 ? 6 : 0,
                          Math.min(100, Math.round((primaryVal / maxMetricValue) * 100))
                        );

                        const rankColor =
                          row.displayRank === 1
                            ? 'text-[#A66F17] dark:text-[#E7C67A] font-black'
                            : row.displayRank === 2
                            ? 'text-[#5A6470] dark:text-[#C5CDD6] font-bold'
                            : row.displayRank === 3
                            ? 'text-[#965326] dark:text-[#DF9A68] font-bold'
                            : 'text-[#7D776F] dark:text-[#8E887E] font-medium';

                        const barColor =
                          row.displayRank === 1
                            ? 'bg-[#C59236] dark:bg-[#E5C478]'
                            : isMe
                            ? 'bg-[#00A9B5]'
                            : 'bg-[#141414]/45 dark:bg-[#F5F3EE]/45';

                        const secondarySubline =
                          metric === 'books'
                            ? `${formatCompact(row.totalPagesRead)} pages`
                            : `${row.finishedBooks} ${
                                row.finishedBooks === 1 ? 'book' : 'books'
                              } finished`;

                        return (
                          <tr
                            key={`rank-row-${row.userId}`}
                            ref={(el) => {
                              rowRefs.current[row.userId] = el;
                            }}
                            onClick={() => {
                              onClose();
                              onOpenReaderProfile(row.username);
                            }}
                            className={`group cursor-pointer transition-colors duration-150 ${
                              isHighlighted
                                ? 'bg-[#00A9B5]/[0.18] dark:bg-[#00A9B5]/[0.24]'
                                : isMe
                                ? 'bg-[#00A9B5]/[0.07] dark:bg-[#00A9B5]/[0.11] hover:bg-[#00A9B5]/[0.12] dark:hover:bg-[#00A9B5]/[0.16]'
                                : 'hover:bg-[#F2EDE5]/80 dark:hover:bg-[#191715]'
                            }`}
                          >
                            {/* Rank Index */}
                            <td
                              className={`py-3 pl-5 sm:pl-7 pr-2 font-mono text-[13px] tabular-nums whitespace-nowrap ${rankColor}`}
                            >
                              {String(row.displayRank).padStart(2, '0')}
                            </td>

                            {/* Reader Identity */}
                            <td className="py-3 px-2 max-w-0">
                              <div className="flex items-center gap-3 min-w-0">
                                <DrawerAvatar
                                  name={row.name}
                                  avatarUrl={row.avatarUrl}
                                  size="sm"
                                  ringClass={
                                    row.displayRank === 1
                                      ? 'ring-1.5 ring-[#C59236]/75 dark:ring-[#E5C478]/70'
                                      : isMe
                                      ? 'ring-1.5 ring-[#00A9B5]/80'
                                      : 'ring-1 ring-[#141414]/12 dark:ring-white/15'
                                  }
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span className="text-[13.5px] font-bold text-[#141414] dark:text-[#F5F3EE] truncate group-hover:underline underline-offset-2">
                                      {row.name}
                                    </span>
                                    {row.isPro && (
                                      <span className="text-[10px] font-extrabold uppercase tracking-[0.08em] bg-gradient-to-r from-[#008C96] via-[#0284C7] to-[#D97706] dark:from-[#29C8D3] dark:via-[#38BDF8] dark:to-[#FBBF24] bg-clip-text text-transparent shrink-0">
                                        PRO
                                      </span>
                                    )}
                                    {isMe && (
                                      <span className="text-[11px] font-semibold text-[#008C96] dark:text-[#29C8D3] shrink-0">
                                        You
                                      </span>
                                    )}
                                    <ArrowUpRight className="w-3.5 h-3.5 text-[#8A847C] opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                                  </div>
                                  <div className="flex items-center gap-1.5 text-[11.5px] text-[#7A746B] dark:text-[#928C82] min-w-0">
                                    <span className="font-mono truncate">
                                      @{row.username}
                                    </span>
                                    <span
                                      aria-hidden="true"
                                      className="hidden sm:inline shrink-0"
                                    >
                                      ·
                                    </span>
                                    <span className="hidden sm:inline whitespace-nowrap tabular-nums shrink-0">
                                      {secondarySubline}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </td>

                            {/* Primary Metric + Proportional Track */}
                            <td className="py-3 px-2 text-right tabular-nums">
                              <div className="inline-flex flex-col items-end">
                                <span className="font-display text-[15px] font-black text-[#141414] dark:text-[#F5F3EE] leading-none">
                                  {formatCompact(primaryVal)}
                                </span>
                                <div
                                  aria-hidden="true"
                                  className="mt-1.5 w-14 h-[2.5px] rounded-full bg-[#E6E0D6] dark:bg-[#26231F] overflow-hidden"
                                >
                                  <div
                                    className={`h-full rounded-full ${barColor}`}
                                    style={{ width: `${ratio}%` }}
                                  />
                                </div>
                              </div>
                            </td>

                            {/* Interactive Like Action (or Finished Books when sorted by Likes) */}
                            <td className="py-3 pl-2 pr-5 sm:pr-7 text-right whitespace-nowrap">
                              {metric === 'likes' ? (
                                <span className="font-mono text-[12.5px] font-semibold text-[#6E6860] dark:text-[#9A948A] tabular-nums">
                                  {row.finishedBooks} bk
                                </span>
                              ) : isMe ? (
                                <span className="inline-flex items-center justify-end gap-1 text-[12.5px] font-semibold text-[#6E6860] dark:text-[#9A948A] tabular-nums px-2 py-1">
                                  <Heart className="w-3.5 h-3.5 text-[#D93B48] fill-[#D93B48]" />
                                  {row.likesCount}
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isLiking}
                                  aria-label={
                                    row.likedByMe
                                      ? `Unlike ${row.name}`
                                      : `Like ${row.name}`
                                  }
                                  aria-pressed={row.likedByMe}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onToggleLike(row);
                                  }}
                                  className={`h-8 px-2.5 rounded-md inline-flex items-center justify-end gap-1.5 text-[12.5px] font-semibold tabular-nums transition-colors cursor-pointer disabled:opacity-60 ${
                                    row.likedByMe
                                      ? 'text-[#D93B48] bg-[#D93B48]/10 hover:bg-[#D93B48]/16'
                                      : 'text-[#756F67] dark:text-[#969086] hover:text-[#D93B48] hover:bg-[#D93B48]/8'
                                  }`}
                                >
                                  <Heart
                                    className={`w-3.5 h-3.5 ${
                                      row.likedByMe ? 'fill-current' : ''
                                    }`}
                                  />
                                  <span>{row.likesCount}</span>
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Sticky Personal Standing Footer */}
              <footer className="px-5 sm:px-7 py-3.5 border-t border-[#E7E1D8] dark:border-[#24211D] bg-[#F3EFE8] dark:bg-[#161412] flex items-center justify-between gap-3 shrink-0">
                {myIsPublic && myRank !== null ? (
                  <>
                    <div className="flex items-center gap-2.5 min-w-0 text-[12.5px] tabular-nums text-[#5E5952] dark:text-[#A49E94]">
                      <span className="font-mono text-[13px] font-black text-[#141414] dark:text-[#F5F3EE]">
                        #{String(myEntry ? myEntry.displayRank : myRank).padStart(2, '0')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">
                        Your standing ({myFinishedBooks}{' '}
                        {myFinishedBooks === 1 ? 'book' : 'books'} finished)
                      </span>
                    </div>

                    {myEntry && (
                      <button
                        type="button"
                        onClick={handleJumpToMe}
                        className="h-8 px-3 rounded-md bg-[#141414] dark:bg-[#F5F3EE] text-[#FAF8F5] dark:text-[#141414] text-[12px] font-semibold inline-flex items-center gap-1.5 hover:opacity-90 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <LocateFixed className="w-3.5 h-3.5" />
                        <span>Find me</span>
                      </button>
                    )}
                  </>
                ) : !myIsPublic ? (
                  <div className="flex items-center justify-between w-full gap-3">
                    <div className="flex items-center gap-2 text-[12.5px] text-[#6E6860] dark:text-[#9A948A] min-w-0">
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Your profile is private</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenPrivacySettings();
                      }}
                      className="text-[12.5px] font-semibold text-[#141414] dark:text-[#F5F3EE] underline underline-offset-4 hover:text-[#008C96] dark:hover:text-[#29C8D3] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Join Ranking in Settings
                    </button>
                  </div>
                ) : (
                  <span className="text-[12.5px] text-[#6E6860] dark:text-[#9A948A]">
                    Finish books to climb the Top 100 leaderboard
                  </span>
                )}
              </footer>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </div>,
    document.body
  );
}
