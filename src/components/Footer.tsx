import { ArrowUpRight } from 'lucide-react';
import type { PageRoute } from '../data/books';

interface FooterProps {
  onNavigate: (route: PageRoute) => void;
}

export function Footer({ onNavigate }: FooterProps) {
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

      {/* Quiet Bottom Copyright Line */}
      <div className="mt-12 pt-6 border-t border-[#B9B2AA]/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[13px] text-[#5B5752]">
        <span>© {new Date().getFullYear()} OpenPages. Free eBooks &amp; OpenPages Pro.</span>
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
    </footer>
  );
}
