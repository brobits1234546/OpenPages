import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpRight,
  Heart,
  Lock,
  Search,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import {
  fetchGlobalLeaderboard,
  searchGlobalReaders,
  toggleReaderLike,
  type GlobalReaderRow,
} from '../services/userApi';

interface GlobalViewProps {
  currentUserId?: string;
  onOpenReaderProfile: (username: string) => void;
  onOpenPrivacySettings: () => void;
}

type DirectorySort = 'rank' | 'likes' | 'newest';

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

function ReaderAvatar({
  name,
  avatarUrl,
  size = 'md',
}: {
  name: string;
  avatarUrl: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}) {
  const dims =
    size === 'xs'
      ? 'w-8 h-8 text-[11px]'
      : size === 'sm'
      ? 'w-9 h-9 text-[12px]'
      : size === 'lg'
      ? 'w-12 h-12 text-[15px]'
      : 'w-11 h-11 text-[14px]';

  return (
    <div
      className={`${dims} rounded-full overflow-hidden shrink-0 ring-1 ring-[#141414]/12 dark:ring-white/15 bg-[#141414] dark:bg-[#F2EFE9] flex items-center justify-center`}
    >
      {avatarUrl ? (
        <img
          src={avatarUrl}
          alt={name}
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

export function GlobalView({
  currentUserId,
  onOpenReaderProfile,
  onOpenPrivacySettings,
}: GlobalViewProps) {
  const [query, setQuery] = useState('');
  const [directorySort, setDirectorySort] = useState<DirectorySort>('rank');
  const [searchResults, setSearchResults] = useState<GlobalReaderRow[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [leaderboard, setLeaderboard] = useState<GlobalReaderRow[]>([]);
  const [myRank, setMyRank] = useState<number | null>(null);
  const [myFinishedBooks, setMyFinishedBooks] = useState(0);
  const [myIsPublic, setMyIsPublic] = useState(true);
  const [loadingBoard, setLoadingBoard] = useState(true);
  const [boardError, setBoardError] = useState<string | null>(null);

  // Server Ranking Side Modal state
  const [rankingOpen, setRankingOpen] = useState(false);
  const [rankingFilter, setRankingFilter] = useState('');

  // Pending like toggles by userId
  const [pendingLikes, setPendingLikes] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let active = true;
    setLoadingBoard(true);
    setBoardError(null);
    fetchGlobalLeaderboard()
      .then((res) => {
        if (!active) return;
        setLeaderboard(res.leaderboard || []);
        setMyRank(res.myRank);
        setMyFinishedBooks(res.myFinishedBooks ?? 0);
        setMyIsPublic(res.myIsPublic);
      })
      .catch((err) => {
        if (!active) return;
        setBoardError(
          err instanceof Error ? err.message : 'Could not load Global readers.'
        );
      })
      .finally(() => {
        if (active) setLoadingBoard(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setSearchResults([]);
      setIsSearching(false);
      setSearchError(null);
      return;
    }

    let active = true;
    setIsSearching(true);
    setSearchError(null);
    const timer = window.setTimeout(() => {
      searchGlobalReaders(trimmed)
        .then((rows) => {
          if (!active) return;
          setSearchResults(rows);
        })
        .catch((err) => {
          if (!active) return;
          setSearchError(
            err instanceof Error ? err.message : 'Could not search readers.'
          );
        })
        .finally(() => {
          if (active) setIsSearching(false);
        });
    }, 220);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query]);

  // Close Server Ranking drawer on Escape
  useEffect(() => {
    if (!rankingOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRankingOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [rankingOpen]);

  const applyLikePatch = (
    rows: GlobalReaderRow[],
    userId: string,
    liked: boolean,
    likesCount: number
  ): GlobalReaderRow[] =>
    rows.map((r) => (r.userId === userId ? { ...r, likedByMe: liked, likesCount } : r));

  const handleToggleLike = async (reader: GlobalReaderRow) => {
    if (currentUserId && reader.userId === currentUserId) return;
    if (pendingLikes[reader.userId]) return;

    const prevLiked = reader.likedByMe;
    const prevCount = reader.likesCount;
    const nextLiked = !prevLiked;
    const nextCount = Math.max(0, prevCount + (nextLiked ? 1 : -1));

    setPendingLikes((p) => ({ ...p, [reader.userId]: true }));
    setLeaderboard((rows) => applyLikePatch(rows, reader.userId, nextLiked, nextCount));
    setSearchResults((rows) => applyLikePatch(rows, reader.userId, nextLiked, nextCount));

    try {
      const res = await toggleReaderLike(reader.username);
      setLeaderboard((rows) =>
        applyLikePatch(rows, reader.userId, res.liked, res.likesCount)
      );
      setSearchResults((rows) =>
        applyLikePatch(rows, reader.userId, res.liked, res.likesCount)
      );
    } catch {
      setLeaderboard((rows) =>
        applyLikePatch(rows, reader.userId, prevLiked, prevCount)
      );
      setSearchResults((rows) =>
        applyLikePatch(rows, reader.userId, prevLiked, prevCount)
      );
    } finally {
      setPendingLikes((p) => {
        const copy = { ...p };
        delete copy[reader.userId];
        return copy;
      });
    }
  };

  const displayedDirectory = useMemo(() => {
    const source = query.trim() ? searchResults : leaderboard;
    const list = [...source];
    if (directorySort === 'likes') {
      list.sort(
        (a, b) =>
          b.likesCount - a.likesCount || b.finishedBooks - a.finishedBooks
      );
    } else if (directorySort === 'newest') {
      list.sort((a, b) => b.joinedAt - a.joinedAt);
    }
    return list;
  }, [query, searchResults, leaderboard, directorySort]);

  const filteredLeaderboard = useMemo(() => {
    const q = rankingFilter.trim().toLowerCase().replace(/^@+/, '');
    if (!q) return leaderboard;
    return leaderboard.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.username.toLowerCase().includes(q)
    );
  }, [leaderboard, rankingFilter]);

  const topThree = leaderboard.slice(0, 3);
  const isDark = detectDarkMode();

  return (
    <div className="max-w-[1120px] space-y-8 pb-12">
      {/* Editorial Top Header + Server Ranking Trigger */}
      <header className="pb-6 border-b border-[#141414]/12 dark:border-white/10 flex flex-col sm:flex-row sm:items-end justify-between gap-5">
        <div>
          <h1 className="font-display text-[30px] sm:text-[38px] font-black tracking-[-0.035em] text-[#141414] dark:text-[#F5F3EE] leading-[1.08]">
            Global
          </h1>
          <p className="mt-1.5 text-[14px] text-[#66605A] dark:text-[#9E978D] max-w-xl">
            Search OpenPages readers, explore their reading shelves, or open the Top 100 server ranking.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setRankingOpen(true)}
          className="h-11 px-4.5 rounded-lg bg-[#141414] dark:bg-[#F5F3EE] text-[#F5F2EE] dark:text-[#141414] text-[13px] font-semibold inline-flex items-center gap-2.5 hover:opacity-90 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
        >
          <Trophy className="w-4 h-4 text-[#E6C98F] dark:text-[#9A742B]" />
          <span>Server Ranking</span>
          {!loadingBoard && myIsPublic && myRank !== null && (
            <span className="pl-2.5 border-l border-white/20 dark:border-black/15 font-mono text-[12px] tabular-nums opacity-85">
              #{myRank}
            </span>
          )}
        </button>
      </header>

      {/* Quiet Privacy Notice if user is Private */}
      {!loadingBoard && !myIsPublic && (
        <div className="pb-5 border-b border-[#141414]/10 dark:border-white/8 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-[13px] text-[#5E5952] dark:text-[#A49E94]">
            <Lock className="w-4 h-4 shrink-0 text-[#8A847C]" />
            <span>
              Your profile is currently <strong className="text-[#141414] dark:text-[#F5F3EE]">Private</strong> and hidden from Global discovery and Server Ranking.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenPrivacySettings}
            className="text-[12.5px] font-semibold text-[#141414] dark:text-[#F5F3EE] underline underline-offset-4 hover:text-[#008C96] dark:hover:text-[#29C8D3] whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
          >
            Make Public in Settings
          </button>
        </div>
      )}

      {/* Sleek Search Bar + Directory Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3.5">
        <div className="relative flex-1 max-w-xl">
          <Search className="w-4 h-4 text-[#7D776F] dark:text-[#969086] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search readers by name or @username..."
            aria-label="Search registered OpenPages readers"
            className="w-full h-11 pl-10 pr-10 rounded-lg border border-[#D4CEC4] dark:border-[#2E2A25] bg-white dark:bg-[#161513] text-[14px] text-[#141414] dark:text-[#F5F3EE] placeholder:text-[#8E887E] focus:outline-none focus:border-[#141414] dark:focus:border-[#F5F3EE] transition-colors"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear reader search"
              className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-md flex items-center justify-center text-[#7D776F] hover:text-[#141414] dark:hover:text-[#F5F3EE] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Interactive Sort Segmented Control */}
        <div className="inline-flex items-center p-1 rounded-lg bg-[#EAE5DD] dark:bg-[#1B1917] self-start md:self-auto">
          {(
            [
              { id: 'rank', label: 'Top Readers' },
              { id: 'likes', label: 'Most Liked' },
              { id: 'newest', label: 'Newest' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setDirectorySort(tab.id)}
              className={`px-3 py-1.5 rounded-md text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                directorySort === tab.id
                  ? 'bg-white dark:bg-[#2B2824] text-[#141414] dark:text-[#F5F3EE] shadow-xs'
                  : 'text-[#66605A] dark:text-[#969086] hover:text-[#141414] dark:hover:text-[#F5F3EE]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Directory Status Line */}
      <div className="flex items-center justify-between text-[12.5px] text-[#756F67] dark:text-[#969086]">
        <span>
          {query.trim()
            ? isSearching
              ? `Searching for "${query.trim()}"...`
              : `${displayedDirectory.length} ${
                  displayedDirectory.length === 1 ? 'reader' : 'readers'
                } matching "${query.trim()}"`
            : `${displayedDirectory.length} public ${
                displayedDirectory.length === 1 ? 'reader' : 'readers'
              } in directory`}
        </span>
        <button
          type="button"
          onClick={() => setRankingOpen(true)}
          className="hidden sm:inline-flex items-center gap-1 font-semibold text-[#141414] dark:text-[#F5F3EE] hover:text-[#008C96] dark:hover:text-[#29C8D3] transition-colors cursor-pointer"
        >
          <span>View Full Top 100</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Readers Directory Grid */}
      {loadingBoard || isSearching ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-44 rounded-xl border border-[#E2DDD6] dark:border-[#262320] bg-white dark:bg-[#161513]"
            />
          ))}
        </div>
      ) : boardError || searchError ? (
        <div className="py-12 border-y border-[#141414]/10 dark:border-white/8 text-center text-[13.5px] text-[#B91C1C] dark:text-[#F87171]">
          {searchError || boardError}
        </div>
      ) : displayedDirectory.length === 0 ? (
        <div className="py-14 border-y border-[#141414]/10 dark:border-white/8 text-center">
          <Users className="w-7 h-7 text-[#948E85] mx-auto mb-2.5" />
          <p className="font-display text-[17px] font-bold text-[#141414] dark:text-[#F5F3EE]">
            {query.trim()
              ? `No readers found for "${query.trim()}"`
              : 'No public readers yet'}
          </p>
          <p className="mt-1 text-[13px] text-[#756F67] dark:text-[#969086]">
            {query.trim()
              ? 'Try searching another name or handle. Private accounts do not appear here.'
              : 'Set your profile to Public in Settings to appear in Global.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {displayedDirectory.map((reader) => {
            const isMe = Boolean(currentUserId && reader.userId === currentUserId);
            const isLiking = Boolean(pendingLikes[reader.userId]);
            return (
              <article
                key={reader.userId}
                className="group rounded-xl border border-[#E2DDD6] dark:border-[#282521] bg-white dark:bg-[#161513] hover:border-[#141414]/45 dark:hover:border-white/25 transition-colors flex flex-col justify-between p-5"
              >
                {/* Clickable Profile Region */}
                <button
                  type="button"
                  onClick={() => onOpenReaderProfile(reader.username)}
                  className="text-left block w-full cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <ReaderAvatar
                        name={reader.name}
                        avatarUrl={reader.avatarUrl}
                        size="lg"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h2 className="font-display text-[16px] font-bold text-[#141414] dark:text-[#F5F3EE] truncate group-hover:underline underline-offset-3">
                            {reader.name}
                          </h2>
                          {isMe && (
                            <span className="text-[11px] font-semibold text-[#008C96] dark:text-[#29C8D3] shrink-0">
                              (You)
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-[12px] text-[#756F67] dark:text-[#969086] truncate">
                          @{reader.username}
                        </p>
                      </div>
                    </div>

                    {reader.rank > 0 && (
                      <span
                        className={`font-mono text-[12.5px] font-bold tabular-nums shrink-0 ${
                          reader.rank === 1
                            ? 'text-[#B7791F] dark:text-[#E6C98F]'
                            : reader.rank === 2
                            ? 'text-[#5A626A] dark:text-[#C5CCD4]'
                            : reader.rank === 3
                            ? 'text-[#9C5727] dark:text-[#E09B6B]'
                            : 'text-[#8A847C]'
                        }`}
                      >
                        #{String(reader.rank).padStart(2, '0')}
                      </span>
                    )}
                  </div>

                  <p className="mt-3.5 text-[13px] leading-relaxed text-[#5A554E] dark:text-[#A8A298] line-clamp-2 min-h-[40px]">
                    {reader.bio || 'OpenPages reader exploring the library.'}
                  </p>

                  {/* Quiet unboxed stats row */}
                  <div className="mt-3.5 flex items-center gap-2 text-[12px] text-[#756F67] dark:text-[#969086] tabular-nums">
                    <span>
                      <strong className="text-[#141414] dark:text-[#F5F3EE] font-semibold">
                        {reader.finishedBooks}
                      </strong>{' '}
                      finished
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      <strong className="text-[#141414] dark:text-[#F5F3EE] font-semibold">
                        {reader.totalPagesRead.toLocaleString()}
                      </strong>{' '}
                      pages
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      <strong className="text-[#141414] dark:text-[#F5F3EE] font-semibold">
                        {reader.favoriteBooksCount}
                      </strong>{' '}
                      saved
                    </span>
                  </div>
                </button>

                {/* Bottom Action Strip: Like + View Profile */}
                <div className="mt-4 pt-3.5 border-t border-[#EFEBE4] dark:border-[#24211E] flex items-center justify-between gap-3">
                  {isMe ? (
                    <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#6E6860] dark:text-[#9A948A] tabular-nums">
                      <Heart className="w-3.5 h-3.5 text-[#D93B48] fill-[#D93B48]" />
                      {reader.likesCount} {reader.likesCount === 1 ? 'like' : 'likes'}
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={isLiking}
                      onClick={() => void handleToggleLike(reader)}
                      aria-pressed={reader.likedByMe}
                      className={`h-8 px-2.5 -ml-1 rounded-md inline-flex items-center gap-1.5 text-[12.5px] font-semibold transition-colors cursor-pointer tabular-nums disabled:opacity-60 ${
                        reader.likedByMe
                          ? 'text-[#D93B48] bg-[#D93B48]/10 hover:bg-[#D93B48]/15'
                          : 'text-[#66605A] dark:text-[#9E978D] hover:text-[#D93B48] hover:bg-[#D93B48]/8'
                      }`}
                    >
                      <Heart
                        className={`w-3.5 h-3.5 ${
                          reader.likedByMe ? 'fill-current' : ''
                        }`}
                      />
                      <span>{reader.likesCount}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onOpenReaderProfile(reader.username)}
                    className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#141414] dark:text-[#F5F3EE] hover:text-[#008C96] dark:hover:text-[#29C8D3] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>Open Profile</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Server Ranking Side Modal Drawer (Top 100 Table) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div className={isDark ? 'dark' : ''}>
            <AnimatePresence>
              {rankingOpen && (
                <div className="fixed inset-0 z-[110] flex justify-end">
                  {/* Backdrop */}
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.18 }}
                    onClick={() => setRankingOpen(false)}
                    className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
                  />

                  {/* Slide-over Side Modal Panel */}
                  <motion.aside
                    role="dialog"
                    aria-modal="true"
                    aria-label="Server Ranking Top 100"
                    initial={{ x: '100%' }}
                    animate={{ x: 0 }}
                    exit={{ x: '100%' }}
                    transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                    className="relative z-10 w-full max-w-[560px] h-full bg-[#F9F7F4] dark:bg-[#121110] text-[#141414] dark:text-[#F5F3EE] border-l border-[#D8D3CA] dark:border-[#2A2622] shadow-2xl flex flex-col"
                  >
                    {/* Drawer Header */}
                    <div className="px-5 sm:px-6 py-5 border-b border-[#E5E0D8] dark:border-[#24211E] flex items-start justify-between gap-4 shrink-0">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[#7D776F] dark:text-[#969086]">
                          Top 100 Leaderboard
                        </p>
                        <h2 className="font-display text-[24px] font-black tracking-[-0.03em] text-[#141414] dark:text-[#F5F3EE] leading-tight mt-0.5">
                          Server Ranking
                        </h2>
                        <p className="text-[12.5px] text-[#6E6860] dark:text-[#9A948A] mt-0.5">
                          Ranked by total books finished across OpenPages
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => setRankingOpen(false)}
                        aria-label="Close Server Ranking"
                        className="w-9 h-9 rounded-lg border border-[#DCD6CC] dark:border-[#2E2A25] flex items-center justify-center text-[#5E5952] dark:text-[#A49E94] hover:text-[#141414] dark:hover:text-[#F5F3EE] hover:border-[#141414] dark:hover:border-[#F5F3EE] transition-colors cursor-pointer shrink-0"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Top 3 Spotlight Strip */}
                    {topThree.length > 0 && !rankingFilter.trim() && (
                      <div className="px-5 sm:px-6 py-4 border-b border-[#E5E0D8] dark:border-[#24211E] bg-[#F2EFE9]/70 dark:bg-[#181614] shrink-0">
                        <div className="grid grid-cols-3 gap-2.5">
                          {topThree.map((entry) => {
                            const medalColor =
                              entry.rank === 1
                                ? 'text-[#B7791F] dark:text-[#E6C98F]'
                                : entry.rank === 2
                                ? 'text-[#5A626A] dark:text-[#C5CCD4]'
                                : 'text-[#9C5727] dark:text-[#E09B6B]';
                            return (
                              <button
                                key={`top3-${entry.userId}`}
                                type="button"
                                onClick={() => {
                                  setRankingOpen(false);
                                  onOpenReaderProfile(entry.username);
                                }}
                                className="rounded-lg border border-[#E2DDD6] dark:border-[#2A2622] bg-white dark:bg-[#141311] p-3 text-left hover:border-[#141414] dark:hover:border-[#F5F3EE] transition-colors cursor-pointer"
                              >
                                <div className="flex items-center justify-between gap-1.5">
                                  <span
                                    className={`font-mono text-[12px] font-black tabular-nums ${medalColor}`}
                                  >
                                    #{entry.rank}
                                  </span>
                                  <span className="font-mono text-[11px] font-bold text-[#141414] dark:text-[#F5F3EE] tabular-nums">
                                    {entry.finishedBooks} bk
                                  </span>
                                </div>
                                <div className="mt-2.5 flex items-center gap-2 min-w-0">
                                  <ReaderAvatar
                                    name={entry.name}
                                    avatarUrl={entry.avatarUrl}
                                    size="xs"
                                  />
                                  <div className="min-w-0">
                                    <p className="text-[12.5px] font-bold text-[#141414] dark:text-[#F5F3EE] truncate">
                                      {entry.name}
                                    </p>
                                    <p className="font-mono text-[10.5px] text-[#7D776F] dark:text-[#969086] truncate">
                                      @{entry.username}
                                    </p>
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Quick Filter inside Drawer */}
                    <div className="px-5 sm:px-6 py-3 border-b border-[#E5E0D8] dark:border-[#24211E] shrink-0">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-[#8A847C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={rankingFilter}
                          onChange={(e) => setRankingFilter(e.target.value)}
                          placeholder="Filter Top 100 by name or @username..."
                          aria-label="Filter Top 100 ranking"
                          className="w-full h-9 pl-8.5 pr-8 rounded-lg border border-[#DCD6CC] dark:border-[#2E2A25] bg-white dark:bg-[#171614] text-[13px] text-[#141414] dark:text-[#F5F3EE] placeholder:text-[#8E887E] focus:outline-none focus:border-[#141414] dark:focus:border-[#F5F3EE]"
                        />
                        {rankingFilter && (
                          <button
                            type="button"
                            onClick={() => setRankingFilter('')}
                            aria-label="Clear ranking filter"
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8A847C] hover:text-[#141414] dark:hover:text-[#F5F3EE] cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Scrollable Top 100 Table */}
                    <div className="flex-1 min-h-0 overflow-y-auto">
                      {filteredLeaderboard.length === 0 ? (
                        <div className="py-14 px-6 text-center text-[13px] text-[#756F67] dark:text-[#969086]">
                          No ranked readers match your filter.
                        </div>
                      ) : (
                        <table className="w-full text-left border-collapse">
                          <thead className="sticky top-0 z-10 bg-[#F4F1EC] dark:bg-[#161513] border-b border-[#E5E0D8] dark:border-[#24211E]">
                            <tr className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#7D776F] dark:text-[#969086]">
                              <th className="py-2.5 pl-5 sm:pl-6 pr-2 w-14">Rank</th>
                              <th className="py-2.5 px-2">Reader</th>
                              <th className="py-2.5 px-2 text-right">Finished</th>
                              <th className="py-2.5 pl-2 pr-5 sm:pr-6 text-right w-20">
                                Likes
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#ECE7E0] dark:divide-[#211F1C]">
                            {filteredLeaderboard.map((row) => {
                              const isMe = Boolean(
                                currentUserId && row.userId === currentUserId
                              );
                              const rankTone =
                                row.rank === 1
                                  ? 'text-[#B7791F] dark:text-[#E6C98F] font-black'
                                  : row.rank === 2
                                  ? 'text-[#5A626A] dark:text-[#C5CCD4] font-bold'
                                  : row.rank === 3
                                  ? 'text-[#9C5727] dark:text-[#E09B6B] font-bold'
                                  : 'text-[#756F67] dark:text-[#8E887E] font-medium';

                              return (
                                <tr
                                  key={`rank-${row.userId}`}
                                  onClick={() => {
                                    setRankingOpen(false);
                                    onOpenReaderProfile(row.username);
                                  }}
                                  className={`group cursor-pointer transition-colors ${
                                    isMe
                                      ? 'bg-[#00A9B5]/[0.07] dark:bg-[#00A9B5]/[0.12] hover:bg-[#00A9B5]/[0.12]'
                                      : 'hover:bg-[#EFECE7]/70 dark:hover:bg-[#1B1917]'
                                  }`}
                                >
                                  <td
                                    className={`py-3 pl-5 sm:pl-6 pr-2 font-mono text-[13px] tabular-nums ${rankTone}`}
                                  >
                                    #{row.rank}
                                  </td>
                                  <td className="py-3 px-2">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      <ReaderAvatar
                                        name={row.name}
                                        avatarUrl={row.avatarUrl}
                                        size="xs"
                                      />
                                      <div className="min-w-0">
                                        <p className="text-[13.5px] font-bold text-[#141414] dark:text-[#F5F3EE] truncate group-hover:underline underline-offset-2">
                                          {row.name}
                                          {isMe && (
                                            <span className="ml-1.5 text-[11px] font-semibold text-[#008C96] dark:text-[#29C8D3]">
                                              You
                                            </span>
                                          )}
                                        </p>
                                        <p className="font-mono text-[11.5px] text-[#7D776F] dark:text-[#969086] truncate">
                                          @{row.username}
                                        </p>
                                      </div>
                                    </div>
                                  </td>
                                  <td className="py-3 px-2 text-right font-display text-[15px] font-black text-[#141414] dark:text-[#F5F3EE] tabular-nums">
                                    {row.finishedBooks}
                                  </td>
                                  <td className="py-3 pl-2 pr-5 sm:pr-6 text-right">
                                    <span className="inline-flex items-center justify-end gap-1 text-[12px] font-semibold text-[#6E6860] dark:text-[#9A948A] tabular-nums">
                                      <Heart
                                        className={`w-3 h-3 ${
                                          row.likedByMe
                                            ? 'text-[#D93B48] fill-[#D93B48]'
                                            : 'text-[#9A948A]'
                                        }`}
                                      />
                                      {row.likesCount}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      )}
                    </div>

                    {/* Sticky Footer with Current Reader Standing */}
                    <div className="px-5 sm:px-6 py-3.5 border-t border-[#E5E0D8] dark:border-[#24211E] bg-[#F4F1EC] dark:bg-[#161513] flex items-center justify-between gap-3 shrink-0">
                      {myIsPublic && myRank !== null ? (
                        <div className="text-[12.5px] tabular-nums text-[#5E5952] dark:text-[#A49E94]">
                          Your Standing:{' '}
                          <strong className="font-mono text-[#141414] dark:text-[#F5F3EE]">
                            #{myRank}
                          </strong>{' '}
                          · {myFinishedBooks}{' '}
                          {myFinishedBooks === 1 ? 'book' : 'books'} finished
                        </div>
                      ) : !myIsPublic ? (
                        <div className="flex items-center justify-between w-full gap-3">
                          <span className="text-[12px] text-[#6E6860] dark:text-[#9A948A]">
                            Profile is private
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setRankingOpen(false);
                              onOpenPrivacySettings();
                            }}
                            className="text-[12px] font-semibold text-[#141414] dark:text-[#F5F3EE] underline underline-offset-4 cursor-pointer"
                          >
                            Join Ranking in Settings
                          </button>
                        </div>
                      ) : (
                        <span className="text-[12px] text-[#6E6860] dark:text-[#9A948A]">
                          Finish books to climb the Top 100
                        </span>
                      )}
                      {myIsPublic && myRank !== null && (
                        <span className="text-[11.5px] text-[#8A847C]">
                          Click any row to view profile
                        </span>
                      )}
                    </div>
                  </motion.aside>
                </div>
              )}
            </AnimatePresence>
          </div>,
          document.body
        )}
    </div>
  );
}
