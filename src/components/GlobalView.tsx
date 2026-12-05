import { useEffect, useMemo, useState } from 'react';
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
import { ServerRankingDrawer } from './ServerRankingDrawer';
import { SearchingDots } from './SearchingDots';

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

function ReaderAvatar({
  name,
  avatarUrl,
  size = 'md',
  isPro = false,
}: {
  name: string;
  avatarUrl: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  isPro?: boolean;
}) {
  const dims =
    size === 'xs'
      ? 'w-8 h-8 text-[11px]'
      : size === 'sm'
      ? 'w-9 h-9 text-[12px]'
      : size === 'lg'
      ? 'w-12 h-12 text-[15px]'
      : 'w-11 h-11 text-[14px]';

  const avatar = (
    <div
      className={`${dims} rounded-full overflow-hidden shrink-0 ${
        isPro
          ? 'ring-2 ring-white dark:ring-[#161513]'
          : 'ring-1 ring-[#141414]/12 dark:ring-white/15'
      } bg-[#141414] dark:bg-[#F2EFE9] flex items-center justify-center`}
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

  if (!isPro) return avatar;
  return (
    <div className="p-[2px] rounded-full bg-gradient-to-tr from-[#00A9B5] via-[#38BDF8] to-[#F59E0B] shrink-0">
      {avatar}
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
          <Search
            className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors ${
              query.trim()
                ? 'text-[#008C96] dark:text-[#29C8D3]'
                : 'text-[#7D776F] dark:text-[#969086]'
            }`}
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search readers by name or @username..."
            aria-label="Search registered OpenPages readers"
            className="w-full h-11 pl-10 pr-20 rounded-xl border border-[#141414]/14 dark:border-white/12 bg-white/95 dark:bg-[#161513] text-[14px] text-[#141414] dark:text-[#F5F3EE] placeholder:text-[#8E887E] shadow-[0_2px_10px_-6px_rgba(20,18,16,0.12)] dark:shadow-none focus:outline-none focus:bg-white dark:focus:bg-[#1A1816] focus:border-[#008C96] dark:focus:border-[#00A9B5] focus:ring-2 focus:ring-[#00A9B5]/15 transition-all"
          />
          {isSearching && (
            <SearchingDots
              size="sm"
              className={`absolute top-1/2 -translate-y-1/2 pointer-events-none ${
                query ? 'right-10' : 'right-3.5'
              }`}
            />
          )}
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear reader search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6.5 h-6.5 rounded-full flex items-center justify-center text-[#7D776F] hover:bg-[#141414]/8 dark:hover:bg-white/10 hover:text-[#141414] dark:hover:text-[#F5F3EE] transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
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
          {query.trim() ? (
            isSearching ? (
              <SearchingDots
                label={`Searching for "${query.trim()}"`}
                size="sm"
              />
            ) : (
              `${displayedDirectory.length} ${
                displayedDirectory.length === 1 ? 'reader' : 'readers'
              } matching "${query.trim()}"`
            )
          ) : (
            `${displayedDirectory.length} public ${
              displayedDirectory.length === 1 ? 'reader' : 'readers'
            } in directory`
          )}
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
                className={`group relative overflow-hidden rounded-xl border transition-colors flex flex-col justify-between p-5 ${
                  reader.isPro
                    ? 'border-[#00A9B5]/35 dark:border-[#38BDF8]/30 bg-gradient-to-br from-white via-[#F3FAFB] to-[#FEF8EE] dark:from-[#161513] dark:via-[#121A1E] dark:to-[#1D1811] hover:border-[#00A9B5]/70'
                    : 'border-[#E2DDD6] dark:border-[#282521] bg-white dark:bg-[#161513] hover:border-[#141414]/45 dark:hover:border-white/25'
                }`}
              >
                {reader.isPro && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 top-0 h-[2.5px] bg-gradient-to-r from-[#00A9B5] via-[#38BDF8] to-[#F59E0B]"
                  />
                )}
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
                        isPro={Boolean(reader.isPro)}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h2 className="font-display text-[16px] font-bold text-[#141414] dark:text-[#F5F3EE] truncate group-hover:underline underline-offset-3">
                            {reader.name}
                          </h2>
                          {reader.isPro && (
                            <span className="text-[10.5px] font-extrabold uppercase tracking-[0.1em] bg-gradient-to-r from-[#008C96] via-[#0284C7] to-[#D97706] dark:from-[#29C8D3] dark:via-[#38BDF8] dark:to-[#FBBF24] bg-clip-text text-transparent shrink-0">
                              PRO
                            </span>
                          )}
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

      {/* Polished Server Ranking Side Modal Drawer */}
      <ServerRankingDrawer
        open={rankingOpen}
        onClose={() => setRankingOpen(false)}
        leaderboard={leaderboard}
        loading={loadingBoard}
        currentUserId={currentUserId}
        myRank={myRank}
        myFinishedBooks={myFinishedBooks}
        myIsPublic={myIsPublic}
        pendingLikes={pendingLikes}
        onToggleLike={(reader) => void handleToggleLike(reader)}
        onOpenReaderProfile={onOpenReaderProfile}
        onOpenPrivacySettings={onOpenPrivacySettings}
      />
    </div>
  );
}
