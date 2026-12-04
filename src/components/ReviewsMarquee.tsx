import { useMemo } from 'react';
import { ArrowDown, Star } from 'lucide-react';
import type { ReaderReview } from '../services/reviewsApi';

interface ReviewsMarqueeProps {
  reviews: ReaderReview[];
  loading: boolean;
  onScrollToForm: () => void;
}

function formatReviewDate(ts: number): string {
  try {
    return new Date(ts).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '';
  }
}

export function ReviewsMarquee({
  reviews,
  loading,
  onScrollToForm,
}: ReviewsMarqueeProps) {
  const averageRating = useMemo(() => {
    if (reviews.length === 0) return '0.0';
    const sum = reviews.reduce((acc, r) => acc + r.rating, 0);
    return (sum / reviews.length).toFixed(1);
  }, [reviews]);

  // Repeat real fetched reviews enough times per track half so the marquee loops cleanly on wide viewports
  const repeatedTrack = useMemo(() => {
    if (reviews.length === 0) return [];
    const minItemsPerHalf = 8;
    const cycles = Math.max(1, Math.ceil(minItemsPerHalf / reviews.length));
    const items: ReaderReview[] = [];
    for (let c = 0; c < cycles; c++) {
      for (const item of reviews) {
        items.push(item);
      }
    }
    return items;
  }, [reviews]);

  if (loading && reviews.length === 0) {
    return (
      <div
        id="reader-reviews-marquee"
        className="pt-7 sm:pt-8 pb-2"
      >
        <div className="h-[108px] w-full border-y border-[#B9B2AA]/80 bg-[#ECE7E2]/55 animate-pulse" />
      </div>
    );
  }

  if (reviews.length === 0) {
    return (
      <div
        id="reader-reviews-marquee"
        aria-label="Reader Reviews"
        className="pt-7 sm:pt-8"
      >
        <div className="border-y border-[#141414]/20 bg-[#ECE7E2]/70 px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13.5px] text-[#3F3C38]">
            <span className="font-display font-bold text-[#141414]">
              Reader Reviews
            </span>
            <span aria-hidden="true" className="text-[#8E887E]">
              ·
            </span>
            <span>No reviews yet. Be the first to leave one below.</span>
          </div>
          <button
            type="button"
            onClick={onScrollToForm}
            className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#141414] hover:text-[#008C96] transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
          >
            <span>Leave a Review</span>
            <ArrowDown className="w-3.5 h-3.5" strokeWidth={2.2} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      id="reader-reviews-marquee"
      aria-label="Reader Reviews Marquee"
      className="pt-7 sm:pt-8"
    >
      {/* Sleek Editorial Metadata Header */}
      <div className="pb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-[#4E4A45] tabular-nums">
          <span className="font-display font-bold text-[14px] text-[#141414]">
            Reader Reviews
          </span>
          <span aria-hidden="true" className="text-[#8E887E]">
            ·
          </span>
          <span className="inline-flex items-center gap-1 font-semibold text-[#141414]">
            <Star className="w-3.5 h-3.5 fill-[#D97706] text-[#D97706]" />
            {averageRating}
          </span>
          <span aria-hidden="true" className="text-[#8E887E]">
            ·
          </span>
          <span>
            {reviews.length} {reviews.length === 1 ? 'review' : 'reviews'}
          </span>
        </div>

        <button
          type="button"
          onClick={onScrollToForm}
          className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#141414] hover:text-[#008C96] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>Write a Review</span>
          <ArrowDown className="w-3.5 h-3.5" strokeWidth={2.2} />
        </button>
      </div>

      {/* Continuous Seamless Editorial Reviews Marquee */}
      <div className="group/reviews relative w-full overflow-hidden border-y border-[#141414]/20 bg-[#ECE7E2]/75 py-4">
        {/* Soft Side Scrims */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-10 sm:w-16 z-10 bg-gradient-to-r from-[#DFD9D3] to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-10 sm:w-16 z-10 bg-gradient-to-l from-[#DFD9D3] to-transparent"
        />

        <div className="animate-reviews-marquee flex items-stretch w-max">
          {[0, 1].map((trackIdx) => (
            <div
              key={trackIdx}
              aria-hidden={trackIdx === 1}
              className="flex items-stretch gap-4 pr-4 shrink-0"
            >
              {repeatedTrack.map((review, itemIdx) => (
                <article
                  key={`${trackIdx}-${review.id}-${itemIdx}`}
                  className="w-[290px] sm:w-[340px] shrink-0 bg-[#F5F2EE] border border-[#141414]/15 px-5 py-4 flex flex-col justify-between gap-3"
                >
                  <div>
                    {/* Star Icons Row */}
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className="flex items-center gap-0.5"
                        aria-label={`Rated ${review.rating} out of 5 stars`}
                      >
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Star
                            key={star}
                            className={`w-3.5 h-3.5 ${
                              star <= review.rating
                                ? 'fill-[#D97706] text-[#D97706]'
                                : 'fill-transparent text-[#C5BEB6]'
                            }`}
                            strokeWidth={2}
                          />
                        ))}
                      </div>
                      <span className="font-mono text-[11.5px] font-semibold text-[#5E5A54] tabular-nums">
                        {review.rating}.0
                      </span>
                    </div>

                    {/* Comment strictly enclosed in quotation marks "" */}
                    <p className="mt-2.5 text-[14px] leading-[1.52] text-[#141414] line-clamp-3">
                      &ldquo;{review.comment}&rdquo;
                    </p>
                  </div>

                  {/* Clean Unboxed Attribution */}
                  <div className="pt-2 border-t border-[#141414]/10 flex items-center justify-between gap-2 text-[12px] text-[#5A5651]">
                    <span className="font-display font-bold text-[#141414] truncate">
                      — {review.name}
                    </span>
                    <span className="shrink-0 tabular-nums text-[#756F67]">
                      {formatReviewDate(review.createdAt)}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
