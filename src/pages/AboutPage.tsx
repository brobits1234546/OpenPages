import { motion } from 'motion/react';
import { ArrowLeft, ArrowUpRight, Mail } from 'lucide-react';
import type { PageRoute } from '../data/books';

interface AboutPageProps {
  onNavigate: (route: PageRoute) => void;
  onExploreCatalog?: () => void;
}

export function AboutPage({ onNavigate, onExploreCatalog }: AboutPageProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      className="max-w-[1160px] mx-auto px-4 sm:px-10 lg:px-14 pt-6 sm:pt-10 pb-16 sm:pb-24"
    >
      {/* Back Action */}
      <button
        type="button"
        onClick={() => onNavigate('home')}
        className="inline-flex items-center gap-2 text-[13.5px] font-semibold text-[#474440] hover:text-[#141414] transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" strokeWidth={2.1} />
        <span>Back to OpenPages</span>
      </button>

      {/* Hero Editorial Statement */}
      <header className="mt-8 sm:mt-10 pb-8 sm:pb-11 border-b border-[#141414]/15">
        <p className="text-[13px] font-semibold text-[#008C96]">
          About OpenPages
        </p>
        <h1 className="mt-3 font-display font-black tracking-[-0.035em] leading-[1.03] text-[clamp(2rem,5vw,3.35rem)] text-[#141414] max-w-3xl text-balance">
          Opening doors to books, wherever you live.
        </h1>
        <p className="mt-4 text-[15.5px] sm:text-[17px] leading-[1.65] text-[#474440] max-w-[60ch]">
          OpenPages is an independent digital reading platform built around a simple conviction: great books and knowledge belong within everyone&apos;s reach.
        </p>
      </header>

      {/* Editorial Spread: Meet the Founder + Story */}
      <div className="pt-10 sm:pt-14 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-start">
        {/* Left: Founder Column */}
        <aside className="lg:col-span-4 lg:sticky lg:top-8 space-y-6">
          <div>
            <p className="text-[12.5px] font-semibold text-[#55514C]">
              Meet the Founder
            </p>
            <h2 className="mt-2 font-display font-black text-[25px] sm:text-[28px] tracking-[-0.03em] leading-[1.1] text-[#141414]">
              Adonay Ayneabebea
            </h2>
            <p className="mt-1.5 text-[14px] font-medium text-[#474440]">
              Founder &amp; Developer
            </p>
          </div>

          <dl className="border-y border-[#141414]/15 divide-y divide-[#141414]/10 text-[13.5px]">
            <div className="py-3 flex items-baseline justify-between gap-4">
              <dt className="text-[#5E5952]">Based in</dt>
              <dd className="font-semibold text-[#141414]">Ethiopia</dd>
            </div>
            <div className="py-3 flex items-baseline justify-between gap-4">
              <dt className="text-[#5E5952]">Background</dt>
              <dd className="font-semibold text-[#141414] text-right">
                Student &amp; Software Builder
              </dd>
            </div>
            <div className="py-3 flex items-baseline justify-between gap-4">
              <dt className="text-[#5E5952]">Focus</dt>
              <dd className="font-semibold text-[#141414] text-right">
                Accessible Digital Reading
              </dd>
            </div>
          </dl>

          <a
            href="mailto:openpagesnetwork.team@gmail.com"
            className="inline-flex items-center gap-2 text-[13.5px] font-semibold text-[#141414] hover:text-[#008C96] transition-colors"
          >
            <Mail className="w-4 h-4 text-[#008C96] shrink-0" />
            <span className="underline underline-offset-4">
              openpagesnetwork.team@gmail.com
            </span>
          </a>
        </aside>

        {/* Right: Founder Story */}
        <article className="lg:col-span-8 space-y-6">
          <div>
            <p className="text-[12.5px] font-semibold text-[#008C96]">
              My Story
            </p>
            <h3 className="mt-1.5 font-display font-extrabold text-[24px] sm:text-[30px] tracking-[-0.03em] leading-[1.15] text-[#141414]">
              The Person Behind OpenPages
            </h3>
          </div>

          <div className="space-y-5 max-w-[62ch] text-[15.5px] sm:text-[16.5px] leading-[1.78] text-[#2A2825]">
            <p>
              Hi, I&apos;m Adonay — the founder and developer behind OpenPages. I&apos;m a student from Ethiopia with a deep curiosity for technology, programming, and building software that solves real, everyday problems.
            </p>

            <p>
              From early on, I&apos;ve loved taking practical ideas and turning them into tools people can actually use. That curiosity is what led me to create OpenPages — a quiet, dependable space on the web designed to make finding and reading great books effortless.
            </p>

            <blockquote className="my-7 py-5 border-y border-[#141414]/15 font-serif italic text-[20px] sm:text-[23px] leading-[1.48] text-[#141414]">
              &ldquo;OpenPages began with one clear conviction: knowledge should be accessible to everyone, regardless of where they live.&rdquo;
            </blockquote>

            <p>
              Every part of OpenPages is something I&apos;m constantly learning through, refining, and pushing forward to turn that idea into something lasting.
            </p>

            <p className="font-semibold text-[#141414]">
              We&apos;re still just getting started.
            </p>
          </div>

          <div className="pt-4 flex flex-wrap items-center gap-3.5">
            <button
              type="button"
              onClick={() => {
                if (onExploreCatalog) {
                  onExploreCatalog();
                } else {
                  onNavigate('home');
                }
              }}
              className="h-11 px-6 bg-[#141414] text-[#F5F2EE] text-[13.5px] font-semibold inline-flex items-center gap-2 hover:bg-[#008C96] transition-colors cursor-pointer"
            >
              <span>Browse Library</span>
              <ArrowUpRight className="w-4 h-4" strokeWidth={2.2} />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('login')}
              className="h-11 px-5 border-[1.5px] border-[#141414] text-[#141414] text-[13.5px] font-semibold inline-flex items-center gap-2 hover:bg-[#141414] hover:text-[#F5F2EE] transition-colors cursor-pointer"
            >
              <span>Get Started</span>
            </button>
          </div>
        </article>
      </div>
    </motion.div>
  );
}
