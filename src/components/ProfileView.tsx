import {
  ArrowLeft,
  Award,
  BookCheck,
  BookOpen,
  Bookmark,
  Calendar,
  Check,
  Crown,
  Download,
  FileText,
  Flame,
  Globe,
  Lock,
  Settings,
  Trophy,
} from 'lucide-react';
import { BookCoverArt } from './BookCoverArt';
import type { BookCategory, CatalogBook } from '../data/books';
import type {
  ProfileAchievement,
  ProfileFavoriteBook,
  ProfileReadingRecord,
  ReaderProfileView,
} from '../services/userApi';

interface ProfileViewProps {
  profile: ReaderProfileView | null;
  isLoading: boolean;
  error: string | null;
  isOwnProfile: boolean;
  onBackToGlobal?: () => void;
  onOpenSettings?: () => void;
  onSelectBook: (book: CatalogBook) => void;
  onRetry?: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'OP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatJoinedDate(ts: number): string {
  try {
    return new Date(ts).toLocaleDateString('en-US', {
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return 'Member';
  }
}

function formatShortDate(ts: number): string {
  try {
    return new Date(ts).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '';
  }
}

function getAchievementIcon(id: string) {
  switch (id) {
    case 'first-page':
      return BookOpen;
    case 'first-finish':
      return BookCheck;
    case 'five-finished':
      return Trophy;
    case 'twenty-finished':
      return Crown;
    case 'hundred-pages':
      return FileText;
    case 'thousand-pages':
      return Flame;
    case 'curator':
      return Bookmark;
    case 'offline-collector':
      return Download;
    default:
      return Award;
  }
}

function normalizeBookCategory(raw?: string): BookCategory {
  if (
    raw === 'Business' ||
    raw === 'Psychology' ||
    raw === 'Productivity' ||
    raw === 'Classics'
  ) {
    return raw;
  }
  return 'Classics';
}

function recordToCatalogBook(record: ProfileReadingRecord): CatalogBook {
  return {
    id: record.bookId,
    title: record.title,
    author: record.author,
    category: 'Classics',
    year: new Date().getFullYear(),
    rating: 4.6,
    pages: Math.max(100, record.totalPages),
    audioDuration: '5h 00m',
    accessLabel: 'Open',
    formats: ['eBook'],
    synopsis: `Reading history entry by ${record.author}.`,
    excerpt: '',
    accentHex: record.accentHex || '#1C4E4F',
    coverUrl: record.coverUrl,
  };
}

function favoriteToCatalogBook(fav: ProfileFavoriteBook): CatalogBook {
  return {
    id: fav.id,
    title: fav.title,
    author: fav.author,
    category: normalizeBookCategory(fav.category),
    year: fav.year || 2020,
    rating: 4.6,
    pages: 260,
    audioDuration: '5h 00m',
    accessLabel: 'Open',
    formats: ['eBook'],
    synopsis: `Saved book by ${fav.author}.`,
    excerpt: '',
    accentHex: fav.accentHex || '#1C4E4F',
    coverUrl: fav.coverUrl,
  };
}

export function ProfileView({
  profile,
  isLoading,
  error,
  isOwnProfile,
  onBackToGlobal,
  onOpenSettings,
  onSelectBook,
  onRetry,
}: ProfileViewProps) {
  if (isLoading) {
    return (
      <div className="space-y-6 animate-pulse">
        {!isOwnProfile && onBackToGlobal && (
          <div className="h-8 w-36 rounded-md bg-[#E8E3DC] dark:bg-[#23201D]" />
        )}
        <div className="rounded-xl border border-[#E2DDD6] dark:border-[#2A2622] bg-white dark:bg-[#161513] p-6 sm:p-8">
          <div className="flex flex-col sm:flex-row gap-5 items-start sm:items-center">
            <div className="w-20 h-20 rounded-full bg-[#ECE7E0] dark:bg-[#25221E]" />
            <div className="space-y-2.5 flex-1">
              <div className="h-7 w-48 rounded bg-[#ECE7E0] dark:bg-[#25221E]" />
              <div className="h-4 w-32 rounded bg-[#ECE7E0] dark:bg-[#25221E]" />
              <div className="h-4 w-72 max-w-full rounded bg-[#ECE7E0] dark:bg-[#25221E]" />
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="h-24 rounded-xl border border-[#E2DDD6] dark:border-[#2A2622] bg-white dark:bg-[#161513]"
            />
          ))}
        </div>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="space-y-4">
        {!isOwnProfile && onBackToGlobal && (
          <button
            type="button"
            onClick={onBackToGlobal}
            className="inline-flex items-center gap-2 text-[13px] font-semibold text-[#5E5952] dark:text-[#A49E94] hover:text-[#141414] dark:hover:text-[#F2EFE9] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Global
          </button>
        )}
        <div className="rounded-xl border border-[#E2DDD6] dark:border-[#2A2622] bg-white dark:bg-[#161513] p-8 sm:p-10 text-center max-w-lg mx-auto">
          <Lock className="w-8 h-8 text-[#8A847C] dark:text-[#8E887E] mx-auto mb-3" />
          <h2 className="font-display text-[20px] font-bold text-[#141414] dark:text-[#F2EFE9]">
            {error?.toLowerCase().includes('private')
              ? 'This Profile Is Private'
              : 'Unable to Load Profile'}
          </h2>
          <p className="mt-1.5 text-[13.5px] text-[#66605A] dark:text-[#9E978D]">
            {error || 'This reader profile could not be found.'}
          </p>
          <div className="mt-5 flex items-center justify-center gap-3">
            {onBackToGlobal && !isOwnProfile && (
              <button
                type="button"
                onClick={onBackToGlobal}
                className="h-9 px-4 rounded-lg bg-[#141414] dark:bg-[#F2EFE9] text-white dark:text-[#141414] text-[13px] font-semibold cursor-pointer hover:opacity-90 transition-opacity"
              >
                Back to Global
              </button>
            )}
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="h-9 px-4 rounded-lg border border-[#D8D3CA] dark:border-[#34302A] text-[13px] font-semibold text-[#141414] dark:text-[#F2EFE9] cursor-pointer hover:bg-[#F5F2EE] dark:hover:bg-[#1E1C19] transition-colors"
              >
                Retry
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const uniqueBookIds = new Set<string>();
  for (const r of profile.readingHistory) uniqueBookIds.add(r.bookId);
  for (const f of profile.favoriteBooks) uniqueBookIds.add(f.id);
  const totalBookCount = Math.max(
    uniqueBookIds.size,
    profile.stats.totalTrackedBooks,
    profile.stats.favoriteBooksCount
  );

  const unlockedCount = profile.achievements.filter((a) => a.unlocked).length;

  return (
    <div className="space-y-8 pb-8">
      {/* Top Action Bar */}
      <div className="flex items-center justify-between gap-3">
        {!isOwnProfile && onBackToGlobal ? (
          <button
            type="button"
            onClick={onBackToGlobal}
            className="inline-flex items-center gap-2 text-[13px] font-semibold text-[#5E5952] dark:text-[#A49E94] hover:text-[#141414] dark:hover:text-[#F2EFE9] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Global
          </button>
        ) : (
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7D776F] dark:text-[#969086]">
              Reader Profile
            </p>
            <h1 className="font-display text-[26px] sm:text-[30px] font-black tracking-[-0.03em] text-[#141414] dark:text-[#F2EFE9] leading-tight">
              My Profile
            </h1>
          </div>
        )}

        {isOwnProfile && onOpenSettings && (
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg border border-[#D8D3CA] dark:border-[#34302A] bg-white dark:bg-[#161513] text-[12.5px] font-semibold text-[#141414] dark:text-[#F2EFE9] hover:border-[#141414] dark:hover:border-[#F2EFE9] transition-colors cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            Edit Profile
          </button>
        )}
      </div>

      {/* Profile Header Card */}
      <section className="rounded-2xl border border-[#E2DDD6] dark:border-[#2A2622] bg-white dark:bg-[#161513] p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-start gap-5 sm:gap-7">
          {/* Avatar */}
          <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full overflow-hidden shrink-0 border border-[#D8D3CA] dark:border-[#34302A] bg-[#141414] dark:bg-[#F2EFE9] flex items-center justify-center">
            {profile.avatarUrl ? (
              <img
                src={profile.avatarUrl}
                alt={`${profile.name} profile photo`}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="font-display text-[26px] sm:text-[30px] font-black tracking-[-0.03em] text-white dark:text-[#141414]">
                {getInitials(profile.name)}
              </span>
            )}
          </div>

          {/* Identity & Bio */}
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 className="font-display text-[24px] sm:text-[30px] font-black tracking-[-0.03em] text-[#141414] dark:text-[#F2EFE9] leading-tight">
                {profile.name}
              </h2>
              <span className="font-mono text-[13.5px] font-medium text-[#6C665E] dark:text-[#9E978D]">
                @{profile.username}
              </span>
            </div>

            {/* Concise inline metadata row */}
            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12.5px] text-[#66605A] dark:text-[#9E978D]">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#141414] dark:text-[#E5E1DA]">
                {profile.isPublic ? (
                  <>
                    <Globe className="w-3.5 h-3.5 text-[#00A9B5]" />
                    Public Profile
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5 text-[#8A847C]" />
                    Private Profile
                  </>
                )}
              </span>

              {profile.stats.globalRank !== null && (
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#141414] dark:text-[#F2EFE9] tabular-nums">
                  <Trophy className="w-3.5 h-3.5 text-[#C68A18]" />
                  Rank #{profile.stats.globalRank} Global
                </span>
              )}

              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" />
                Joined {formatJoinedDate(profile.joinedAt)}
              </span>
            </div>

            {/* Bio */}
            {profile.bio ? (
              <p className="mt-3.5 text-[14px] leading-relaxed text-[#3A3733] dark:text-[#CFCAC2] max-w-2xl whitespace-pre-line">
                {profile.bio}
              </p>
            ) : isOwnProfile ? (
              <p className="mt-3 text-[13.5px] text-[#8A847C] dark:text-[#847E75]">
                No bio yet.{' '}
                {onOpenSettings && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="font-semibold text-[#141414] dark:text-[#F2EFE9] underline underline-offset-4 hover:text-[#00A9B5] dark:hover:text-[#00A9B5] cursor-pointer"
                  >
                    Add a bio in Settings
                  </button>
                )}
              </p>
            ) : (
              <p className="mt-3 text-[13.5px] text-[#8A847C] dark:text-[#847E75]">
                OpenPages reader.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Total Book Count & Reading Summary Strip */}
      <section aria-label="Reading Statistics">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div className="rounded-xl border border-[#E2DDD6] dark:border-[#2A2622] bg-white dark:bg-[#161513] p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[#7D776F] dark:text-[#969086]">
              Total Books
            </p>
            <p className="mt-1.5 font-display text-[28px] font-black tracking-[-0.03em] text-[#141414] dark:text-[#F2EFE9] tabular-nums leading-none">
              {totalBookCount}
            </p>
            <p className="mt-1 text-[11.5px] text-[#7A746C] dark:text-[#8E887E]">
              Library &amp; history
            </p>
          </div>

          <div className="rounded-xl border border-[#E2DDD6] dark:border-[#2A2622] bg-white dark:bg-[#161513] p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[#7D776F] dark:text-[#969086]">
              Finished
            </p>
            <p className="mt-1.5 font-display text-[28px] font-black tracking-[-0.03em] text-[#00A9B5] tabular-nums leading-none">
              {profile.stats.finishedBooks}
            </p>
            <p className="mt-1 text-[11.5px] text-[#7A746C] dark:text-[#8E887E]">
              {profile.stats.inProgressBooks} in progress
            </p>
          </div>

          <div className="rounded-xl border border-[#E2DDD6] dark:border-[#2A2622] bg-white dark:bg-[#161513] p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[#7D776F] dark:text-[#969086]">
              Favorites
            </p>
            <p className="mt-1.5 font-display text-[28px] font-black tracking-[-0.03em] text-[#141414] dark:text-[#F2EFE9] tabular-nums leading-none">
              {profile.stats.favoriteBooksCount}
            </p>
            <p className="mt-1 text-[11.5px] text-[#7A746C] dark:text-[#8E887E]">
              Saved books
            </p>
          </div>

          <div className="rounded-xl border border-[#E2DDD6] dark:border-[#2A2622] bg-white dark:bg-[#161513] p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[#7D776F] dark:text-[#969086]">
              Pages Read
            </p>
            <p className="mt-1.5 font-display text-[28px] font-black tracking-[-0.03em] text-[#141414] dark:text-[#F2EFE9] tabular-nums leading-none">
              {profile.stats.totalPagesRead.toLocaleString()}
            </p>
            <p className="mt-1 text-[11.5px] text-[#7A746C] dark:text-[#8E887E]">
              Tracked pages
            </p>
          </div>

          <div className="col-span-2 sm:col-span-1 rounded-xl border border-[#E2DDD6] dark:border-[#2A2622] bg-white dark:bg-[#161513] p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[#7D776F] dark:text-[#969086]">
              Downloads
            </p>
            <p className="mt-1.5 font-display text-[28px] font-black tracking-[-0.03em] text-[#141414] dark:text-[#F2EFE9] tabular-nums leading-none">
              {profile.stats.downloadsCount}
            </p>
            <p className="mt-1 text-[11.5px] text-[#7A746C] dark:text-[#8E887E]">
              Offline editions
            </p>
          </div>
        </div>
      </section>

      {/* Reading History Record */}
      <section className="space-y-4">
        <div className="flex items-end justify-between border-b border-[#E2DDD6] dark:border-[#2A2622] pb-3">
          <div>
            <h3 className="font-display text-[20px] font-bold tracking-[-0.02em] text-[#141414] dark:text-[#F2EFE9]">
              Reading History Record
            </h3>
            <p className="text-[12.5px] text-[#756F67] dark:text-[#969086]">
              Books recently read and finished
            </p>
          </div>
          <span className="text-[12px] font-semibold text-[#6E6860] dark:text-[#9A948A] tabular-nums">
            {profile.stats.totalTrackedBooks} total
          </span>
        </div>

        {profile.readingHistory.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#D8D3CA] dark:border-[#322E29] bg-[#FAF8F5] dark:bg-[#141311] p-7 text-center">
            <BookOpen className="w-6 h-6 text-[#948E85] mx-auto mb-2" />
            <p className="text-[13.5px] font-semibold text-[#141414] dark:text-[#F2EFE9]">
              No reading history recorded yet
            </p>
            <p className="mt-1 text-[12.5px] text-[#756F67] dark:text-[#969086]">
              {isOwnProfile
                ? 'Open any book in the reader to begin tracking your progress and earning achievements.'
                : 'This reader has not tracked any books yet.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {profile.readingHistory.slice(0, 8).map((item) => {
              const isFinished = item.status === 'completed' || item.progressPct >= 98;
              return (
                <button
                  key={item.bookId}
                  type="button"
                  onClick={() => onSelectBook(recordToCatalogBook(item))}
                  className="group text-left rounded-xl border border-[#E2DDD6] dark:border-[#2A2622] bg-white dark:bg-[#161513] p-3.5 hover:border-[#141414] dark:hover:border-[#F2EFE9] transition-colors flex items-center gap-3.5 cursor-pointer"
                >
                  <div className="w-12 h-[72px] rounded-md overflow-hidden shrink-0 border border-[#E6E1D9] dark:border-[#2D2925] bg-[#EFECE7] dark:bg-[#22201D]">
                    {item.coverUrl ? (
                      <img
                        src={item.coverUrl}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <BookCoverArt
                        id={item.bookId}
                        title={item.title}
                        author={item.author}
                        accentHex={item.accentHex}
                      />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[14px] font-bold text-[#141414] dark:text-[#F2EFE9] truncate group-hover:text-[#00A9B5] transition-colors">
                        {item.title}
                      </p>
                      <span
                        className={`shrink-0 text-[11px] font-semibold tabular-nums ${
                          isFinished
                            ? 'text-[#008C96] dark:text-[#29C8D3]'
                            : 'text-[#6E6860] dark:text-[#9E978D]'
                        }`}
                      >
                        {isFinished ? 'Finished' : `${item.progressPct}%`}
                      </span>
                    </div>
                    <p className="text-[12px] text-[#6F6961] dark:text-[#9B958B] truncate mt-0.5">
                      {item.author}
                    </p>
                    <div className="mt-2.5 h-1.5 w-full rounded-full bg-[#ECE7E0] dark:bg-[#262320] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isFinished ? 'bg-[#00A9B5]' : 'bg-[#141414] dark:bg-[#E5E1DA]'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(4, item.progressPct))}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#857F76] dark:text-[#8E887E] tabular-nums">
                      <span>
                        Page {item.pageIndex + 1} of {item.totalPages}
                      </span>
                      <span>{formatShortDate(item.updatedAt)}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Favorite Books */}
      <section className="space-y-4">
        <div className="flex items-end justify-between border-b border-[#E2DDD6] dark:border-[#2A2622] pb-3">
          <div>
            <h3 className="font-display text-[20px] font-bold tracking-[-0.02em] text-[#141414] dark:text-[#F2EFE9]">
              Favorite Books
            </h3>
            <p className="text-[12.5px] text-[#756F67] dark:text-[#969086]">
              Saved books in personal library
            </p>
          </div>
          <span className="text-[12px] font-semibold text-[#6E6860] dark:text-[#9A948A] tabular-nums">
            {profile.stats.favoriteBooksCount} saved
          </span>
        </div>

        {profile.favoriteBooks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#D8D3CA] dark:border-[#322E29] bg-[#FAF8F5] dark:bg-[#141311] p-7 text-center">
            <Bookmark className="w-6 h-6 text-[#948E85] mx-auto mb-2" />
            <p className="text-[13.5px] font-semibold text-[#141414] dark:text-[#F2EFE9]">
              No favorite books saved yet
            </p>
            <p className="mt-1 text-[12.5px] text-[#756F67] dark:text-[#969086]">
              {isOwnProfile
                ? 'Bookmark books you love to showcase them on your profile.'
                : 'This reader has not saved any favorite books yet.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4">
            {profile.favoriteBooks.slice(0, 12).map((fav) => (
              <button
                key={fav.id}
                type="button"
                onClick={() => onSelectBook(favoriteToCatalogBook(fav))}
                className="group text-left flex flex-col cursor-pointer"
              >
                <div className="w-full aspect-[2/3] rounded-lg overflow-hidden border border-[#E2DDD6] dark:border-[#2A2622] bg-[#EFECE7] dark:bg-[#22201D] group-hover:border-[#141414] dark:group-hover:border-[#F2EFE9] transition-colors">
                  {fav.coverUrl ? (
                    <img
                      src={fav.coverUrl}
                      alt={fav.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <BookCoverArt
                      id={fav.id}
                      title={fav.title}
                      author={fav.author}
                      accentHex={fav.accentHex}
                    />
                  )}
                </div>
                <p className="mt-2 text-[13px] font-bold text-[#141414] dark:text-[#F2EFE9] line-clamp-1 group-hover:text-[#00A9B5] transition-colors">
                  {fav.title}
                </p>
                <p className="text-[11.5px] text-[#756F67] dark:text-[#969086] line-clamp-1">
                  {fav.author}
                </p>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Achievements Section (under Reading History & Favorite Books) */}
      <section className="space-y-4">
        <div className="flex items-end justify-between border-b border-[#E2DDD6] dark:border-[#2A2622] pb-3">
          <div>
            <h3 className="font-display text-[20px] font-bold tracking-[-0.02em] text-[#141414] dark:text-[#F2EFE9]">
              Achievements
            </h3>
            <p className="text-[12.5px] text-[#756F67] dark:text-[#969086]">
              Earned from reading, finishing books, curating favorites, and offline downloads
            </p>
          </div>
          <span className="text-[12.5px] font-bold text-[#141414] dark:text-[#F2EFE9] tabular-nums">
            {unlockedCount} / {profile.achievements.length} Earned
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {profile.achievements.map((ach: ProfileAchievement) => {
            const Icon = getAchievementIcon(ach.id);
            const pct = Math.min(
              100,
              Math.round((ach.current / Math.max(1, ach.target)) * 100)
            );
            return (
              <div
                key={ach.id}
                className={`rounded-xl border p-4 flex flex-col justify-between transition-colors ${
                  ach.unlocked
                    ? 'border-[#141414] dark:border-[#E5E1DA] bg-white dark:bg-[#161513]'
                    : 'border-[#E2DDD6] dark:border-[#2A2622] bg-[#FAF8F5] dark:bg-[#131210]'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                        ach.unlocked
                          ? 'bg-[#141414] dark:bg-[#F2EFE9] text-white dark:text-[#141414]'
                          : 'bg-[#ECE7E0] dark:bg-[#23201D] text-[#8A847C] dark:text-[#847E75]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    {ach.unlocked ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#008C96] dark:text-[#29C8D3]">
                        <Check className="w-3.5 h-3.5" />
                        Earned
                      </span>
                    ) : (
                      <span className="text-[11px] font-semibold text-[#8A847C] dark:text-[#847E75] tabular-nums">
                        {ach.current.toLocaleString()} / {ach.target.toLocaleString()}
                      </span>
                    )}
                  </div>

                  <h4
                    className={`mt-3 text-[14px] font-bold leading-snug ${
                      ach.unlocked
                        ? 'text-[#141414] dark:text-[#F2EFE9]'
                        : 'text-[#5A554E] dark:text-[#A59F95]'
                    }`}
                  >
                    {ach.title}
                  </h4>
                  <p className="mt-1 text-[12px] leading-relaxed text-[#756F67] dark:text-[#969086]">
                    {ach.description}
                  </p>
                </div>

                <div className="mt-3.5">
                  <div className="h-1.5 w-full rounded-full bg-[#E6E1D9] dark:bg-[#262320] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        ach.unlocked
                          ? 'bg-[#00A9B5]'
                          : 'bg-[#A8A196] dark:bg-[#5E5850]'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
