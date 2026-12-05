import { useState, type FormEvent } from 'react';
import { BookOpenCheck, Compass, Mail, Search } from 'lucide-react';
import { SearchingDots } from './SearchingDots';

export const OPENPAGES_SUPPORT_EMAIL = 'openpagesnetwork.team@gmail.com';

export interface UnavailableNoticeStyles {
  panel: string;
  sheet: string;
  border: string;
  heading: string;
  muted: string;
  button: string;
  buttonActive: string;
}

interface BookUnavailableNoticeProps {
  bookTitle: string;
  bookAuthor: string;
  styles: UnavailableNoticeStyles;
  bothModesUnavailable?: boolean;
  customQuery?: string;
  onCustomQueryChange?: (value: string) => void;
  onManualLookup?: (e: FormEvent) => void;
  isSearching?: boolean;
  onFindOtherBooks: () => void;
  alternateActionLabel?: string;
  onAlternateAction?: () => void;
}

export function BookUnavailableNotice({
  bookTitle,
  bookAuthor,
  styles,
  bothModesUnavailable = true,
  customQuery = '',
  onCustomQueryChange,
  onManualLookup,
  isSearching = false,
  onFindOtherBooks,
  alternateActionLabel,
  onAlternateAction,
}: BookUnavailableNoticeProps) {
  const [searchExpanded, setSearchExpanded] = useState(false);

  const mailSubject = encodeURIComponent(
    `Book Request / Issue: ${bookTitle}`
  );
  const mailBody = encodeURIComponent(
    `Hi OpenPages team,\n\nI tried opening "${bookTitle}" by ${bookAuthor} in Reader and EPUB mode, and it is currently unavailable.\n\nIssue or request details:\n`
  );
  const supportMailHref = `mailto:${OPENPAGES_SUPPORT_EMAIL}?subject=${mailSubject}&body=${mailBody}`;

  return (
    <div className="flex-1 overflow-y-auto flex flex-col items-center justify-center px-4 sm:px-6 py-10 sm:py-16">
      <div
        className={`w-full max-w-[540px] rounded-2xl border p-6 sm:p-8 space-y-6 ${styles.sheet}`}
      >
        <div className="flex items-start gap-4">
          <div
            className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${styles.panel}`}
          >
            <BookOpenCheck className="w-5 h-5 text-[#00A9B5]" strokeWidth={1.9} />
          </div>

          <div className="space-y-1.5 min-w-0 text-left">
            <h2
              className={`font-display font-bold text-[20px] sm:text-[22px] tracking-[-0.02em] leading-snug ${styles.heading}`}
            >
              {bothModesUnavailable
                ? 'Sorry, this book is unavailable right now'
                : 'Sorry, no EPUB file matched'}
            </h2>
            <p className={`text-[14px] leading-[1.6] ${styles.muted}`}>
              {bothModesUnavailable ? (
                <>
                  We couldn&apos;t find a readable copy of{' '}
                  <span className={`font-semibold ${styles.heading}`}>
                    {bookTitle}
                  </span>{' '}
                  in either Reader or EPUB mode. We&apos;re working on expanding
                  our catalog and this will be fixed in the future.
                </>
              ) : (
                <>
                  We couldn&apos;t load an EPUB edition for{' '}
                  <span className={`font-semibold ${styles.heading}`}>
                    {bookTitle}
                  </span>{' '}
                  right now. This will be fixed in the future — you can switch
                  back to Standard Reader or explore other titles.
                </>
              )}
            </p>
          </div>
        </div>

        <p
          className={`text-[13.5px] leading-[1.55] pt-4 border-t ${styles.border} ${styles.muted}`}
        >
          Please explore and find other books in our library while we add more
          editions. Having any issues or want to request this title? Send us a
          free email anytime at{' '}
          <a
            href={supportMailHref}
            className={`font-semibold underline underline-offset-4 hover:text-[#00A9B5] transition-colors ${styles.heading}`}
          >
            {OPENPAGES_SUPPORT_EMAIL}
          </a>
          .
        </p>

        {/* Primary & Secondary Action Row */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <button
            type="button"
            onClick={onFindOtherBooks}
            className={`h-11 px-5 rounded-xl border text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 transition-opacity hover:opacity-90 cursor-pointer whitespace-nowrap shrink-0 ${styles.buttonActive}`}
          >
            <Compass className="w-4 h-4" />
            <span>Find Other Books</span>
          </button>

          <a
            href={supportMailHref}
            className={`h-11 px-4.5 rounded-xl border text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${styles.button}`}
          >
            <Mail className="w-4 h-4 text-[#00A9B5]" />
            <span>Send Free Email</span>
          </a>

          {alternateActionLabel && onAlternateAction && (
            <button
              type="button"
              onClick={onAlternateAction}
              className={`h-11 px-4 rounded-xl border text-[13px] font-semibold inline-flex items-center justify-center transition-colors cursor-pointer whitespace-nowrap shrink-0 ${styles.button}`}
            >
              {alternateActionLabel}
            </button>
          )}
        </div>

        {/* Optional Manual Alternate Title Search */}
        {onManualLookup && onCustomQueryChange && (
          <div className={`pt-4 border-t space-y-2.5 ${styles.border}`}>
            {!searchExpanded ? (
              <button
                type="button"
                onClick={() => setSearchExpanded(true)}
                className={`text-[12.5px] font-semibold inline-flex items-center gap-1.5 hover:text-[#00A9B5] transition-colors cursor-pointer ${styles.muted}`}
              >
                <Search className="w-3.5 h-3.5" />
                <span>Try searching an alternate title or author spelling</span>
              </button>
            ) : (
              <form onSubmit={onManualLookup} className="flex gap-2">
                <div className="flex-1 flex items-center rounded-xl bg-white text-[#141414] border border-[#141414]/15 focus-within:border-[#008C96] focus-within:ring-2 focus-within:ring-[#00A9B5]/15 px-3.5 h-10 transition-all">
                  <Search className="w-4 h-4 mr-2 shrink-0 text-[#5C5751]" />
                  <input
                    type="text"
                    value={customQuery}
                    onChange={(e) => onCustomQueryChange(e.target.value)}
                    placeholder="Enter alternate book title or author..."
                    aria-label="Search alternate edition"
                    className="w-full min-w-0 bg-transparent text-[15px] sm:text-[13.5px] focus:outline-none"
                  />
                  {isSearching && <SearchingDots size="sm" className="ml-1.5" />}
                </div>
                <button
                  type="submit"
                  disabled={isSearching}
                  className="h-10 px-4 rounded-xl bg-[#141414] text-[#F5F2EE] text-[13px] font-semibold hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer shrink-0"
                >
                  Find
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
