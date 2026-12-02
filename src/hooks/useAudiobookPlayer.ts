import { useCallback, useEffect, useRef, useState } from 'react';
import type { CatalogBook } from '../data/books';
import {
  fetchAudiobookForBook,
  type AudiobookTrack,
} from '../services/audiobookService';

const PREFS_STORAGE_KEY = 'openpages_reader_prefs_v1';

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

function splitSpeechChunks(text: string): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const sentences = cleaned.match(/[^.!?]+[.!?]*\s*/g) ?? [cleaned];
  const chunks: string[] = [];
  let current = '';

  for (const sentence of sentences) {
    const s = sentence.trim();
    if (!s) continue;
    if ((current + ' ' + s).trim().length > 220 && current.length > 0) {
      chunks.push(current.trim());
      current = s;
    } else {
      current = (current + ' ' + s).trim();
    }
  }
  if (current.trim()) {
    chunks.push(current.trim());
  }
  return chunks;
}

export interface AudiobookPlayerController {
  queue: AudiobookTrack[];
  currentIndex: number;
  currentTrack: AudiobookTrack | null;
  isPlaying: boolean;
  isLoading: boolean;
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

  // SpeechSynthesis chunk tracking
  const ttsChunksRef = useRef<string[]>([]);
  const ttsChunkIdxRef = useRef<number>(0);
  const ttsSessionIdRef = useRef<number>(0);
  const ttsTimerRef = useRef<number | null>(null);

  queueRef.current = queue;
  currentIndexRef.current = currentIndex;
  playbackRateRef.current = playbackRate;
  isPlayingRef.current = isPlaying;

  const currentTrack =
    currentIndex >= 0 && currentIndex < queue.length ? queue[currentIndex] : null;

  const stopTts = useCallback(() => {
    ttsSessionIdRef.current += 1;
    if (ttsTimerRef.current !== null) {
      window.clearInterval(ttsTimerRef.current);
      ttsTimerRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser speech cancel error
      }
    }
  }, []);

  const stopAudioElement = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }, []);

  const startTrackPlayback = useCallback(
    (track: AudiobookTrack, startChunkRatio = 0) => {
      stopTts();
      stopAudioElement();
      setErrorMessage(null);

      if (track.sourceType === 'mp3' && track.streamUrl) {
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
          setErrorMessage('Audio track unavailable. Try another track in the queue.');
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
        return;
      }

      // TTS Read-Aloud mode
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setIsPlaying(false);
        setErrorMessage('Audio playback is not supported in this browser.');
        return;
      }

      const chunks = splitSpeechChunks(track.ttsText || `${track.title}.`);
      ttsChunksRef.current = chunks;
      const startIdx = Math.min(
        Math.max(0, Math.floor(startChunkRatio * chunks.length)),
        Math.max(0, chunks.length - 1)
      );
      ttsChunkIdxRef.current = startIdx;

      const totalDur = track.durationSeconds || Math.max(20, chunks.length * 10);
      setDuration(totalDur);
      setCurrentTime(Math.round((startIdx / Math.max(1, chunks.length)) * totalDur));
      setIsPlaying(true);

      const sessionId = ++ttsSessionIdRef.current;

      ttsTimerRef.current = window.setInterval(() => {
        if (ttsSessionIdRef.current !== sessionId) return;
        setCurrentTime((prev) => {
          const next = prev + 0.5 * playbackRateRef.current;
          return next >= totalDur ? totalDur : next;
        });
      }, 500);

      const speakChunk = (chunkIdx: number) => {
        if (ttsSessionIdRef.current !== sessionId) return;
        if (chunkIdx >= chunks.length) {
          stopTts();
          const idx = currentIndexRef.current;
          const q = queueRef.current;
          if (idx + 1 < q.length) {
            const nextIdx = idx + 1;
            setCurrentIndex(nextIdx);
            setCurrentTime(0);
            setDuration(q[nextIdx].durationSeconds);
            startTrackPlayback(q[nextIdx]);
          } else {
            setIsPlaying(false);
            setCurrentTime(0);
          }
          return;
        }

        ttsChunkIdxRef.current = chunkIdx;
        const utter = new SpeechSynthesisUtterance(chunks[chunkIdx]);
        utter.rate = playbackRateRef.current;
        utter.onend = () => {
          if (ttsSessionIdRef.current !== sessionId) return;
          speakChunk(chunkIdx + 1);
        };
        utter.onerror = () => {
          if (ttsSessionIdRef.current !== sessionId) return;
          speakChunk(chunkIdx + 1);
        };
        window.speechSynthesis.speak(utter);
      };

      speakChunk(startIdx);
    },
    [stopAudioElement, stopTts]
  );

  const playBook = useCallback(
    async (book: CatalogBook) => {
      fetchAbortRef.current?.abort();
      const controller = new AbortController();
      fetchAbortRef.current = controller;

      setIsLoading(true);
      setErrorMessage(null);

      try {
        const res = await fetchAudiobookForBook(book, controller.signal);
        if (controller.signal.aborted) return;

        if (res.tracks.length === 0) {
          setIsLoading(false);
          setErrorMessage('No audio tracks could be loaded for this title.');
          return;
        }

        setQueue(res.tracks);
        queueRef.current = res.tracks;
        setCurrentIndex(0);
        currentIndexRef.current = 0;
        setSourceLabel(res.sourceLabel);
        setIsLoading(false);
        startTrackPlayback(res.tracks[0]);
      } catch {
        if (!controller.signal.aborted) {
          setIsLoading(false);
          setErrorMessage('Unable to fetch audiobook right now.');
        }
      }
    },
    [startTrackPlayback]
  );

  const enqueueBook = useCallback(
    async (book: CatalogBook) => {
      // If nothing is currently playing/loaded, just play immediately
      if (queueRef.current.length === 0) {
        await playBook(book);
        return;
      }

      try {
        const res = await fetchAudiobookForBook(book);
        if (res.tracks.length === 0) return;

        setQueue((prev) => {
          const existingIds = new Set(prev.map((t) => t.id));
          const uniqueNew = res.tracks.filter((t) => !existingIds.has(t.id));
          return uniqueNew.length > 0 ? [...prev, ...uniqueNew] : prev;
        });
      } catch {
        // Ignore enqueue failure silently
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

    if (track.sourceType === 'mp3') {
      const audio = audioRef.current;
      if (!audio) {
        startTrackPlayback(track);
        return;
      }
      if (isPlayingRef.current) {
        audio.pause();
        setIsPlaying(false);
      } else {
        void audio.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
      }
      return;
    }

    // TTS toggle
    if (isPlayingRef.current) {
      stopTts();
      setIsPlaying(false);
    } else {
      const ratio =
        ttsChunksRef.current.length > 0
          ? ttsChunkIdxRef.current / ttsChunksRef.current.length
          : 0;
      startTrackPlayback(track, ratio);
    }
  }, [startTrackPlayback, stopTts]);

  const nextTrack = useCallback(() => {
    const nextIdx = currentIndexRef.current + 1;
    if (nextIdx < queueRef.current.length) {
      playTrackAt(nextIdx);
    }
  }, [playTrackAt]);

  const prevTrack = useCallback(() => {
    const audio = audioRef.current;
    if (currentTime > 4 && audio && currentTrack?.sourceType === 'mp3') {
      audio.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    const prevIdx = currentIndexRef.current - 1;
    if (prevIdx >= 0) {
      playTrackAt(prevIdx);
    }
  }, [currentTime, currentTrack?.sourceType, playTrackAt]);

  const seekTo = useCallback(
    (seconds: number) => {
      const track =
        currentIndexRef.current >= 0 ? queueRef.current[currentIndexRef.current] : null;
      if (!track) return;
      const clamped = Math.max(0, Math.min(seconds, duration || track.durationSeconds || 0));

      if (track.sourceType === 'mp3' && audioRef.current) {
        audioRef.current.currentTime = clamped;
        setCurrentTime(clamped);
        return;
      }

      if (track.sourceType === 'tts') {
        const totalDur = duration || track.durationSeconds || 1;
        const ratio = clamped / totalDur;
        if (isPlayingRef.current) {
          startTrackPlayback(track, ratio);
        } else {
          const chunks = splitSpeechChunks(track.ttsText || '');
          ttsChunksRef.current = chunks;
          ttsChunkIdxRef.current = Math.min(
            Math.max(0, Math.floor(ratio * chunks.length)),
            Math.max(0, chunks.length - 1)
          );
          setCurrentTime(clamped);
        }
      }
    },
    [duration, startTrackPlayback]
  );

  const setPlaybackRateValue = useCallback(
    (rate: number) => {
      const normalized = rate === 1.25 || rate === 1.5 ? rate : 1;
      setPlaybackRate(normalized);
      playbackRateRef.current = normalized;
      if (audioRef.current) {
        audioRef.current.playbackRate = normalized;
      }
      const track =
        currentIndexRef.current >= 0 ? queueRef.current[currentIndexRef.current] : null;
      if (track?.sourceType === 'tts' && isPlayingRef.current) {
        const ratio =
          ttsChunksRef.current.length > 0
            ? ttsChunkIdxRef.current / ttsChunksRef.current.length
            : 0;
        startTrackPlayback(track, ratio);
      }
    },
    [startTrackPlayback]
  );

  const cyclePlaybackRate = useCallback(() => {
    const speeds = [1, 1.25, 1.5];
    const next = speeds[(speeds.indexOf(playbackRateRef.current) + 1) % speeds.length];
    setPlaybackRateValue(next);
  }, [setPlaybackRateValue]);

  const removeTrackAt = useCallback(
    (index: number) => {
      setQueue((prev) => {
        if (index < 0 || index >= prev.length) return prev;
        const updated = prev.filter((_, i) => i !== index);
        if (updated.length === 0) {
          stopTts();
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
    [startTrackPlayback, stopAudioElement, stopTts]
  );

  const clearUpcomingQueue = useCallback(() => {
    const idx = currentIndexRef.current;
    if (idx < 0 || idx >= queueRef.current.length) return;
    setQueue([queueRef.current[idx]]);
    setCurrentIndex(0);
  }, []);

  const stopPlayer = useCallback(() => {
    fetchAbortRef.current?.abort();
    stopTts();
    stopAudioElement();
    setQueue([]);
    setCurrentIndex(-1);
    setIsPlaying(false);
    setIsLoading(false);
    setSourceLabel(null);
    setCurrentTime(0);
    setDuration(0);
    setErrorMessage(null);
  }, [stopAudioElement, stopTts]);

  useEffect(() => {
    return () => {
      fetchAbortRef.current?.abort();
      stopTts();
      stopAudioElement();
    };
  }, [stopAudioElement, stopTts]);

  return {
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
