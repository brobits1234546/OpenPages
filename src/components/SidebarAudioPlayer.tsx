import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Headphones,
  ListMusic,
  Loader2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  X,
} from 'lucide-react';
import type { AudiobookPlayerController } from '../hooks/useAudiobookPlayer';
import { formatAudioClock } from '../services/audiobookService';

interface SidebarAudioPlayerProps {
  player: AudiobookPlayerController;
  onOpenBook?: (bookId: string) => void;
  variant?: 'sidebar' | 'mobile';
}

export function SidebarAudioPlayer({
  player,
  onOpenBook,
  variant = 'sidebar',
}: SidebarAudioPlayerProps) {
  const [mobileQueueOpen, setMobileQueueOpen] = useState(false);

  const {
    queue,
    currentIndex,
    currentTrack,
    isPlaying,
    isLoading,
    sourceLabel,
    currentTime,
    duration,
    playbackRate,
    errorMessage,
    playTrackAt,
    togglePlayPause,
    nextTrack,
    prevTrack,
    seekTo,
    cyclePlaybackRate,
    removeTrackAt,
    clearUpcomingQueue,
    stopPlayer,
  } = player;

  if (!isLoading && queue.length === 0 && !errorMessage) {
    return null;
  }

  const maxDuration = Math.max(1, duration || currentTrack?.durationSeconds || 1);
  const clampedTime = Math.min(currentTime, maxDuration);
  const distinctBooksCount = new Set(queue.map((t) => t.bookId)).size;
  const hasUpcoming = queue.length > 1;

  if (variant === 'mobile') {
    return (
      <div className="w-full touch-manipulation border-t border-[#141414]/12 dark:border-white/10 bg-[#ECE7E2] dark:bg-[#14161B] shadow-[0_-6px_18px_-8px_rgba(0,0,0,0.16)]">
        {mobileQueueOpen && queue.length > 0 && (
          <div className="border-b border-[#141414]/10 dark:border-white/10 px-4 py-3 space-y-3 max-h-[48vh] overflow-y-auto">
            {currentTrack && (
              <div className="space-y-1.5">
                <input
                  type="range"
                  min={0}
                  max={maxDuration}
                  value={clampedTime}
                  onChange={(e) => seekTo(Number(e.target.value))}
                  aria-label="Audio seek scrubber"
                  className="w-full h-1.5 accent-[#141414] dark:accent-[#00A9B5] cursor-pointer"
                />
                <div className="flex items-center justify-between text-[11px] text-[#5A5651] dark:text-[#9CA3AF] tabular-nums">
                  <span>{formatAudioClock(clampedTime)}</span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={prevTrack}
                      disabled={currentIndex <= 0 && clampedTime <= 4}
                      aria-label="Previous track"
                      className="p-1 disabled:opacity-35 cursor-pointer"
                    >
                      <SkipBack className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={cyclePlaybackRate}
                      className="px-1.5 py-0.5 rounded border border-[#141414]/15 dark:border-white/15 text-[10.5px] font-semibold cursor-pointer tabular-nums"
                    >
                      {playbackRate}x
                    </button>
                    <button
                      type="button"
                      onClick={nextTrack}
                      disabled={currentIndex >= queue.length - 1}
                      aria-label="Next track"
                      className="p-1 disabled:opacity-35 cursor-pointer"
                    >
                      <SkipForward className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <span>{formatAudioClock(maxDuration)}</span>
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-[#141414]/10 dark:border-white/10 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5A5651] dark:text-[#9CA3AF] tabular-nums">
                  Queue ({queue.length})
                </span>
                {hasUpcoming && (
                  <button
                    type="button"
                    onClick={clearUpcomingQueue}
                    className="text-[11px] font-semibold text-[#5A5651] dark:text-[#9CA3AF] hover:text-[#141414] dark:hover:text-white cursor-pointer"
                  >
                    Clear upcoming
                  </button>
                )}
              </div>

              <div className="space-y-0.5">
                {queue.map((track, idx) => {
                  const isActive = idx === currentIndex;
                  return (
                    <div
                      key={track.id}
                      className={`flex items-center gap-2 px-2 py-1.5 rounded-lg text-[12px] transition-colors ${
                        isActive
                          ? 'bg-[#141414]/8 dark:bg-white/10 font-semibold text-[#141414] dark:text-[#F9FAFB]'
                          : 'text-[#3D3A36] dark:text-[#A1A7B3]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => playTrackAt(idx)}
                        className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
                      >
                        <span className="w-4 shrink-0 text-[10.5px] tabular-nums opacity-70">
                          {isActive && isPlaying ? (
                            <Volume2 className="w-3.5 h-3.5 text-[#00A9B5]" />
                          ) : (
                            idx + 1
                          )}
                        </span>
                        <span className="truncate flex-1">{track.title}</span>
                        <span className="text-[10.5px] opacity-65 tabular-nums shrink-0">
                          {formatAudioClock(track.durationSeconds)}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => removeTrackAt(idx)}
                        aria-label={`Remove ${track.title}`}
                        className="p-1 opacity-55 hover:opacity-100 cursor-pointer shrink-0"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        <div className="px-3.5 h-[54px] flex items-center justify-between gap-2.5">
          {isLoading ? (
            <div className="flex items-center gap-2 text-[12.5px] font-medium text-[#141414] dark:text-[#F3F4F6]">
              <Loader2 className="w-4 h-4 animate-spin text-[#00A9B5] shrink-0" />
              <span className="truncate">Searching Archive.org audiobooks...</span>
            </div>
          ) : errorMessage && !currentTrack ? (
            <div className="flex items-center gap-2 text-[12px] font-medium text-[#5A5651] dark:text-[#D1D5DB] truncate flex-1">
              <Headphones className="w-3.5 h-3.5 shrink-0 opacity-70" />
              <span className="truncate">{errorMessage}</span>
            </div>
          ) : currentTrack ? (
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => onOpenBook?.(currentTrack.bookId)}
                className="w-7 h-9 rounded-[4px] overflow-hidden shrink-0 border border-black/15 cursor-pointer"
                style={{ backgroundColor: currentTrack.bookAccentHex || '#111827' }}
              >
                {currentTrack.bookCoverUrl && (
                  <img
                    src={currentTrack.bookCoverUrl}
                    alt={currentTrack.bookTitle}
                    className="w-full h-full object-cover"
                  />
                )}
              </button>
              <div className="min-w-0 flex-1">
                <div className="text-[12.5px] font-semibold text-[#141414] dark:text-[#F9FAFB] truncate">
                  {currentTrack.title}
                </div>
                <div className="text-[11px] text-[#5A5651] dark:text-[#9CA3AF] truncate">
                  {errorMessage || currentTrack.bookTitle}
                </div>
              </div>
            </div>
          ) : null}

          <div className="flex items-center gap-1 shrink-0">
            {currentTrack && (
              <>
                <button
                  type="button"
                  onClick={togglePlayPause}
                  aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
                  className="w-8 h-8 rounded-full bg-[#141414] dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] inline-flex items-center justify-center cursor-pointer"
                >
                  {isPlaying ? (
                    <Pause className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current translate-x-[0.5px]" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={nextTrack}
                  disabled={currentIndex >= queue.length - 1}
                  aria-label="Next track"
                  className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[#141414] dark:text-[#F3F4F6] disabled:opacity-35 cursor-pointer"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setMobileQueueOpen((prev) => !prev)}
                  aria-label="Toggle audio queue"
                  className="h-8 px-2 rounded-lg text-[11.5px] font-semibold inline-flex items-center gap-1 text-[#141414] dark:text-[#F3F4F6] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer tabular-nums"
                >
                  <ListMusic className="w-3.5 h-3.5" />
                  <span>{queue.length}</span>
                  {mobileQueueOpen ? (
                    <ChevronDown className="w-3 h-3" />
                  ) : (
                    <ChevronUp className="w-3 h-3" />
                  )}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={stopPlayer}
              aria-label="Close audio player"
              className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-[#5A5651] dark:text-[#9CA3AF] hover:text-[#141414] dark:hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <section
      aria-label="Audiobook Player and Queue"
      className="mt-5 pt-4 border-t border-[#141414]/10 dark:border-white/8 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.07em] text-[#5A5651] dark:text-[#9CA3AF]">
          <Headphones className="w-3.5 h-3.5 text-[#00A9B5]" />
          <span>Audio Player</span>
        </div>
        <button
          type="button"
          onClick={stopPlayer}
          aria-label="Close audio player"
          title="Stop & clear player"
          className="p-1 rounded-md text-[#6A655F] dark:text-[#9CA3AF] hover:text-[#141414] dark:hover:text-white transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {isLoading && (
        <div className="py-2 flex items-center gap-2 text-[12px] font-medium text-[#3D3A36] dark:text-[#D1D5DB]">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#00A9B5] shrink-0" />
          <span>Searching Archive.org audiobooks...</span>
        </div>
      )}

      {errorMessage && (
        <p className="text-[12px] leading-snug text-[#5A5651] dark:text-[#D1D5DB] bg-[#141414]/[0.04] dark:bg-white/[0.05] border border-[#141414]/10 dark:border-white/10 rounded-lg px-2.5 py-2">
          {errorMessage}
        </p>
      )}

      {currentTrack && (
        <div className="space-y-2.5">
          {/* Now Playing Track & Cover */}
          <div className="flex items-start gap-2.5">
            <button
              type="button"
              onClick={() => onOpenBook?.(currentTrack.bookId)}
              title={`Open ${currentTrack.bookTitle}`}
              className="w-9 h-12 rounded-[4px] overflow-hidden shrink-0 border border-black/15 shadow-xs cursor-pointer"
              style={{ backgroundColor: currentTrack.bookAccentHex || '#111827' }}
            >
              {currentTrack.bookCoverUrl ? (
                <img
                  src={currentTrack.bookCoverUrl}
                  alt={currentTrack.bookTitle}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-[9px] font-bold text-white flex items-center justify-center w-full h-full">
                  {currentTrack.bookTitle.slice(0, 2).toUpperCase()}
                </span>
              )}
            </button>

            <div className="min-w-0 flex-1 space-y-0.5">
              <button
                type="button"
                onClick={() => onOpenBook?.(currentTrack.bookId)}
                className="block w-full text-left text-[12.5px] font-semibold leading-tight text-[#141414] dark:text-[#F9FAFB] hover:text-[#008C96] dark:hover:text-[#00A9B5] truncate cursor-pointer"
                title={currentTrack.bookTitle}
              >
                {currentTrack.bookTitle}
              </button>
              <div
                className="text-[11.5px] leading-snug text-[#4E4A45] dark:text-[#D1D5DB] truncate"
                title={currentTrack.title}
              >
                {currentTrack.title}
              </div>
              <div className="text-[10.5px] text-[#6A655F] dark:text-[#9CA3AF] truncate tabular-nums">
                {sourceLabel || 'Archive.org Audiobook'}
                {' · '}
                {currentIndex + 1}/{queue.length}
              </div>
            </div>
          </div>

          {/* Scrubber & Clock */}
          <div className="space-y-1">
            <input
              type="range"
              min={0}
              max={maxDuration}
              value={clampedTime}
              onChange={(e) => seekTo(Number(e.target.value))}
              aria-label="Audio progress"
              className="w-full h-1.5 accent-[#141414] dark:accent-[#00A9B5] cursor-pointer"
            />
            <div className="flex items-center justify-between text-[10.5px] text-[#6A655F] dark:text-[#9CA3AF] tabular-nums">
              <span>{formatAudioClock(clampedTime)}</span>
              <span>{formatAudioClock(maxDuration)}</span>
            </div>
          </div>

          {/* Transport Controls */}
          <div className="flex items-center justify-between gap-1 pt-0.5">
            <button
              type="button"
              onClick={prevTrack}
              disabled={currentIndex <= 0 && clampedTime <= 4}
              aria-label="Previous track"
              title="Previous track"
              className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[#3D3A36] dark:text-[#D1D5DB] hover:bg-[#141414]/6 dark:hover:bg-white/8 disabled:opacity-30 disabled:cursor-default transition-colors cursor-pointer"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={togglePlayPause}
              aria-label={isPlaying ? 'Pause audiobook' : 'Play audiobook'}
              className="w-9 h-9 rounded-full bg-[#141414] dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] hover:bg-[#00A9B5] dark:hover:bg-[#00A9B5] dark:hover:text-white inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current translate-x-[0.5px]" />
              )}
            </button>

            <button
              type="button"
              onClick={nextTrack}
              disabled={currentIndex >= queue.length - 1}
              aria-label="Next track"
              title="Next track"
              className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[#3D3A36] dark:text-[#D1D5DB] hover:bg-[#141414]/6 dark:hover:bg-white/8 disabled:opacity-30 disabled:cursor-default transition-colors cursor-pointer"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={cyclePlaybackRate}
              title="Playback speed"
              className="h-7 px-2 rounded-md border border-[#141414]/15 dark:border-white/15 text-[11px] font-semibold text-[#141414] dark:text-[#F3F4F6] hover:border-[#141414]/40 dark:hover:border-white/35 transition-colors cursor-pointer tabular-nums whitespace-nowrap"
            >
              {playbackRate}x
            </button>
          </div>
        </div>
      )}

      {/* Up Next / Track Queue */}
      {queue.length > 0 && (
        <div className="pt-2.5 border-t border-[#141414]/10 dark:border-white/8 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5A5651] dark:text-[#9CA3AF] tabular-nums">
              Queue ({queue.length})
            </span>
            {hasUpcoming && (
              <button
                type="button"
                onClick={clearUpcomingQueue}
                className="text-[11px] font-medium text-[#6A655F] dark:text-[#9CA3AF] hover:text-[#141414] dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                Clear
              </button>
            )}
          </div>

          <div className="max-h-[190px] overflow-y-auto space-y-0.5 pr-0.5">
            {queue.map((track, idx) => {
              const isActive = idx === currentIndex;
              return (
                <div
                  key={track.id}
                  className={`group flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-[11.5px] transition-colors ${
                    isActive
                      ? 'bg-[#141414]/8 dark:bg-white/10 text-[#141414] dark:text-[#F9FAFB] font-semibold'
                      : 'text-[#4A4641] dark:text-[#A1A7B3] hover:bg-[#141414]/5 dark:hover:bg-white/5'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => playTrackAt(idx)}
                    className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
                  >
                    <span className="w-4 shrink-0 text-[10.5px] tabular-nums opacity-70 flex items-center justify-center">
                      {isActive && isPlaying ? (
                        <Volume2 className="w-3 h-3 text-[#00A9B5]" />
                      ) : (
                        idx + 1
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate leading-tight">{track.title}</div>
                      {distinctBooksCount > 1 && (
                        <div className="text-[10px] opacity-65 truncate">
                          {track.bookTitle}
                        </div>
                      )}
                    </div>
                    <span className="text-[10.5px] opacity-65 tabular-nums shrink-0">
                      {formatAudioClock(track.durationSeconds)}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeTrackAt(idx)}
                    aria-label={`Remove ${track.title} from queue`}
                    className="p-0.5 opacity-0 group-hover:opacity-80 hover:!opacity-100 text-[#6A655F] dark:text-[#9CA3AF] cursor-pointer shrink-0 transition-opacity"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
