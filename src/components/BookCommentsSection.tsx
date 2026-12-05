import { useEffect, useState, type FormEvent } from 'react';
import { Loader2, MessageSquare, Send, Star, Trash2 } from 'lucide-react';
import {
  deleteBookComment,
  fetchBookComments,
  postBookComment,
  type BookCommentItem,
} from '../services/userApi';

interface BookCommentsSectionProps {
  bookId: string;
  bookTitle: string;
  isAuthenticated: boolean;
  onRequireAuth?: () => void;
}

function getAuthorInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'OP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatCommentTimestamp(ts: number): string {
  const diffMs = Date.now() - ts;
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year:
      new Date(ts).getFullYear() !== new Date().getFullYear()
        ? 'numeric'
        : undefined,
  });
}

export function BookCommentsSection({
  bookId,
  bookTitle,
  isAuthenticated,
  onRequireAuth,
}: BookCommentsSectionProps) {
  const [comments, setComments] = useState<BookCommentItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [draft, setDraft] = useState('');
  const [rating, setRating] = useState<number | null>(null);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    setConfirmDeleteId(null);

    fetchBookComments(bookId)
      .then((res) => {
        if (!active) return;
        setComments(res.comments || []);
        setTotalCount(res.totalCount ?? (res.comments?.length || 0));
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(
          err instanceof Error ? err.message : 'Unable to load comments.'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [bookId]);

  const trimmedLength = draft.trim().length;
  const canSubmit = !submitting && trimmedLength >= 2 && trimmedLength <= 800;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (cleaned.length < 2) {
      setSubmitError('Please write at least 2 characters.');
      return;
    }
    if (cleaned.length > 800) {
      setSubmitError('Comment must be 800 characters or fewer.');
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const created = await postBookComment(bookId, cleaned, rating);
      setComments((prev) => [created, ...prev]);
      setTotalCount((prev) => prev + 1);
      setDraft('');
      setRating(null);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Could not post comment right now.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (commentId: string) => {
    setDeletingId(commentId);
    setSubmitError(null);
    try {
      await deleteBookComment(bookId, commentId);
      setComments((prev) => prev.filter((item) => item.id !== commentId));
      setTotalCount((prev) => Math.max(0, prev - 1));
      setConfirmDeleteId(null);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Could not delete comment.'
      );
    } finally {
      setDeletingId(null);
    }
  };

  const activeStarValue = hoverRating ?? rating ?? 0;

  return (
    <section
      aria-label="Reader comments"
      className="rounded-2xl border border-[#141414]/12 dark:border-white/10 bg-[#ECE7E2]/70 dark:bg-[#15171D] p-4 sm:p-8 space-y-6"
    >
      {/* Header */}
      <div className="flex items-baseline justify-between gap-3 pb-3 border-b border-[#141414]/10 dark:border-white/8">
        <div className="flex items-center gap-2.5 min-w-0">
          <MessageSquare className="w-4 h-4 text-[#008C96] dark:text-[#29C8D3] shrink-0" />
          <h2 className="font-display font-bold text-[18px] text-[#141414] dark:text-[#F9FAFB] truncate">
            Reader Discussion
          </h2>
        </div>
        <span className="text-[12.5px] font-medium tabular-nums text-[#5A5651] dark:text-[#9CA3AF] whitespace-nowrap shrink-0">
          {totalCount === 0
            ? 'No comments yet'
            : `${totalCount} ${totalCount === 1 ? 'comment' : 'comments'}`}
        </span>
      </div>

      {/* Composer or Sign-in Callout */}
      {isAuthenticated ? (
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="rounded-xl border border-[#141414]/15 dark:border-white/12 bg-white/85 dark:bg-[#161513] focus-within:border-[#141414]/50 dark:focus-within:border-[#00A9B5] transition-colors">
            <label htmlFor={`book-comment-input-${bookId}`} className="sr-only">
              Write a comment about {bookTitle}
            </label>
            <textarea
              id={`book-comment-input-${bookId}`}
              rows={3}
              maxLength={800}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                if (submitError) setSubmitError(null);
              }}
              placeholder={`Share a note, highlight, or review for "${bookTitle}"...`}
              className="w-full resize-none bg-transparent px-4 pt-3.5 pb-2 text-[14px] leading-[1.6] text-[#141414] dark:text-[#F3F4F6] placeholder:text-[#7A746D] dark:placeholder:text-[#6B7280] focus:outline-none"
            />

            <div className="px-3.5 py-2.5 border-t border-[#141414]/8 dark:border-white/8 flex flex-wrap items-center justify-between gap-3">
              {/* Optional Rating */}
              <div className="flex items-center gap-2">
                <div
                  className="inline-flex items-center gap-0.5"
                  onMouseLeave={() => setHoverRating(null)}
                >
                  {[1, 2, 3, 4, 5].map((star) => {
                    const filled = star <= activeStarValue;
                    return (
                      <button
                        key={star}
                        type="button"
                        onMouseEnter={() => setHoverRating(star)}
                        onClick={() =>
                          setRating((prev) => (prev === star ? null : star))
                        }
                        aria-label={`Rate ${star} out of 5 stars`}
                        aria-pressed={rating === star}
                        className={`p-1 rounded transition-colors cursor-pointer ${
                          filled
                            ? 'text-[#008C96] dark:text-[#29C8D3]'
                            : 'text-[#8C867E]/65 dark:text-[#5B606B] hover:text-[#141414] dark:hover:text-[#D1D5DB]'
                        }`}
                      >
                        <Star
                          className={`w-4 h-4 ${filled ? 'fill-current' : ''}`}
                        />
                      </button>
                    );
                  })}
                </div>
                <span className="text-[12px] text-[#6A655F] dark:text-[#9CA3AF] tabular-nums">
                  {rating ? `${rating}/5 rating` : 'Optional rating'}
                </span>
              </div>

              <div className="flex items-center gap-3 ml-auto">
                {draft.length >= 600 && (
                  <span className="text-[11.5px] tabular-nums text-[#6A655F] dark:text-[#9CA3AF]">
                    {draft.length}/800
                  </span>
                )}
                <button
                  type="submit"
                  disabled={!canSubmit}
                  className="h-9 px-4 rounded-xl bg-[#141414] dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] hover:bg-[#00A9B5] dark:hover:bg-[#00A9B5] dark:hover:text-white disabled:opacity-45 disabled:hover:bg-[#141414] dark:disabled:hover:bg-[#F3F4F6] dark:disabled:hover:text-[#111318] text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
                >
                  {submitting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>{submitting ? 'Posting...' : 'Post Comment'}</span>
                </button>
              </div>
            </div>
          </div>

          {submitError && (
            <p className="text-[12.5px] font-medium text-[#B91C1C] dark:text-[#F87171]">
              {submitError}
            </p>
          )}
        </form>
      ) : (
        <div className="rounded-xl border border-[#141414]/12 dark:border-white/10 bg-white/65 dark:bg-white/[0.03] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-[13.5px] text-[#4E4A45] dark:text-[#D1D5DB]">
            Sign in to share your thoughts or leave a rating on this book.
          </p>
          {onRequireAuth && (
            <button
              type="button"
              onClick={onRequireAuth}
              className="h-9 px-4 rounded-xl bg-[#141414] dark:bg-[#F3F4F6] text-[#F5F2EE] dark:text-[#111318] hover:bg-[#00A9B5] dark:hover:bg-[#00A9B5] dark:hover:text-white text-[12.5px] font-semibold transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
            >
              Sign In to Comment
            </button>
          )}
        </div>
      )}

      {/* Comment Thread */}
      {loading ? (
        <div className="divide-y divide-[#141414]/10 dark:divide-white/8">
          {[0, 1].map((idx) => (
            <div key={idx} className="py-4 flex items-start gap-3.5 animate-pulse">
              <div className="w-9 h-9 rounded-full bg-[#141414]/10 dark:bg-white/10 shrink-0" />
              <div className="flex-1 space-y-2 pt-1">
                <div className="h-3 w-40 rounded bg-[#141414]/10 dark:bg-white/10" />
                <div className="h-3 w-full rounded bg-[#141414]/8 dark:bg-white/8" />
                <div className="h-3 w-2/3 rounded bg-[#141414]/8 dark:bg-white/8" />
              </div>
            </div>
          ))}
        </div>
      ) : loadError ? (
        <p className="text-[13px] text-[#B91C1C] dark:text-[#F87171]">
          {loadError}
        </p>
      ) : comments.length === 0 ? (
        <div className="py-6 text-center sm:text-left border-t border-[#141414]/10 dark:border-white/8">
          <p className="text-[13.5px] text-[#5A5651] dark:text-[#9CA3AF]">
            No reader comments yet. Be the first to share a note on{' '}
            <span className="font-semibold text-[#141414] dark:text-[#F3F4F6]">
              {bookTitle}
            </span>
            .
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#141414]/10 dark:divide-white/8">
          {comments.map((comment) => {
            const isConfirming = confirmDeleteId === comment.id;
            const isDeleting = deletingId === comment.id;
            return (
              <article key={comment.id} className="py-4 first:pt-1 last:pb-1">
                <div className="flex items-start gap-3.5">
                  <div
                    className={`w-9 h-9 rounded-full overflow-hidden shrink-0 flex items-center justify-center bg-[#141414] dark:bg-[#F2EFE9] ${
                      comment.authorIsPro
                        ? 'ring-2 ring-[#00A9B5]/70 ring-offset-1 ring-offset-transparent'
                        : 'border border-[#141414]/12 dark:border-white/12'
                    }`}
                  >
                    {comment.authorAvatarUrl ? (
                      <img
                        src={comment.authorAvatarUrl}
                        alt={comment.authorName}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="font-display text-[11.5px] font-black text-white dark:text-[#141414]">
                        {getAuthorInitials(comment.authorName)}
                      </span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] min-w-0">
                        <span className="font-display font-bold text-[14px] text-[#141414] dark:text-[#F9FAFB] truncate">
                          {comment.authorName}
                        </span>
                        {comment.authorIsPro && (
                          <span className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#008C96] dark:text-[#29C8D3]">
                            Pro
                          </span>
                        )}
                        {comment.authorUsername && (
                          <>
                            <span
                              aria-hidden="true"
                              className="text-[#8A847C] dark:text-[#6B7280]"
                            >
                              ·
                            </span>
                            <span className="font-mono text-[11.5px] text-[#5A5651] dark:text-[#9CA3AF]">
                              @{comment.authorUsername}
                            </span>
                          </>
                        )}
                        <span
                          aria-hidden="true"
                          className="text-[#8A847C] dark:text-[#6B7280]"
                        >
                          ·
                        </span>
                        <span className="text-[12px] text-[#6A655F] dark:text-[#9CA3AF] tabular-nums">
                          {formatCommentTimestamp(comment.createdAt)}
                        </span>
                        {comment.rating && (
                          <>
                            <span
                              aria-hidden="true"
                              className="text-[#8A847C] dark:text-[#6B7280]"
                            >
                              ·
                            </span>
                            <span className="inline-flex items-center gap-1 font-semibold text-[12px] text-[#008C96] dark:text-[#29C8D3] tabular-nums">
                              <Star className="w-3 h-3 fill-current" />
                              {comment.rating}/5
                            </span>
                          </>
                        )}
                      </div>

                      {comment.isMine && (
                        <div className="flex items-center gap-2 shrink-0">
                          {isConfirming ? (
                            <>
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => void handleDelete(comment.id)}
                                className="text-[12px] font-semibold text-[#B91C1C] dark:text-[#F87171] hover:underline cursor-pointer disabled:opacity-50"
                              >
                                {isDeleting ? 'Deleting...' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => setConfirmDeleteId(null)}
                                className="text-[12px] font-medium text-[#6A655F] dark:text-[#9CA3AF] hover:text-[#141414] dark:hover:text-white cursor-pointer"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(comment.id)}
                              aria-label="Delete your comment"
                              className="inline-flex items-center gap-1 text-[12px] font-medium text-[#6A655F] dark:text-[#9CA3AF] hover:text-[#B91C1C] dark:hover:text-[#F87171] transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <p className="mt-1.5 text-[14.5px] leading-[1.65] text-[#2B2926] dark:text-[#D1D5DB] whitespace-pre-wrap break-words max-w-[76ch]">
                      {comment.body}
                    </p>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
