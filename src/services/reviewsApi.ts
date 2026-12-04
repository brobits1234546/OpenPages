export interface ReaderReview {
  id: string;
  name: string;
  rating: number;
  comment: string;
  createdAt: number;
}

export async function fetchReaderReviews(
  signal?: AbortSignal
): Promise<ReaderReview[]> {
  const res = await fetch('/api/reviews', {
    method: 'GET',
    credentials: 'include',
    headers: { Accept: 'application/json' },
    signal,
  });
  if (!res.ok) {
    throw new Error('Could not load reader reviews.');
  }
  const data = (await res.json()) as { reviews?: ReaderReview[] };
  return Array.isArray(data.reviews) ? data.reviews : [];
}

export async function submitReaderReview(payload: {
  name: string;
  rating: number;
  comment: string;
}): Promise<ReaderReview> {
  const res = await fetch('/api/reviews', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = (await res.json().catch(() => ({}))) as {
    review?: ReaderReview;
    error?: string;
  };

  if (!res.ok || !data.review) {
    throw new Error(data.error || 'Could not submit your review.');
  }

  return data.review;
}

export interface PlatformStats {
  totalReaders: number;
  totalBooksFinished: number;
  totalBooksDownloaded: number;
}

export async function fetchPlatformStats(
  signal?: AbortSignal
): Promise<PlatformStats> {
  const res = await fetch('/api/stats', {
    method: 'GET',
    credentials: 'include',
    headers: { Accept: 'application/json' },
    signal,
  });
  if (!res.ok) {
    throw new Error('Could not load platform stats.');
  }
  const data = (await res.json()) as Partial<PlatformStats>;
  return {
    totalReaders: Math.max(0, Number(data.totalReaders ?? 0)),
    totalBooksFinished: Math.max(0, Number(data.totalBooksFinished ?? 0)),
    totalBooksDownloaded: Math.max(0, Number(data.totalBooksDownloaded ?? 0)),
  };
}

