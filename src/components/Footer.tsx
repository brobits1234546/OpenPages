import { ArrowUpRight } from 'lucide-react';
import type { PageRoute } from '../data/books';

interface FooterProps {
  currentRoute?: PageRoute;
  onNavigate: (route: PageRoute) => void;
}

export function Footer({ currentRoute, onNavigate }: FooterProps) {
  return (
    <footer className="relative w-full px-4 sm:px-10 lg:px-14 pt-4 sm:pt-6 pb-10 sm:pb-14">
      <div className="border-t border-[#B9B2AA] pt-10 sm:pt-12 grid grid-cols-1 md:grid-cols-12 gap-8 sm:gap-10 items-start justify-between">
        {/* Brand Statement */}
        <div className="md:col-span-7 space-y-4">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="font-display font-black text-[28px] tracking-[-0.045em] text-[#141414] cursor-pointer"
          >
            OpenPages.
          </button>
          <p className="text-[14.5px] leading-[1.65] text-[#474440] max-w-[400px]">
            A modern reading platform for free online eBooks, curated non-fiction, and OpenPages Pro audiobooks across languages.
          </p>
        </div>

        {/* Account Callout */}
        <div className="md:col-span-5 md:justify-self-end space-y-4 max-w-[360px]">
          <div className="text-[13px] font-bold text-[#141414]">
            Your Reading Shelf
          </div>
          <p className="text-[14px] leading-[1.55] text-[#474440]">
            Sign in with your email, Google, or Microsoft account to sync your library and reading progress, or manage your OpenPages Pro plan.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('login')}
            className="inline-flex items-center gap-2 text-[14px] font-semibold text-[#141414] border-b-[1.5px] border-[#141414] pb-0.5 hover:opacity-70 transition-opacity cursor-pointer"
          >
            <span>Get Started</span>
            <ArrowUpRight className="w-4 h-4" strokeWidth={2.2} />
          </button>
        </div>
      </div>

      {/* Quiet Bottom Copyright & Links Bar */}
      <div className="mt-12 pt-6 border-t border-[#B9B2AA]/70 flex flex-col md:flex-row md:items-center justify-between gap-4 text-[13px] text-[#5B5752]">
        <span>© {new Date().getFullYear()} OpenPages. Free eBooks &amp; OpenPages Pro.</span>

        <div className="flex flex-wrap items-center gap-5 sm:gap-6">
          <button
            type="button"
            onClick={() => onNavigate('about')}
            className={`font-semibold transition-colors cursor-pointer ${
              currentRoute === 'about'
                ? 'text-[#008C96] underline underline-offset-4'
                : 'text-[#141414] hover:text-[#008C96]'
            }`}
          >
            About OpenPages
          </button>

          <span className="text-[#B9B2AA]" aria-hidden="true">
            |
          </span>

          <div className="inline-flex items-center gap-4">
            <a
              href="https://www.instagram.com/openpages_offical?hvrq=MW92N25vODJ0bHgzbg=="
              target="_blank"
              rel="noopener noreferrer"
              aria-label="OpenPages on Instagram"
              className="inline-flex items-center gap-1.5 font-semibold text-[#141414] hover:text-[#008C96] transition-colors"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="w-4 h-4 shrink-0"
              >
                <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
                <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
              </svg>
              <span>Instagram</span>
            </a>

            <a
              href="https://youtube.com/@openpages_official?si=yWHZDjg00pBFzxP1"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="OpenPages on YouTube"
              className="inline-flex items-center gap-1.5 font-semibold text-[#141414] hover:text-[#008C96] transition-colors"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="w-4 h-4 shrink-0"
              >
                <path d="M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17" />
                <path d="m10 15 5-3-5-3v6Z" />
              </svg>
              <span>YouTube</span>
            </a>
          </div>

          <span className="hidden sm:inline text-[#B9B2AA]" aria-hidden="true">
            |
          </span>

          <span>
            Questions?{' '}
            <a
              href="mailto:openpagesnetwork.team@gmail.com"
              className="font-semibold text-[#141414] underline underline-offset-4 hover:opacity-75"
            >
              openpagesnetwork.team@gmail.com
            </a>
          </span>
        </div>
      </div>
    </footer>
  );
}

