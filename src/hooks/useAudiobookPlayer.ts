import { useCallback, useEffect, useRef, useState } from 'react';
import type { CatalogBook } from '../data/books';
import {
  fetchAudiobookForBook,
  type AudiobookTrack,
} from '../services/audiobookService';

const PREFS_STORAGE_KEY = 'openpages_reader_prefs_v1';
const AUDIO_UNAVAILABLE_TEXT = 'Audiobook is not available at this time.';

function loadDefaultPlaybackRate(): number {
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const val = String(parsed?.audioSpeed || '1.0x').replace('x', '');
      const num = Number(val);
      if (num === 1 || num === 1.25 || num === 1.5) return num;
    }
  } catch {
    // Ignore storage read error
  }
  return 1;
}

export interface AudiobookPlayerController {
  queue: AudiobookTrack[];
  currentIndex: number;
  currentTrack: AudiobookTrack | null;
  isPlaying: boolean;
  isLoading: boolean;
  loadingBookId: string | null;
  unavailableBookId: string | null;
  sourceLabel: string | null;
  currentTime: number;
  duration: number;
  playbackRate: number;
  errorMessage: string | null;
  playBook: (book: CatalogBook) => Promise<void>;
  enqueueBook: (book: CatalogBook) => Promise<void>;
  playTrackAt: (index: number) => void;
  togglePlayPause: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seekTo: (seconds: number) => void;
  cyclePlaybackRate: () => void;
  setPlaybackRateValue: (rate: number) => void;
  removeTrackAt: (index: number) => void;
  clearUpcomingQueue: () => void;
  stopPlayer: () => void;
}

export function useAudiobookPlayer(): AudiobookPlayerController {
  const [queue, setQueue] = useState<AudiobookTrack[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingBookId, setLoadingBookId] = useState<string | null>(null);
  const [unavailableBookId, setUnavailableBookId] = useState<string | null>(null);
  const [sourceLabel, setSourceLabel] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<number>(() =>
    loadDefaultPlaybackRate()
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const queueRef = useRef<AudiobookTrack[]>([]);
  const currentIndexRef = useRef<number>(-1);
  const playbackRateRef = useRef<number>(playbackRate);
  const isPlayingRef = useRef<boolean>(false);

  queueRef.current = queue;
  currentIndexRef.current = currentIndex;
  playbackRateRef.current = playbackRate;
  isPlayingRef.current = isPlaying;

  const currentTrack =
    currentIndex >= 0 && currentIndex < queue.length ? queue[currentIndex] : null;

  const stopAudioElement = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.onended = null;
    audio.ontimeupdate = null;
    audio.onloadedmetadata = null;
    audio.onerror = null;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }, []);

  const startTrackPlayback = useCallback(
    (track: AudiobookTrack) => {
      stopAudioElement();
      setErrorMessage(null);
      setUnavailableBookId(null);

      if (!track.streamUrl) {
        setIsPlaying(false);
        setUnavailableBookId(track.bookId);
        setErrorMessage(AUDIO_UNAVAILABLE_TEXT);
        return;
      }

      let audio = audioRef.current;
      if (!audio) {
        audio = new Audio();
        audio.preload = 'metadata';
        audioRef.current = audio;
      }

      const handleTimeUpdate = () => {
        setCurrentTime(audio?.currentTime || 0);
        if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
          setDuration(audio.duration);
        }
      };

      const handleMeta = () => {
        if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
          setDuration(audio.duration);
        }
      };

      const handleEnded = () => {
        const idx = currentIndexRef.current;
        const q = queueRef.current;
        if (idx + 1 < q.length) {
          const nextIdx = idx + 1;
          setCurrentIndex(nextIdx);
          currentIndexRef.current = nextIdx;
          setCurrentTime(0);
          setDuration(q[nextIdx].durationSeconds);
          startTrackPlayback(q[nextIdx]);
        } else {
          setIsPlaying(false);
          setCurrentTime(0);
        }
      };

      const handleError = () => {
        setIsPlaying(false);
        setUnavailableBookId(track.bookId);
        setErrorMessage(AUDIO_UNAVAILABLE_TEXT);
      };

      audio.onended = handleEnded;
      audio.ontimeupdate = handleTimeUpdate;
      audio.onloadedmetadata = handleMeta;
      audio.onerror = handleError;
      audio.src = track.streamUrl;
      audio.playbackRate = playbackRateRef.current;
      setCurrentTime(0);
      setDuration(track.durationSeconds || 0);
      setIsPlaying(true);

      void audio.play().catch(() => {
        setIsPlaying(false);
      });
    },
    [stopAudioElement]
  );

  const playBook = useCallback(
    async (book: CatalogBook) => {
      fetchAbortRef.current?.abort();
      const controller = new AbortController();
      fetchAbortRef.current = controller;

      setIsLoading(true);
      setLoadingBookId(book.id);
      setErrorMessage(null);
      setUnavailableBookId(null);

      try {
        const res = await fetchAudiobookForBook(book, controller.signal);
        if (controller.signal.aborted) return;

        if (res.tracks.length === 0) {
          setIsLoading(false);
          setLoadingBookId(null);
          setUnavailableBookId(book.id);
          setErrorMessage(res.unavailableMessage || AUDIO_UNAVAILABLE_TEXT);
          return;
        }

        setQueue(res.tracks);
        queueRef.current = res.tracks;
        setCurrentIndex(0);
        currentIndexRef.current = 0;
        setSourceLabel(res.sourceLabel);
        setIsLoading(false);
        setLoadingBookId(null);
        setUnavailableBookId(null);
        startTrackPlayback(res.tracks[0]);
      } catch {
        if (!controller.signal.aborted) {
          setIsLoading(false);
          setLoadingBookId(null);
          setUnavailableBookId(book.id);
          setErrorMessage(AUDIO_UNAVAILABLE_TEXT);
        }
      }
    },
    [startTrackPlayback]
  );

  const enqueueBook = useCallback(
    async (book: CatalogBook) => {
      if (queueRef.current.length === 0) {
        await playBook(book);
        return;
      }

      setIsLoading(true);
      setLoadingBookId(book.id);
      setErrorMessage(null);
      setUnavailableBookId(null);

      try {
        const res = await fetchAudiobookForBook(book);
        setIsLoading(false);
        setLoadingBookId(null);
        if (res.tracks.length === 0) {
          setUnavailableBookId(book.id);
          setErrorMessage(res.unavailableMessage || AUDIO_UNAVAILABLE_TEXT);
          return;
        }

        setQueue((prev) => {
          const existingIds = new Set(prev.map((t) => t.id));
          const uniqueNew = res.tracks.filter((t) => !existingIds.has(t.id));
          return uniqueNew.length > 0 ? [...prev, ...uniqueNew] : prev;
        });
      } catch {
        setIsLoading(false);
        setLoadingBookId(null);
        setUnavailableBookId(book.id);
        setErrorMessage(AUDIO_UNAVAILABLE_TEXT);
      }
    },
    [playBook]
  );

  const playTrackAt = useCallback(
    (index: number) => {
      const q = queueRef.current;
      if (index < 0 || index >= q.length) return;
      setCurrentIndex(index);
      currentIndexRef.current = index;
      startTrackPlayback(q[index]);
    },
    [startTrackPlayback]
  );

  const togglePlayPause = useCallback(() => {
    const track =
      currentIndexRef.current >= 0 ? queueRef.current[currentIndexRef.current] : null;
    if (!track) return;

    const audio = audioRef.current;
    if (!audio || !audio.src) {
      startTrackPlayback(track);
      return;
    }
    if (isPlayingRef.current) {
      audio.pause();
      setIsPlaying(false);
    } else {
      void audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }
  }, [startTrackPlayback]);

  const nextTrack = useCallback(() => {
    const nextIdx = currentIndexRef.current + 1;
    if (nextIdx < queueRef.current.length) {
      playTrackAt(nextIdx);
    }
  }, [playTrackAt]);

  const prevTrack = useCallback(() => {
    const audio = audioRef.current;
    if (currentTime > 4 && audio) {
      audio.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    const prevIdx = currentIndexRef.current - 1;
    if (prevIdx >= 0) {
      playTrackAt(prevIdx);
    }
  }, [currentTime, playTrackAt]);

  const seekTo = useCallback(
    (seconds: number) => {
      const track =
        currentIndexRef.current >= 0 ? queueRef.current[currentIndexRef.current] : null;
      if (!track || !audioRef.current) return;
      const clamped = Math.max(
        0,
        Math.min(seconds, duration || track.durationSeconds || 0)
      );
      audioRef.current.currentTime = clamped;
      setCurrentTime(clamped);
    },
    [duration]
  );

  const setPlaybackRateValue = useCallback((rate: number) => {
    const normalized = rate === 1.25 || rate === 1.5 ? rate : 1;
    setPlaybackRate(normalized);
    playbackRateRef.current = normalized;
    if (audioRef.current) {
      audioRef.current.playbackRate = normalized;
    }
  }, []);

  const cyclePlaybackRate = useCallback(() => {
    const speeds = [1, 1.25, 1.5];
    const next =
      speeds[(speeds.indexOf(playbackRateRef.current) + 1) % speeds.length];
    setPlaybackRateValue(next);
  }, [setPlaybackRateValue]);

  const removeTrackAt = useCallback(
    (index: number) => {
      setQueue((prev) => {
        if (index < 0 || index >= prev.length) return prev;
        const updated = prev.filter((_, i) => i !== index);
        if (updated.length === 0) {
          stopAudioElement();
          setCurrentIndex(-1);
          setIsPlaying(false);
          setCurrentTime(0);
          setDuration(0);
          setSourceLabel(null);
          return [];
        }

        if (index === currentIndexRef.current) {
          const nextIdx = Math.min(index, updated.length - 1);
          setCurrentIndex(nextIdx);
          currentIndexRef.current = nextIdx;
          startTrackPlayback(updated[nextIdx]);
        } else if (index < currentIndexRef.current) {
          setCurrentIndex((ci) => Math.max(0, ci - 1));
        }
        return updated;
      });
    },
    [startTrackPlayback, stopAudioElement]
  );

  const clearUpcomingQueue = useCallback(() => {
    const idx = currentIndexRef.current;
    if (idx < 0 || idx >= queueRef.current.length) return;
    setQueue([queueRef.current[idx]]);
    setCurrentIndex(0);
  }, []);

  const stopPlayer = useCallback(() => {
    fetchAbortRef.current?.abort();
    stopAudioElement();
    setQueue([]);
    setCurrentIndex(-1);
    setIsPlaying(false);
    setIsLoading(false);
    setLoadingBookId(null);
    setUnavailableBookId(null);
    setSourceLabel(null);
    setCurrentTime(0);
    setDuration(0);
    setErrorMessage(null);
  }, [stopAudioElement]);

  useEffect(() => {
    return () => {
      fetchAbortRef.current?.abort();
      stopAudioElement();
    };
  }, [stopAudioElement]);

  return {
    queue,
    currentIndex,
    currentTrack,
    isPlaying,
    isLoading,
    loadingBookId,
    unavailableBookId,
    sourceLabel,
    currentTime,
    duration,
    playbackRate,
    errorMessage,
    playBook,
    enqueueBook,
    playTrackAt,
    togglePlayPause,
    nextTrack,
    prevTrack,
    seekTo,
    cyclePlaybackRate,
    setPlaybackRateValue,
    removeTrackAt,
    clearUpcomingQueue,
    stopPlayer,
  };
}
