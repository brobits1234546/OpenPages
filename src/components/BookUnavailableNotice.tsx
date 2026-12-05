import { useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import {
  BookOpen,
  BookX,
  Check,
  Compass,
  Copy,
  Mail,
  Search,
} from 'lucide-react';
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

const GPU_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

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
  const [emailCopied, setEmailCopied] = useState(false);

  const mailSubject = encodeURIComponent(
    `Book Request / Issue: ${bookTitle}`
  );
  const mailBody = encodeURIComponent(
    `Hi OpenPages team,\n\nI tried opening "${bookTitle}" by ${bookAuthor} in Reader and EPUB mode, and it is currently unavailable.\n\nIssue or request details:\n`
  );
  const supportMailHref = `mailto:${OPENPAGES_SUPPORT_EMAIL}?subject=${mailSubject}&body=${mailBody}`;

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(OPENPAGES_SUPPORT_EMAIL);
      setEmailCopied(true);
      window.setTimeout(() => setEmailCopied(false), 2200);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <div className="flex-1 overflow-y-auto flex flex-col items-center justify-center px-4 sm:px-6 py-8 sm:py-14">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: GPU_EASE }}
        className={`w-full max-w-[580px] rounded-2xl border p-6 sm:p-8 space-y-6 transform-gpu ${styles.sheet}`}
      >
        {/* Editorial Header */}
        <div className="space-y-3">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-full bg-[#00A9B5]/12 text-[#00A9B5] flex items-center justify-center shrink-0 mt-0.5">
              <BookX className="w-5 h-5" strokeWidth={1.9} />
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <h2
                className={`font-display font-bold text-[20px] sm:text-[23px] tracking-[-0.02em] leading-[1.2] [text-wrap:balance] ${styles.heading}`}
              >
                {bothModesUnavailable
                  ? 'Sorry, this book is unavailable right now'
                  : 'Sorry, no EPUB file matched'}
              </h2>
              <p
                className={`text-[13px] leading-[1.45] truncate ${styles.muted}`}
                title={`${bookTitle} by ${bookAuthor}`}
              >
                <span className={`font-medium ${styles.heading}`}>
                  {bookTitle}
                </span>
                <span aria-hidden="true" className="mx-1.5">
                  ·
                </span>
                <span>{bookAuthor}</span>
              </p>
            </div>
          </div>

          <p className={`text-[14px] leading-[1.65] ${styles.muted}`}>
            {bothModesUnavailable
              ? "We couldn't find a readable copy of this edition in Standard Reader or EPUB mode yet. We're expanding our library editions, and this will be fixed in the future — please find other books to read in the meantime."
              : "We couldn't locate a matching EPUB file for this title right now. This will be fixed in the future — you can switch back to Standard Reader or explore other books."}
          </p>
        </div>

        {/* Action Controls (Clean Wrapping Row — Zero Overflow) */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onFindOtherBooks}
            className={`h-10 sm:h-11 px-4 sm:px-5 rounded-xl border text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 transition-opacity hover:opacity-90 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00A9B5] ${styles.buttonActive}`}
          >
            <Compass className="w-4 h-4 shrink-0" />
            <span>Find Other Books</span>
          </button>

          {alternateActionLabel && onAlternateAction && (
            <button
              type="button"
              onClick={onAlternateAction}
              className={`h-10 sm:h-11 px-4 rounded-xl border text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00A9B5] ${styles.button}`}
            >
              <BookOpen className="w-4 h-4 shrink-0 opacity-80" />
              <span>{alternateActionLabel}</span>
            </button>
          )}

          <a
            href={supportMailHref}
            className={`h-10 sm:h-11 px-4 rounded-xl border text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00A9B5] ${styles.button}`}
          >
            <Mail className="w-4 h-4 text-[#00A9B5] shrink-0" />
            <span>Send Free Email</span>
          </a>
        </div>

        {/* Hairline Divider & Support Contact */}
        <div
          className={`pt-4 border-t ${styles.border} flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[12.5px] leading-[1.55] ${styles.muted}`}
        >
          <span>
            Any issues? Reach us free at{' '}
            <a
              href={supportMailHref}
              className={`font-semibold underline underline-offset-4 hover:text-[#00A9B5] transition-colors ${styles.heading}`}
            >
              {OPENPAGES_SUPPORT_EMAIL}
            </a>
          </span>

          <button
            type="button"
            onClick={() => void handleCopyEmail()}
            className={`inline-flex items-center gap-1.5 font-semibold self-start sm:self-auto hover:text-[#00A9B5] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${styles.heading}`}
          >
            {emailCopied ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#00A9B5]" />
                <span className="text-[#00A9B5]">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 opacity-75" />
                <span>Copy email</span>
              </>
            )}
          </button>
        </div>

        {/* Optional Alternate Title / Author Lookup */}
        {onManualLookup && onCustomQueryChange && (
          <div className={`pt-4 border-t space-y-2.5 ${styles.border}`}>
            {!searchExpanded ? (
              <button
                type="button"
                onClick={() => setSearchExpanded(true)}
                className={`text-[12.5px] font-semibold inline-flex items-center gap-1.5 hover:text-[#00A9B5] transition-colors cursor-pointer ${styles.muted}`}
              >
                <Search className="w-3.5 h-3.5 shrink-0" />
                <span>Try searching an alternate title or author spelling</span>
              </button>
            ) : (
              <form onSubmit={onManualLookup} className="flex items-center gap-2">
                <div
                  className={`flex-1 min-w-0 flex items-center rounded-xl border px-3.5 h-10 focus-within:border-[#00A9B5] focus-within:ring-2 focus-within:ring-[#00A9B5]/15 transition-all ${styles.panel}`}
                >
                  <Search className={`w-4 h-4 mr-2 shrink-0 ${styles.muted}`} />
                  <input
                    type="text"
                    autoFocus
                    value={customQuery}
                    onChange={(e) => onCustomQueryChange(e.target.value)}
                    placeholder="Alternate book title or author..."
                    aria-label="Search alternate edition"
                    className={`w-full min-w-0 bg-transparent text-[15px] sm:text-[13.5px] focus:outline-none ${styles.heading} placeholder:opacity-55`}
                  />
                  {isSearching && <SearchingDots size="sm" className="ml-1.5" />}
                </div>
                <button
                  type="submit"
                  disabled={isSearching}
                  className={`h-10 px-4 rounded-xl border text-[13px] font-semibold hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer whitespace-nowrap shrink-0 ${styles.buttonActive}`}
                >
                  Find
                </button>
              </form>
            )}
          </div>
        )}
      </motion.div>
    </div>
  );
}
