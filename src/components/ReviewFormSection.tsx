import { useMemo, useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { Check, Loader2, Star } from 'lucide-react';
import { submitReaderReview, type ReaderReview } from '../services/reviewsApi';

interface ReviewFormSectionProps {
  reviews: ReaderReview[];
  onReviewSubmitted: (review: ReaderReview) => void;
}

const RATING_LABELS: Record<number, string> = {
  1: 'Poor',
  2: 'Fair',
  3: 'Good',
  4: 'Great',
  5: 'Excellent',
};

export function ReviewFormSection({
  reviews,
  onReviewSubmitted,
}: ReviewFormSectionProps) {
  const [name, setName] = useState('');
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const activeStarValue = hoverRating ?? rating;

  const averageRating = useMemo(() => {
    if (reviews.length === 0) return null;
    const sum = reviews.reduce((acc, r) => acc + r.rating, 0);
    return (sum / reviews.length).toFixed(1);
  }, [reviews]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitted(false);

    const cleanName = name.trim();
    const cleanComment = comment.trim();

    if (cleanName.length < 2) {
      setErrorMsg('Please enter your name (at least 2 characters).');
      return;
    }
    if (cleanComment.length < 3) {
      setErrorMsg('Please write a short comment before submitting.');
      return;
    }

    setSubmitting(true);
    try {
      const saved = await submitReaderReview({
        name: cleanName,
        rating,
        comment: cleanComment,
      });
      onReviewSubmitted(saved);
      setSubmitted(true);
      setName('');
      setComment('');
      setRating(5);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not submit your review right now.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      id="reader-review-form"
      aria-label="Leave a Reader Review"
      className="relative w-full px-4 sm:px-10 lg:px-14 pb-8 lg:pb-10"
    >
      <div className="border-t-[1.5px] border-b-[1.5px] border-[#181716] py-10 sm:py-14 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 sm:gap-12 items-start">
        {/* Left Editorial Intro */}
        <div className="lg:col-span-5 space-y-4 sm:space-y-5">
          <h2 className="font-display font-black uppercase tracking-[-0.03em] leading-[0.98] text-[clamp(1.75rem,6vw,2.9rem)] text-[#141414] text-balance">
            LEAVE A REVIEW
          </h2>
          <p className="text-[14.5px] sm:text-[15.5px] leading-[1.6] text-[#3B3835] max-w-[420px]">
            Share your experience reading on OpenPages.
          </p>

          {averageRating !== null && (
            <div className="pt-4 border-t border-[#B9B2AA]/80 flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px] text-[#4E4A45] tabular-nums">
              <span className="inline-flex items-center gap-1.5 font-display font-bold text-[#141414]">
                <Star className="w-4 h-4 fill-[#D97706] text-[#D97706]" />
                {averageRating} / 5.0
              </span>
              <span aria-hidden="true" className="text-[#8E887E]">
                ·
              </span>
              <span>
                {reviews.length} {reviews.length === 1 ? 'review' : 'reviews'}
              </span>
            </div>
          )}
        </div>

        {/* Right Review Form */}
        <div className="lg:col-span-7">
          <div className="bg-[#F5F2EE] border-[1.5px] border-[#141414] p-5 sm:p-8">
            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Name + Icon Rating Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label
                    htmlFor="review-author-name"
                    className="block text-[12.5px] font-semibold text-[#3F3C38] mb-1.5"
                  >
                    Name
                  </label>
                  <input
                    id="review-author-name"
                    type="text"
                    required
                    maxLength={60}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name"
                    className="w-full h-[46px] bg-white px-3.5 text-[14.5px] text-[#141414] placeholder:text-[#8E8983] border border-[#141414]/20 focus:border-[#141414] focus:outline-none transition-colors"
                  />
                </div>

                <div>
                  <span className="block text-[12.5px] font-semibold text-[#3F3C38] mb-1.5">
                    Rating
                  </span>
                  <div
                    role="radiogroup"
                    aria-label="Star rating"
                    onMouseLeave={() => setHoverRating(null)}
                    className="h-[46px] bg-white border border-[#141414]/20 px-3.5 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((starValue) => {
                        const filled = starValue <= activeStarValue;
                        return (
                          <button
                            key={starValue}
                            type="button"
                            role="radio"
                            aria-checked={rating === starValue}
                            aria-label={`Rate ${starValue} out of 5 stars`}
                            onMouseEnter={() => setHoverRating(starValue)}
                            onClick={() => setRating(starValue)}
                            className="p-1 -m-0.5 cursor-pointer transition-transform hover:scale-110 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141414]"
                          >
                            <Star
                              className={`w-5 h-5 transition-colors ${
                                filled
                                  ? 'fill-[#D97706] text-[#D97706]'
                                  : 'fill-transparent text-[#BDB6AE]'
                              }`}
                              strokeWidth={2}
                            />
                          </button>
                        );
                      })}
                    </div>

                    <span className="text-[12.5px] font-semibold text-[#4E4A45] tabular-nums whitespace-nowrap">
                      {activeStarValue}/5 · {RATING_LABELS[activeStarValue]}
                    </span>
                  </div>
                </div>
              </div>

              {/* Comment Field */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="review-comment"
                    className="text-[12.5px] font-semibold text-[#3F3C38]"
                  >
                    Comments
                  </label>
                  <span className="font-mono text-[11.5px] text-[#756F67] tabular-nums">
                    {comment.length} / 280
                  </span>
                </div>
                <textarea
                  id="review-comment"
                  required
                  rows={3}
                  maxLength={280}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Write your comments..."
                  className="w-full p-3.5 bg-white text-[14.5px] leading-[1.55] text-[#141414] placeholder:text-[#8E8983] border border-[#141414]/20 focus:border-[#141414] focus:outline-none transition-colors resize-none"
                />
              </div>

              {/* Feedback States */}
              {errorMsg && (
                <p className="text-[13px] font-semibold text-[#B91C1C]">
                  {errorMsg}
                </p>
              )}

              {submitted && !errorMsg && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="bg-white border border-[#141414]/20 px-4 py-3 flex items-center gap-2.5 text-[13.5px] font-semibold text-[#141414]"
                >
                  <span className="w-5 h-5 bg-[#00A9B5] text-white inline-flex items-center justify-center shrink-0">
                    <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                  </span>
                  <span>Thanks for reviewing our project.</span>
                </motion.div>
              )}

              {/* Submit Button */}
              <div className="flex items-center justify-end pt-1">
                <motion.button
                  type="submit"
                  disabled={submitting}
                  whileTap={{ scale: 0.98 }}
                  className="h-[48px] px-7 bg-[#141414] text-[#F5F2EE] hover:bg-[#00A9B5] text-[14px] font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{submitting ? 'Submitting...' : 'Submit Review'}</span>
                </motion.button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
}
