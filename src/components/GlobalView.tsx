import { useEffect, useState } from 'react';
import {
  ChevronRight,
  Globe,
  Lock,
  Search,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import {
  fetchGlobalLeaderboard,
  searchGlobalReaders,
  type GlobalReaderRow,
} from '../services/userApi';

interface GlobalViewProps {
  currentUserId?: string;
  onOpenReaderProfile: (username: string) => void;
  onOpenPrivacySettings: () => void;
}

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
}: {
  name: string;
  avatarUrl: string;
  size?: 'sm' | 'md';
}) {
  const dims = size === 'sm' ? 'w-9 h-9 text-[12px]' : 'w-10 h-10 text-[13px]';
  return (
    <div
      className={`${dims} rounded-full overflow-hidden shrink-0 border border-[#D8D3CA] dark:border-[#34302A] bg-[#141414] dark:bg-[#F2EFE9] flex items-center justify-center`}
    >
      {avatarUrl ? (
        <img
          src={avatarUrl}
          alt={name}
          className="w-full h-full object-cover"
        />
      ) : (
        <span className="font-display font-black tracking-[-0.02em] text-white dark:text-[#141414]">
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
  const [searchResults, setSearchResults] = useState<GlobalReaderRow[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [leaderboard, setLeaderboard] = useState<GlobalReaderRow[]>([]);
  const [myRank, setMyRank] = useState<number | null>(null);
  const [myFinishedBooks, setMyFinishedBooks] = useState(0);
  const [myIsPublic, setMyIsPublic] = useState(true);
  const [loadingBoard, setLoadingBoard] = useState(true);
  const [boardError, setBoardError] = useState<string | null>(null);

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
          err instanceof Error ? err.message : 'Could not load Global Top 100.'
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
    }, 240);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query]);

  return (
    <div className="space-y-7 pb-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7D776F] dark:text-[#969086]">
            OpenPages Community
          </p>
          <h1 className="font-display text-[26px] sm:text-[32px] font-black tracking-[-0.03em] text-[#141414] dark:text-[#F2EFE9] leading-tight">
            Global Readers
          </h1>
          <p className="mt-1 text-[13.5px] text-[#66605A] dark:text-[#9E978D]">
            Find registered readers and view the Top 100 ranking by books finished.
          </p>
        </div>

        {!loadingBoard && myIsPublic && myRank !== null && (
          <div className="flex items-center gap-3 rounded-xl border border-[#E2DDD6] dark:border-[#2A2622] bg-white dark:bg-[#161513] px-4 py-2.5 shrink-0">
            <Trophy className="w-4 h-4 text-[#C68A18]" />
            <div className="text-[12.5px] tabular-nums">
              <span className="font-bold text-[#141414] dark:text-[#F2EFE9]">
                Your Rank #{myRank}
              </span>
              <span className="mx-2 text-[#B8B2A8] dark:text-[#4A453E]">·</span>
              <span className="text-[#66605A] dark:text-[#9E978D]">
                {myFinishedBooks} {myFinishedBooks === 1 ? 'book' : 'books'} finished
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Private Profile Notice */}
      {!loadingBoard && !myIsPublic && (
        <div className="rounded-xl border border-[#D8D3CA] dark:border-[#34302A] bg-[#FAF8F5] dark:bg-[#161513] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-2.5 text-[13px] text-[#4E4A44] dark:text-[#C4BEB4]">
            <Lock className="w-4 h-4 text-[#8A847C] shrink-0 mt-0.5 sm:mt-0" />
            <span>
              Your profile is currently <strong className="text-[#141414] dark:text-[#F2EFE9]">Private</strong> and does not appear in Global search or the Top 100 table.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenPrivacySettings}
            className="shrink-0 h-8 px-3.5 rounded-lg bg-[#141414] dark:bg-[#F2EFE9] text-white dark:text-[#141414] text-[12px] font-semibold hover:opacity-90 transition-opacity cursor-pointer"
          >
            Make Public in Settings
          </button>
        </div>
      )}

      {/* Search Readers Bar & Live Results */}
      <section className="space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#7D776F] dark:text-[#969086] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search registered readers by name or @username..."
            aria-label="Search registered readers"
            className="w-full h-11 pl-10 pr-10 rounded-xl border border-[#D8D3CA] dark:border-[#2E2A25] bg-white dark:bg-[#161513] text-[14px] text-[#141414] dark:text-[#F2EFE9] placeholder:text-[#8E887E] focus:outline-none focus:border-[#141414] dark:focus:border-[#F2EFE9] transition-colors"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear reader search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg flex items-center justify-center text-[#7D776F] hover:text-[#141414] dark:hover:text-[#F2EFE9] hover:bg-[#F2EFE9] dark:hover:bg-[#23201D] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {query.trim() && (
          <div className="rounded-xl border border-[#E2DDD6] dark:border-[#2A2622] bg-white dark:bg-[#161513] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[#EFEBE4] dark:border-[#24211E] flex items-center justify-between text-[12px] text-[#756F67] dark:text-[#969086]">
              <span className="font-semibold text-[#141414] dark:text-[#F2EFE9]">
                Search Results
              </span>
              <span className="tabular-nums">
                {isSearching
                  ? 'Searching...'
                  : `${searchResults.length} ${
                      searchResults.length === 1 ? 'reader' : 'readers'
                    } found`}
              </span>
            </div>

            {searchError ? (
              <div className="p-5 text-[13px] text-[#B91C1C] dark:text-[#F87171]">
                {searchError}
              </div>
            ) : isSearching ? (
              <div className="p-5 space-y-3 animate-pulse">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <div key={idx} className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-[#ECE7E0] dark:bg-[#25221E]" />
                    <div className="space-y-1.5 flex-1">
                      <div className="h-4 w-36 rounded bg-[#ECE7E0] dark:bg-[#25221E]" />
                      <div className="h-3 w-24 rounded bg-[#ECE7E0] dark:bg-[#25221E]" />
                    </div>
                  </div>
                ))}
              </div>
            ) : searchResults.length === 0 ? (
              <div className="p-7 text-center">
                <Users className="w-6 h-6 text-[#948E85] mx-auto mb-2" />
                <p className="text-[13.5px] font-semibold text-[#141414] dark:text-[#F2EFE9]">
                  No public readers match &ldquo;{query.trim()}&rdquo;
                </p>
                <p className="mt-1 text-[12px] text-[#756F67] dark:text-[#969086]">
                  Try another name or @username. Private accounts are hidden from search.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#EFEBE4] dark:divide-[#24211E]">
                {searchResults.map((reader) => {
                  const isMe = Boolean(currentUserId && reader.userId === currentUserId);
                  return (
                    <button
                      key={reader.userId}
                      type="button"
                      onClick={() => onOpenReaderProfile(reader.username)}
                      className="w-full px-4 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-[#FAF8F5] dark:hover:bg-[#1D1B18] transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <ReaderAvatar
                          name={reader.name}
                          avatarUrl={reader.avatarUrl}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-[14px] font-bold text-[#141414] dark:text-[#F2EFE9] truncate">
                              {reader.name}
                            </p>
                            {isMe && (
                              <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#008C96] dark:text-[#29C8D3]">
                                You
                              </span>
                            )}
                          </div>
                          <p className="font-mono text-[12px] text-[#756F67] dark:text-[#969086] truncate">
                            @{reader.username}
                          </p>
                          {reader.bio && (
                            <p className="mt-0.5 text-[12px] text-[#5E5952] dark:text-[#A8A298] line-clamp-1">
                              {reader.bio}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-4 shrink-0">
                        <div className="text-right tabular-nums">
                          <p className="text-[13px] font-bold text-[#141414] dark:text-[#F2EFE9]">
                            {reader.finishedBooks} finished
                          </p>
                          {reader.rank > 0 && (
                            <p className="text-[11px] text-[#7D776F] dark:text-[#969086]">
                              Rank #{reader.rank}
                            </p>
                          )}
                        </div>
                        <ChevronRight className="w-4 h-4 text-[#9A948A]" />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Top 100 Readers Ranking Table */}
      <section className="rounded-2xl border border-[#E2DDD6] dark:border-[#2A2622] bg-white dark:bg-[#161513] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E8E3DC] dark:border-[#262320] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Globe className="w-4 h-4 text-[#00A9B5]" />
            <h2 className="font-display text-[18px] font-bold tracking-[-0.02em] text-[#141414] dark:text-[#F2EFE9]">
              Top 100 Readers
            </h2>
          </div>
          <span className="text-[12px] font-medium text-[#756F67] dark:text-[#969086]">
            Ranked by number of books finished
          </span>
        </div>

        {loadingBoard ? (
          <div className="p-5 space-y-3 animate-pulse">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="h-12 rounded-lg bg-[#F4F1EC] dark:bg-[#1E1C19]"
              />
            ))}
          </div>
        ) : boardError ? (
          <div className="p-8 text-center text-[13.5px] text-[#B91C1C] dark:text-[#F87171]">
            {boardError}
          </div>
        ) : leaderboard.length === 0 ? (
          <div className="p-10 text-center">
            <Trophy className="w-7 h-7 text-[#948E85] mx-auto mb-2.5" />
            <p className="text-[14px] font-semibold text-[#141414] dark:text-[#F2EFE9]">
              No public readers ranked yet
            </p>
            <p className="mt-1 text-[12.5px] text-[#756F67] dark:text-[#969086]">
              Set your profile to Public in Settings and finish books to claim the #1 spot.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#EFEBE4] dark:border-[#24211E] bg-[#FAF8F5] dark:bg-[#131210] text-[11px] font-semibold uppercase tracking-[0.11em] text-[#7D776F] dark:text-[#969086]">
                  <th className="py-3 pl-5 pr-3 w-16">Rank</th>
                  <th className="py-3 px-3">Reader</th>
                  <th className="py-3 px-3 text-right">Books Finished</th>
                  <th className="py-3 px-3 text-right hidden sm:table-cell">Pages Read</th>
                  <th className="py-3 px-3 text-right hidden md:table-cell">Favorites</th>
                  <th className="py-3 pl-2 pr-5 w-10 text-right">
                    <span className="sr-only">Open Profile</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFEBE4] dark:divide-[#24211E]">
                {leaderboard.map((row) => {
                  const isMe = Boolean(currentUserId && row.userId === currentUserId);
                  const rankAccent =
                    row.rank === 1
                      ? 'text-[#B7791F] dark:text-[#F2C14E] font-black'
                      : row.rank === 2
                      ? 'text-[#5A626A] dark:text-[#C5CCD4] font-bold'
                      : row.rank === 3
                      ? 'text-[#9C5727] dark:text-[#E09B6B] font-bold'
                      : 'text-[#6E6860] dark:text-[#969086] font-semibold';

                  return (
                    <tr
                      key={row.userId}
                      onClick={() => onOpenReaderProfile(row.username)}
                      className={`group transition-colors cursor-pointer ${
                        isMe
                          ? 'bg-[#F4F9F9] dark:bg-[#122021] hover:bg-[#EAF4F5] dark:hover:bg-[#16282A]'
                          : 'hover:bg-[#FAF8F5] dark:hover:bg-[#1D1B18]'
                      }`}
                    >
                      <td className={`py-3.5 pl-5 pr-3 text-[14px] tabular-nums ${rankAccent}`}>
                        #{row.rank}
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <ReaderAvatar
                            name={row.name}
                            avatarUrl={row.avatarUrl}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-[14px] font-bold text-[#141414] dark:text-[#F2EFE9] truncate group-hover:text-[#00A9B5] transition-colors">
                                {row.name}
                              </span>
                              {isMe && (
                                <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#008C96] dark:text-[#29C8D3]">
                                  You
                                </span>
                              )}
                            </div>
                            <p className="font-mono text-[12px] text-[#756F67] dark:text-[#969086] truncate">
                              @{row.username}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right">
                        <span className="font-display text-[17px] font-black text-[#141414] dark:text-[#F2EFE9] tabular-nums">
                          {row.finishedBooks}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-right text-[13px] font-medium text-[#5E5952] dark:text-[#A8A298] tabular-nums hidden sm:table-cell">
                        {row.totalPagesRead.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-3 text-right text-[13px] font-medium text-[#5E5952] dark:text-[#A8A298] tabular-nums hidden md:table-cell">
                        {row.favoriteBooksCount}
                      </td>
                      <td className="py-3.5 pl-2 pr-5 text-right">
                        <ChevronRight className="w-4 h-4 text-[#9A948A] group-hover:text-[#141414] dark:group-hover:text-[#F2EFE9] inline-block transition-colors" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
