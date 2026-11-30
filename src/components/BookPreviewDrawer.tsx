import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpRight, Bookmark, BookOpen, Headphones, X } from 'lucide-react';
import type { CatalogBook, PageRoute } from '../data/books';
import { fetchBookMetadata } from '../services/booksApi';
import { BookCoverArt } from './BookCoverArt';

interface BookPreviewDrawerProps {
  book: CatalogBook | null;
  isSaved: boolean;
  isSignedIn: boolean;
  onClose: () => void;
  onToggleSave: () => void;
  onNavigate: (route: PageRoute) => void;
}

export function BookPreviewDrawer({
  book,
  isSaved,
  isSignedIn,
  onClose,
  onToggleSave,
  onNavigate,
}: BookPreviewDrawerProps) {
  const [selectedFormat, setSelectedFormat] = useState<'eBook' | 'Audiobook'>('eBook');
  const [readingStarted, setReadingStarted] = useState(false);
  const [liveMetadata, setLiveMetadata] = useState<Partial<CatalogBook>>({});

  useEffect(() => {
    if (!book) {
      setLiveMetadata({});
      return;
    }

    const controller = new AbortController();
    setLiveMetadata({});

    fetchBookMetadata(book, controller.signal).then((meta) => {
      if (!controller.signal.aborted && meta && Object.keys(meta).length > 0) {
        setLiveMetadata(meta);
      }
    });

    return () => controller.abort();
  }, [book]);

  const enrichedBook: CatalogBook | null = book
    ? { ...book, ...liveMetadata }
    : null;

  const handleClose = () => {
    setReadingStarted(false);
    onClose();
  };

  return (
    <AnimatePresence>
      {enrichedBook && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${enrichedBook.title}`}
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24 }}
            onClick={handleClose}
            className="fixed inset-0 bg-[#141414]/45 backdrop-blur-[2px]"
          />

          {/* Slide-Over Editorial Panel */}
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 32 }}
            className="relative z-10 w-full max-w-[520px] h-full bg-[#DFD9D3] text-[#141414] border-l-[1.5px] border-[#141414] overflow-y-auto flex flex-col justify-between"
          >
            <div className="p-6 sm:p-9 space-y-8">
              {/* Top Bar */}
              <div className="flex items-center justify-between pb-4 border-b border-[#B9B2AA]">
                <span className="text-[12px] font-bold uppercase tracking-[0.14em] text-[#4E4A45]">
                  {enrichedBook.category} · {enrichedBook.year}
                </span>
                <button
                  type="button"
                  onClick={handleClose}
                  aria-label="Close preview"
                  className="w-9 h-9 border-[1.5px] border-[#141414] inline-flex items-center justify-center hover:bg-[#141414] hover:text-[#DFD9D3] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" strokeWidth={2.2} />
                </button>
              </div>

              {/* Cover + Core Info */}
              <div className="flex flex-col sm:flex-row gap-6 items-start">
                <div className="w-[156px] aspect-[0.68] shrink-0 shadow-[0_16px_30px_-10px_rgba(20,18,16,0.32)] relative">
                  <BookCoverArt
                    id={enrichedBook.id}
                    coverUrl={enrichedBook.coverUrl}
                    title={enrichedBook.title}
                    author={enrichedBook.author}
                    accentHex={enrichedBook.accentHex}
                  />
                  <div className="pointer-events-none absolute inset-0 book-spine-sheen" />
                </div>

                <div className="space-y-3 flex-1">
                  <h3 className="font-display font-black uppercase tracking-[-0.025em] leading-[1.06] text-[24px] text-[#141414]">
                    {enrichedBook.title}
                  </h3>
                  <p className="text-[15px] font-semibold text-[#474440]">
                    by {enrichedBook.author}
                  </p>
                  <div className="text-[13px] text-[#5B5752] tabular-nums">
                    {enrichedBook.pages} pages · Audio {enrichedBook.audioDuration}
                    {enrichedBook.rating ? ` · ${enrichedBook.rating} ★` : ''}
                  </div>
                  <div className="pt-2 font-display font-black text-[18px] text-[#00A9B5] uppercase tracking-[0.02em]">
                    Open Access
                  </div>
                </div>
              </div>

              {/* Format Switcher */}
              <div className="space-y-2.5">
                <div className="text-[12px] font-bold uppercase tracking-[0.14em] text-[#5A5651]">
                  Reading Format
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {(['eBook', 'Audiobook'] as const).map((format) => {
                    const available = enrichedBook.formats.includes(format);
                    const active = selectedFormat === format && available;
                    return (
                      <button
                        key={format}
                        type="button"
                        disabled={!available}
                        onClick={() => {
                          setSelectedFormat(format);
                          setReadingStarted(false);
                        }}
                        className={`h-11 px-4 border-[1.5px] text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                          !available
                            ? 'border-[#B9B2AA] text-[#8E8983] cursor-not-allowed'
                            : active
                              ? 'border-[#141414] bg-[#141414] text-[#F5F2EE] cursor-pointer'
                              : 'border-[#141414] text-[#141414] hover:bg-[#141414]/8 cursor-pointer'
                        }`}
                      >
                        {format === 'eBook' ? (
                          <BookOpen className="w-4 h-4" />
                        ) : (
                          <Headphones className="w-4 h-4" />
                        )}
                        <span>{format}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Synopsis */}
              <div className="space-y-2">
                <div className="text-[12px] font-bold uppercase tracking-[0.14em] text-[#5A5651]">
                  Editorial Note
                </div>
                <p className="text-[15px] leading-[1.65] text-[#282624]">
                  {enrichedBook.synopsis}
                </p>
              </div>

              {/* Opening Excerpt */}
              <div className="bg-white/85 border border-[#141414]/15 p-5 space-y-2">
                <div className="text-[11.5px] font-bold uppercase tracking-[0.14em] text-[#00A9B5]">
                  Opening Excerpt
                </div>
                <blockquote className="font-serif italic text-[16.5px] leading-[1.6] text-[#181716]">
                  &ldquo;{enrichedBook.excerpt}&rdquo;
                </blockquote>
              </div>

              {readingStarted && (
                <div className="bg-white border-[1.5px] border-[#141414] px-4 py-3 text-[13.5px] font-semibold text-[#141414]">
                  Chapter 1 ({selectedFormat}) is now open in your reader session.
                </div>
              )}
            </div>

            {/* Bottom Sticky Actions */}
            <div className="p-6 sm:p-9 pt-5 border-t border-[#B9B2AA] bg-[#DFD9D3] flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  if (isSignedIn) {
                    setReadingStarted(true);
                  } else {
                    handleClose();
                    onNavigate('login');
                  }
                }}
                className="flex-1 h-[50px] bg-[#141414] text-[#F5F2EE] text-[14px] font-semibold inline-flex items-center justify-center gap-3 hover:bg-[#242220] transition-colors cursor-pointer"
              >
                <span>
                  {selectedFormat === 'eBook'
                    ? 'Start Reading'
                    : 'Listen to Audiobook'}
                </span>
                <ArrowUpRight className="w-4 h-4" strokeWidth={2.2} />
              </button>

              <button
                type="button"
                onClick={onToggleSave}
                className={`h-[50px] px-5 border-[1.5px] border-[#141414] text-[14px] font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                  isSaved
                    ? 'bg-[#F7E300] text-[#141414]'
                    : 'text-[#141414] hover:bg-[#141414] hover:text-[#F5F2EE]'
                }`}
              >
                <Bookmark
                  className="w-4 h-4"
                  fill={isSaved ? '#141414' : 'none'}
                  strokeWidth={2.1}
                />
                <span>{isSaved ? 'Saved' : 'Save'}</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
