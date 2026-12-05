import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Bookmark,
  Heart,
  Lock,
  Settings,
} from 'lucide-react';
import { BookCoverArt } from './BookCoverArt';
import type { BookCategory, CatalogBook } from '../data/books';
import {
  toggleReaderLike,
  type ProfileFavoriteBook,
  type ProfileReadingRecord,
  type ReaderProfileView,
} from '../services/userApi';

interface ProfileViewProps {
  profile: ReaderProfileView | null;
  isLoading: boolean;
  error: string | null;
  isOwnProfile: boolean;
  isProOverride?: boolean;
  onBackToGlobal?: () => void;
  onOpenSettings?: () => void;
  onUpgradePro?: () => void;
  onSelectBook: (book: CatalogBook) => void;
  onLikeUpdated?: (liked: boolean, likesCount: number) => void;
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
  isProOverride,
  onBackToGlobal,
  onOpenSettings,
  onUpgradePro,
  onSelectBook,
  onLikeUpdated,
  onRetry,
}: ProfileViewProps) {
  const [liked, setLiked] = useState(Boolean(profile?.likedByMe));
  const [likesCount, setLikesCount] = useState(profile?.stats.likesCount ?? 0);
  const [likePending, setLikePending] = useState(false);

  useEffect(() => {
    setLiked(Boolean(profile?.likedByMe));
    setLikesCount(profile?.stats.likesCount ?? 0);
  }, [profile?.userId, profile?.likedByMe, profile?.stats.likesCount]);

  const handleToggleLike = async () => {
    if (!profile || isOwnProfile || likePending) return;
    const prevLiked = liked;
    const prevCount = likesCount;
    const optimisticLiked = !prevLiked;
    const optimisticCount = Math.max(0, prevCount + (optimisticLiked ? 1 : -1));

    setLiked(optimisticLiked);
    setLikesCount(optimisticCount);
    setLikePending(true);
    try {
      const res = await toggleReaderLike(profile.username);
      setLiked(res.liked);
      setLikesCount(res.likesCount);
      onLikeUpdated?.(res.liked, res.likesCount);
    } catch {
      setLiked(prevLiked);
      setLikesCount(prevCount);
    } finally {
      setLikePending(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-8 animate-pulse max-w-[1120px]">
        {!isOwnProfile && onBackToGlobal && (
          <div className="h-5 w-32 rounded bg-[#E6E1D9] dark:bg-[#23201D]" />
        )}
        <div className="pb-8 border-b border-[#E2DDD6] dark:border-[#262320] flex flex-col sm:flex-row gap-6 items-start sm:items-center">
          <div className="w-24 h-24 rounded-full bg-[#E6E1D9] dark:bg-[#23201D]" />
          <div className="space-y-3 flex-1">
            <div className="h-8 w-56 rounded bg-[#E6E1D9] dark:bg-[#23201D]" />
            <div className="h-4 w-40 rounded bg-[#E6E1D9] dark:bg-[#23201D]" />
            <div className="h-4 w-80 max-w-full rounded bg-[#E6E1D9] dark:bg-[#23201D]" />
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="aspect-square rounded-xl bg-[#E6E1D9] dark:bg-[#23201D]"
            />
          ))}
        </div>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="space-y-5 max-w-[1120px]">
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
        <div className="py-16 border-y border-[#E2DDD6] dark:border-[#262320] text-center max-w-lg mx-auto">
          <Lock className="w-7 h-7 text-[#8A847C] mx-auto mb-3" />
          <h2 className="font-display text-[22px] font-bold text-[#141414] dark:text-[#F2EFE9]">
            {error?.toLowerCase().includes('private')
              ? 'This Profile Is Private'
              : 'Profile Unavailable'}
          </h2>
          <p className="mt-2 text-[14px] text-[#66605A] dark:text-[#9E978D]">
            {error || 'This reader profile could not be found.'}
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            {onBackToGlobal && !isOwnProfile && (
              <button
                type="button"
                onClick={onBackToGlobal}
                className="h-10 px-5 rounded-lg bg-[#141414] dark:bg-[#F2EFE9] text-white dark:text-[#141414] text-[13px] font-semibold cursor-pointer hover:opacity-90 transition-opacity"
              >
                Back to Global
              </button>
            )}
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="h-10 px-5 rounded-lg border border-[#D4CEC4] dark:border-[#34302A] text-[13px] font-semibold text-[#141414] dark:text-[#F2EFE9] cursor-pointer hover:bg-[#F2EFE9] dark:hover:bg-[#1E1C19] transition-colors"
              >
                Try Again
              </button>
            )}
            {isOwnProfile && !isProOverride && onUpgradePro && (
              <button
                type="button"
                onClick={onUpgradePro}
                className="h-10 px-5 rounded-lg bg-[#141414] dark:bg-[#F2EFE9] text-[#F5F2EE] dark:text-[#141414] text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#008C96] dark:hover:bg-[#00A9B5] dark:hover:text-white transition-colors"
              >
                <span>Upgrade to Pro</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const effectiveIsPro = isProOverride ?? profile.isPro;

  const uniqueBookIds = new Set<string>();
  for (const r of profile.readingHistory) uniqueBookIds.add(r.bookId);
  for (const f of profile.favoriteBooks) uniqueBookIds.add(f.id);
  const totalBookCount = Math.max(
    uniqueBookIds.size,
    profile.stats.totalTrackedBooks,
    profile.stats.favoriteBooksCount
  );

  return (
    <div className="max-w-[1120px] space-y-11 pb-12">
      {/* Top Contextual Navigation Bar */}
      {!isOwnProfile && onBackToGlobal && (
        <div>
          <button
            type="button"
            onClick={onBackToGlobal}
            className="inline-flex items-center gap-2 text-[13px] font-semibold text-[#5E5952] dark:text-[#A49E94] hover:text-[#141414] dark:hover:text-[#F2EFE9] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Global
          </button>
        </div>
      )}

      {/* Editorial Masthead — Pro accounts receive the signature luminous gradient surface */}
      <header
        className={
          effectiveIsPro
            ? 'relative overflow-hidden rounded-2xl border border-[#00A9B5]/35 dark:border-[#38BDF8]/30 bg-gradient-to-br from-[#00A9B5]/[0.14] via-[#38BDF8]/[0.09] to-[#F59E0B]/[0.14] dark:from-[#00A9B5]/[0.20] dark:via-[#38BDF8]/[0.12] dark:to-[#F59E0B]/[0.16] p-6 sm:p-8'
            : 'pb-8 border-b border-[#141414]/12 dark:border-white/10'
        }
      >
        {effectiveIsPro && (
          <span
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-[3.5px] bg-gradient-to-r from-[#00A9B5] via-[#38BDF8] to-[#F59E0B]"
          />
        )}

        <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5 sm:gap-7 min-w-0">
            {/* Circular Portrait (Luminous gradient ring for Pro accounts) */}
            <div
              className={
                effectiveIsPro
                  ? 'p-[3px] rounded-full bg-gradient-to-tr from-[#00A9B5] via-[#38BDF8] to-[#F59E0B] shadow-[0_8px_24px_-6px_rgba(0,169,181,0.38)] shrink-0 self-start sm:self-auto'
                  : 'shrink-0 self-start sm:self-auto'
              }
            >
              <div
                className={`w-24 h-24 sm:w-[104px] sm:h-[104px] rounded-full overflow-hidden bg-[#141414] dark:bg-[#F2EFE9] flex items-center justify-center ${
                  effectiveIsPro
                    ? 'ring-2 ring-[#FAF8F5] dark:ring-[#121110]'
                    : 'ring-1 ring-[#141414]/15 dark:ring-white/15'
                }`}
              >
                {profile.avatarUrl ? (
                  <img
                    src={profile.avatarUrl}
                    alt={`${profile.name} profile portrait`}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="font-display text-[32px] font-black tracking-[-0.04em] text-[#F5F2EE] dark:text-[#141414]">
                    {getInitials(profile.name)}
                  </span>
                )}
              </div>
            </div>

            {/* Identity Typography */}
            <div className="min-w-0">
              {effectiveIsPro && (
                <div className="mb-1.5 text-[11.5px] font-extrabold uppercase tracking-[0.14em] bg-gradient-to-r from-[#008C96] via-[#0284C7] to-[#D97706] dark:from-[#29C8D3] dark:via-[#38BDF8] dark:to-[#FBBF24] bg-clip-text text-transparent">
                  OpenPages Pro
                </div>
              )}

              <h1
                className={`font-display text-[30px] sm:text-[38px] font-black tracking-[-0.035em] leading-[1.08] text-balance ${
                  effectiveIsPro
                    ? 'bg-gradient-to-r from-[#0F172A] via-[#0E7490] to-[#B45309] dark:from-[#F5F3EE] dark:via-[#67E8F9] dark:to-[#FCD34D] bg-clip-text text-transparent'
                    : 'text-[#141414] dark:text-[#F5F3EE]'
                }`}
              >
                {profile.name}
              </h1>

              {/* Unboxed quiet metadata row */}
              <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-[#66605A] dark:text-[#9E978D]">
                <span className="font-mono text-[#141414] dark:text-[#E5E1DA] font-medium">
                  @{profile.username}
                </span>
                <span aria-hidden="true">·</span>
                <span>{profile.isPublic ? 'Public Profile' : 'Private Profile'}</span>
                {profile.stats.globalRank !== null && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-[#141414] dark:text-[#F2EFE9] tabular-nums">
                      Rank #{profile.stats.globalRank}
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>Joined {formatJoinedDate(profile.joinedAt)}</span>
              </div>

              {/* Bio */}
              {profile.bio ? (
                <p className="mt-3.5 text-[14.5px] leading-[1.6] text-[#3B3834] dark:text-[#CFCAC2] max-w-2xl whitespace-pre-line">
                  {profile.bio}
                </p>
              ) : isOwnProfile ? (
                <p className="mt-3 text-[13.5px] text-[#847E75]">
                  No bio yet.{' '}
                  {onOpenSettings && (
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      className="text-[#141414] dark:text-[#F2EFE9] font-semibold underline underline-offset-4 hover:text-[#008C96] dark:hover:text-[#29C8D3] cursor-pointer"
                    >
                      Write one in Settings
                    </button>
                  )}
                </p>
              ) : null}
            </div>
          </div>

          {/* Right-Aligned Single-Line Primary Action */}
          <div className="w-full md:w-auto flex flex-wrap items-center gap-2.5 shrink-0">
            {isOwnProfile ? (
              <>
                <div className="h-10 px-3.5 rounded-lg border border-[#141414]/12 dark:border-white/12 bg-white/50 dark:bg-black/20 inline-flex items-center gap-2 text-[13px] font-semibold text-[#141414] dark:text-[#F2EFE9] tabular-nums">
                  <Heart className="w-4 h-4 text-[#D93B48] fill-[#D93B48]" />
                  <span>{likesCount}</span>
                  <span className="text-[#756F67] dark:text-[#969086] font-normal">
                    {likesCount === 1 ? 'Like' : 'Likes'}
                  </span>
                </div>
                {!effectiveIsPro && onUpgradePro && (
                  <button
                    type="button"
                    onClick={onUpgradePro}
                    className="h-10 px-4 rounded-lg bg-[#008C96] hover:bg-[#00767F] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Upgrade to Pro</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                )}
                {onOpenSettings && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="h-10 px-4 rounded-lg bg-[#141414] dark:bg-[#F2EFE9] text-[#F5F2EE] dark:text-[#141414] text-[13px] font-semibold inline-flex items-center gap-2 hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    Edit Profile
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                disabled={likePending}
                onClick={handleToggleLike}
                aria-pressed={liked}
                className={`h-10 px-4 rounded-lg border text-[13px] font-semibold inline-flex items-center gap-2 transition-all whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] disabled:opacity-70 ${
                  liked
                    ? 'border-[#D93B48]/40 bg-[#D93B48] text-white hover:bg-[#C22F3C]'
                    : 'border-[#141414]/20 dark:border-white/18 bg-white/50 dark:bg-black/20 text-[#141414] dark:text-[#F2EFE9] hover:border-[#D93B48] hover:text-[#D93B48] dark:hover:border-[#F06470] dark:hover:text-[#F06470]'
                }`}
              >
                <Heart
                  className={`w-4 h-4 transition-transform ${
                    liked ? 'fill-current scale-105' : ''
                  }`}
                />
                <span>{liked ? 'Liked' : 'Like Profile'}</span>
                <span
                  className={`pl-1.5 border-l tabular-nums ${
                    liked
                      ? 'border-white/30 text-white'
                      : 'border-[#141414]/15 dark:border-white/15'
                  }`}
                >
                  {likesCount}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Unboxed Architectural Metric Ledger */}
        <dl className="mt-8 pt-6 border-t border-[#141414]/10 dark:border-white/10 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-y-5 sm:gap-y-0 sm:divide-x divide-[#141414]/10 dark:divide-white/10">
          <div className="sm:pr-5">
            <dt className="text-[12px] text-[#756F67] dark:text-[#969086]">
              Total Books
            </dt>
            <dd className="mt-1 font-display text-[28px] font-black tracking-[-0.03em] text-[#141414] dark:text-[#F5F3EE] tabular-nums leading-none">
              {totalBookCount}
            </dd>
          </div>
          <div className="sm:px-5">
            <dt className="text-[12px] text-[#756F67] dark:text-[#969086]">
              Finished
            </dt>
            <dd className="mt-1 font-display text-[28px] font-black tracking-[-0.03em] text-[#008C96] dark:text-[#29C8D3] tabular-nums leading-none">
              {profile.stats.finishedBooks}
            </dd>
          </div>
          <div className="sm:px-5">
            <dt className="text-[12px] text-[#756F67] dark:text-[#969086]">
              In Progress
            </dt>
            <dd className="mt-1 font-display text-[28px] font-black tracking-[-0.03em] text-[#141414] dark:text-[#F5F3EE] tabular-nums leading-none">
              {profile.stats.inProgressBooks}
            </dd>
          </div>
          <div className="sm:px-5">
            <dt className="text-[12px] text-[#756F67] dark:text-[#969086]">
              Favorites
            </dt>
            <dd className="mt-1 font-display text-[28px] font-black tracking-[-0.03em] text-[#141414] dark:text-[#F5F3EE] tabular-nums leading-none">
              {profile.stats.favoriteBooksCount}
            </dd>
          </div>
          <div className="sm:px-5">
            <dt className="text-[12px] text-[#756F67] dark:text-[#969086]">
              Pages Read
            </dt>
            <dd className="mt-1 font-display text-[28px] font-black tracking-[-0.03em] text-[#141414] dark:text-[#F5F3EE] tabular-nums leading-none">
              {profile.stats.totalPagesRead.toLocaleString()}
            </dd>
          </div>
          <div className="sm:pl-5">
            <dt className="text-[12px] text-[#756F67] dark:text-[#969086]">
              Downloads
            </dt>
            <dd className="mt-1 font-display text-[28px] font-black tracking-[-0.03em] text-[#141414] dark:text-[#F5F3EE] tabular-nums leading-none">
              {profile.stats.downloadsCount}
            </dd>
          </div>
        </dl>
      </header>

      {/* Section 1: Top 3 Favorite Books */}
      <section className="space-y-5">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="font-display text-[22px] font-bold tracking-[-0.025em] text-[#141414] dark:text-[#F5F3EE]">
            Favorite Books
          </h2>
          <span className="text-[12.5px] text-[#756F67] dark:text-[#969086] tabular-nums">
            {profile.favoriteBooks.length > 0
              ? `Top ${Math.min(3, profile.favoriteBooks.length)}${
                  profile.stats.favoriteBooksCount > 3
                    ? ` of ${profile.stats.favoriteBooksCount} saved`
                    : ''
                }`
              : 'Top 3'}
          </span>
        </div>

        {profile.favoriteBooks.length === 0 ? (
          <div className="py-10 border-y border-[#141414]/10 dark:border-white/8 flex items-center gap-3 text-[13.5px] text-[#756F67] dark:text-[#969086]">
            <Bookmark className="w-4 h-4 shrink-0" />
            <span>
              {isOwnProfile
                ? 'Bookmark books across OpenPages to feature your Top 3 favorites here.'
                : 'No favorite books saved yet.'}
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {profile.favoriteBooks.slice(0, 3).map((fav, idx) => {
              const rankNum = idx + 1;
              const rankAccent =
                rankNum === 1
                  ? 'text-[#A66F17] dark:text-[#E7C67A]'
                  : rankNum === 2
                  ? 'text-[#5A6470] dark:text-[#C5CDD6]'
                  : 'text-[#965326] dark:text-[#DF9A68]';

              return (
                <button
                  key={fav.id}
                  type="button"
                  onClick={() => onSelectBook(favoriteToCatalogBook(fav))}
                  className="group rounded-xl border border-[#E2DDD6] dark:border-[#26231F] bg-white/80 dark:bg-[#161513] hover:border-[#141414]/45 dark:hover:border-white/25 p-4 text-left flex items-start gap-4 transition-colors cursor-pointer"
                >
                  <div className="w-[74px] sm:w-[82px] aspect-[2/3] rounded-[5px] overflow-hidden shrink-0 shadow-[0_12px_20px_-10px_rgba(0,0,0,0.48)] ring-1 ring-black/10 dark:ring-white/10 bg-[#EAE5DD] dark:bg-[#22201D] transition-transform duration-200 ease-out group-hover:-translate-y-0.5">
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

                  <div className="min-w-0 flex-1 flex flex-col justify-between self-stretch py-0.5">
                    <div>
                      <span
                        className={`font-mono text-[12px] font-black tabular-nums ${rankAccent}`}
                      >
                        #{String(rankNum).padStart(2, '0')}
                      </span>
                      <p className="mt-1 font-display text-[15px] font-bold text-[#141414] dark:text-[#F5F3EE] line-clamp-2 leading-snug group-hover:underline underline-offset-2">
                        {fav.title}
                      </p>
                      <p className="mt-1 text-[12.5px] text-[#6E6860] dark:text-[#9A948A] truncate">
                        {fav.author}
                      </p>
                    </div>

                    <div className="mt-3 flex items-center gap-1.5 text-[11.5px] text-[#847E75] tabular-nums">
                      <span>{normalizeBookCategory(fav.category)}</span>
                      {fav.year ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{fav.year}</span>
                        </>
                      ) : null}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: Reading History Record */}
      <section className="space-y-4">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="font-display text-[22px] font-bold tracking-[-0.025em] text-[#141414] dark:text-[#F5F3EE]">
            Reading History
          </h2>
          <span className="text-[12.5px] text-[#756F67] dark:text-[#969086] tabular-nums">
            {profile.stats.totalTrackedBooks} recorded
          </span>
        </div>

        {profile.readingHistory.length === 0 ? (
          <div className="py-10 border-y border-[#141414]/10 dark:border-white/8 flex items-center gap-3 text-[13.5px] text-[#756F67] dark:text-[#969086]">
            <BookOpen className="w-4 h-4 shrink-0" />
            <span>
              {isOwnProfile
                ? 'Books you open in the reader will appear here automatically.'
                : 'No reading history recorded yet.'}
            </span>
          </div>
        ) : (
          <div className="border-t border-[#141414]/10 dark:border-white/8 divide-y divide-[#141414]/10 dark:divide-white/8">
            {profile.readingHistory.slice(0, 8).map((item) => {
              const isFinished =
                item.status === 'completed' || item.progressPct >= 98;
              return (
                <button
                  key={item.bookId}
                  type="button"
                  onClick={() => onSelectBook(recordToCatalogBook(item))}
                  className="group w-full py-3.5 text-left flex items-center gap-4 hover:bg-[#141414]/[0.025] dark:hover:bg-white/[0.025] px-2 -mx-2 rounded-lg transition-colors cursor-pointer"
                >
                  <div className="w-11 h-[64px] rounded-[4px] overflow-hidden shrink-0 shadow-[0_6px_14px_-6px_rgba(0,0,0,0.45)] bg-[#EAE5DD] dark:bg-[#22201D]">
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
                    <p className="font-display text-[15px] font-bold text-[#141414] dark:text-[#F5F3EE] truncate group-hover:underline underline-offset-3">
                      {item.title}
                    </p>
                    <p className="text-[12.5px] text-[#6E6860] dark:text-[#9A948A] truncate mt-0.5">
                      {item.author}
                      <span className="mx-2" aria-hidden="true">
                        ·
                      </span>
                      <span className="tabular-nums">
                        Page {item.pageIndex + 1} of {item.totalPages}
                      </span>
                    </p>
                  </div>

                  <div className="hidden sm:flex flex-col items-end gap-1.5 w-32 shrink-0">
                    <div className="flex items-center justify-between w-full text-[11.5px] tabular-nums">
                      <span
                        className={
                          isFinished
                            ? 'font-semibold text-[#008C96] dark:text-[#29C8D3]'
                            : 'text-[#6E6860] dark:text-[#9A948A]'
                        }
                      >
                        {isFinished ? 'Finished' : `${item.progressPct}%`}
                      </span>
                      <span className="text-[#8A847C]">
                        {formatShortDate(item.updatedAt)}
                      </span>
                    </div>
                    <div className="w-full h-[3px] rounded-full bg-[#E3DED6] dark:bg-[#2A2723] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          isFinished
                            ? 'bg-[#00A9B5]'
                            : 'bg-[#141414] dark:bg-[#E5E1DA]'
                        }`}
                        style={{
                          width: `${Math.min(100, Math.max(4, item.progressPct))}%`,
                        }}
                      />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
