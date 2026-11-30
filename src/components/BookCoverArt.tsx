import { useState } from 'react';
import type { BookCoverId } from '../data/books';

interface BookCoverArtProps {
  id: BookCoverId;
  coverUrl?: string;
  title?: string;
  author?: string;
  accentHex?: string;
  className?: string;
}

export function BookCoverArt({
  id,
  coverUrl,
  title,
  author,
  accentHex = '#00A9B5',
  className = '',
}: BookCoverArtProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (coverUrl && !imgFailed) {
    return (
      <div
        className={`relative w-full h-full select-none overflow-hidden bg-[#1D1B19] ${className}`}
      >
        <img
          src={coverUrl}
          alt={title ? `${title} book cover` : 'Book cover'}
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  switch (id) {
    case 'first-90-days':
      return (
        <div
          className={`relative w-full h-full select-none overflow-hidden bg-[#00A6B4] text-[#111212] flex flex-col justify-between p-[8.5%] ${className}`}
        >
          {/* Top bar + yellow bestseller seal */}
          <div className="flex items-start justify-between gap-2">
            <div className="text-[6.5px] leading-[1.15] font-bold tracking-[0.04em] uppercase text-[#0A2528]">
              <div>UPDATED +</div>
              <div>EXPANDED</div>
            </div>
            <div className="w-[24%] aspect-square rounded-full bg-[#F7DF1E] flex flex-col items-center justify-center text-center leading-none p-1 shadow-xs rotate-6 shrink-0">
              <span className="text-[4.5px] font-extrabold tracking-tight uppercase text-[#141414]">
                INTERNAT&apos;L
              </span>
              <span className="text-[4.5px] font-black uppercase text-[#141414] mt-0.5">
                BESTSELLER
              </span>
            </div>
          </div>

          {/* Center Stacked Typography */}
          <div className="my-auto py-1">
            <div className="font-display font-black uppercase tracking-[-0.04em] leading-[0.86] text-[#111314]">
              <div className="text-[clamp(1.15rem,2vw,1.65rem)]">THE</div>
              <div className="text-[clamp(1.35rem,2.35vw,1.95rem)]">FIRST</div>
            </div>
            <div className="font-display font-black uppercase tracking-[-0.045em] leading-[0.86] text-white mt-0.5">
              <div className="text-[clamp(1.95rem,3.3vw,2.75rem)]">90</div>
              <div className="text-[clamp(1.45rem,2.5vw,2.05rem)]">DAYS</div>
            </div>
          </div>

          {/* Subtitle & Author */}
          <div className="space-y-1.5 border-t border-black/15 pt-1.5">
            <p className="text-[7px] leading-[1.2] font-semibold text-[#0C2629]">
              Proven Strategies for Getting Up to Speed Faster and Smarter
            </p>
            <div className="font-display font-extrabold text-[8.5px] tracking-[0.03em] uppercase text-[#FCE94F]">
              MICHAEL D. WATKINS
            </div>
            <div className="text-[4.8px] tracking-[0.14em] uppercase text-white/80 font-semibold">
              HARVARD BUSINESS REVIEW PRESS
            </div>
          </div>
        </div>
      );

    case 'hooked':
      return (
        <div
          className={`relative w-full h-full select-none overflow-hidden bg-[#F9E400] text-[#141414] flex flex-col justify-between items-center text-center px-[9%] py-[8%] ${className}`}
        >
          {/* Top Endorsement */}
          <div className="w-full space-y-0.5">
            <div className="text-[5.5px] font-extrabold tracking-[0.22em] uppercase text-[#141414]/85">
              NATIONAL BESTSELLER
            </div>
            <div className="h-[1px] w-full bg-[#141414]/20" />
            <p className="text-[5px] leading-[1.2] font-medium text-[#141414]/75 italic pt-0.5">
              &ldquo;A must-read for everyone who cares about driving customer engagement.&rdquo;
            </p>
          </div>

          {/* Main Title */}
          <div className="w-full pt-1">
            <div className="font-sans font-extrabold tracking-[0.04em] uppercase text-[clamp(1.25rem,2.2vw,1.8rem)] leading-none text-[#141414]">
              HOOKED
            </div>
          </div>

          {/* Custom Head + Brain + Mouse Cursor SVG Illustration */}
          <div className="relative w-full flex items-center justify-center my-0.5">
            <svg
              viewBox="0 0 120 104"
              className="w-[62%] h-auto overflow-visible"
              aria-hidden="true"
            >
              {/* Head silhouette */}
              <path
                d="M42 94 C42 82 34 78 30 72 C24 63 23 50 28 38 C34 23 48 14 64 15 C82 16 93 29 93 46 C93 52 91 57 96 63 C98 66 96 69 91 70 C90 77 89 83 84 85 C79 87 72 86 70 94"
                fill="none"
                stroke="#141414"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {/* Stylized Brain Cloud */}
              <path
                d="M46 46 C40 44 39 34 46 31 C48 24 59 22 65 26 C73 23 82 29 80 37 C85 41 82 51 74 51 C71 56 61 56 57 52 C51 54 45 50 46 46 Z"
                fill="#FFFFFF"
                stroke="#0EA5E9"
                strokeWidth="1.6"
              />
              {/* Brain convolutions */}
              <path
                d="M52 35 C55 32 61 33 61 38 M65 32 C70 31 74 35 72 40 M50 44 C54 46 60 44 62 41 M64 46 C69 47 74 44 75 41"
                fill="none"
                stroke="#0284C7"
                strokeWidth="1.2"
                strokeLinecap="round"
              />
              {/* Pointer Cursor clicking the brain */}
              <path
                d="M66 42 L72 64 L76.5 58.5 L83 65 L86 62 L79.5 55.5 L86 52 Z"
                fill="#141414"
                stroke="#F9E400"
                strokeWidth="1.2"
                strokeLinejoin="round"
              />
            </svg>

            {/* Dark circular badge on lower right */}
            <div className="absolute right-0 bottom-0 w-[27%] aspect-square rounded-full bg-[#141414] text-white flex flex-col items-center justify-center text-center leading-[1.05] p-1 -rotate-6 shadow-xs">
              <span className="text-[4.2px] font-bold uppercase tracking-wider text-[#F9E400]">
                REVISED
              </span>
              <span className="text-[4px] font-semibold uppercase">EDITION</span>
            </div>
          </div>

          {/* Subtitle & Author */}
          <div className="w-full space-y-1.5">
            <div className="text-[7.5px] leading-[1.2] font-semibold text-[#141414]">
              <div>How to Build</div>
              <div>Habit-Forming Products</div>
            </div>
            <div className="pt-0.5">
              <div className="font-sans font-extrabold tracking-[0.08em] text-[10px] uppercase text-[#141414]">
                NIR EYAL
              </div>
              <div className="text-[5px] tracking-[0.14em] uppercase text-[#141414]/75 font-semibold">
                WITH RYAN HOOVER
              </div>
            </div>
          </div>
        </div>
      );

    case 'subtle-art':
      return (
        <div
          className={`relative w-full h-full select-none overflow-hidden bg-[#F2643D] text-[#151515] flex flex-col justify-between p-[8.5%] ${className}`}
        >
          {/* Top NYT Header */}
          <div className="space-y-1">
            <div className="text-[5.2px] font-extrabold tracking-[0.12em] uppercase text-white/95 text-center">
              #1 NEW YORK TIMES BESTSELLER
            </div>
            <div className="h-[1.5px] w-full bg-white/85" />
          </div>

          {/* Stacked Bold Title + White Endorsement Circle */}
          <div className="relative my-auto py-1">
            <div className="font-display font-black uppercase tracking-[-0.04em] leading-[0.88] text-[#171616]">
              <div className="text-[clamp(1.05rem,1.8vw,1.42rem)]">THE</div>
              <div className="text-[clamp(1.12rem,1.95vw,1.52rem)]">SUBTLE</div>
              <div className="text-[clamp(1.12rem,1.95vw,1.52rem)]">ART OF</div>
              <div className="text-[clamp(1.12rem,1.95vw,1.52rem)]">NOT</div>
              <div className="text-[clamp(1.12rem,1.95vw,1.52rem)]">GIVING</div>
              <div className="text-[clamp(1.12rem,1.95vw,1.52rem)] flex items-center gap-0.5">
                <span>A F</span>
                <span className="relative inline-flex items-center justify-center w-[0.72em] h-[0.72em]">
                  <svg viewBox="0 0 24 24" className="w-full h-full fill-[#171616]" aria-hidden="true">
                    <path d="M12 1l2.2 6.8 6.4-3.3-3.4 6.3L24 12l-6.8 2.2 3.3 6.4-6.3-3.4L12 24l-2.2-6.8-6.4 3.3 3.4-6.3L0 12l6.8-2.2-3.3-6.4 6.3 3.4z" />
                  </svg>
                  <span className="absolute -bottom-1 -right-0.5 w-1.5 h-1.5 rounded-full bg-[#171616]" />
                </span>
                <span>CK</span>
              </div>
            </div>

            {/* White Circle Endorsement Seal */}
            <div className="absolute right-0 top-[44%] w-[26%] aspect-square rounded-full bg-white text-[#141414] flex flex-col items-center justify-center text-center leading-[1.05] p-1 shadow-xs">
              <span className="text-[3.8px] font-black uppercase tracking-tight">OVER 15M</span>
              <span className="text-[3.8px] font-bold uppercase text-[#F2643D]">COPIES</span>
              <span className="text-[3.8px] font-black uppercase">SOLD</span>
            </div>
          </div>

          {/* Subtitle & Author */}
          <div className="space-y-1.5">
            <p className="text-[5.8px] leading-[1.2] font-bold tracking-[0.06em] uppercase text-white">
              A COUNTERINTUITIVE APPROACH TO LIVING A GOOD LIFE
            </p>
            <div className="h-[1px] w-full bg-[#151515]/30" />
            <div className="font-display font-black tracking-[0.04em] text-[9.5px] uppercase text-[#151515]">
              MARK MANSON
            </div>
          </div>
        </div>
      );

    case 'psychology-of-money':
      return (
        <div
          className={`relative w-full h-full select-none overflow-hidden bg-[#FFFFFF] text-[#141414] flex flex-col justify-between items-center text-center px-[9%] pt-[8.5%] pb-[7.5%] ${className}`}
        >
          {/* Subtle top paper hairline highlight */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-b from-black/[0.06] to-transparent"
          />

          {/* Top Bestseller Kicker */}
          <div className="w-full pt-0.5">
            <div className="text-[8.5px] sm:text-[9.5px] tracking-[0.24em] uppercase text-[#66635E] font-medium">
              INTERNATIONAL BESTSELLER
            </div>
          </div>

          {/* Classic Serif Title Lockup matching the iconic cover */}
          <div className="flex flex-col items-center justify-center pt-1 pb-1">
            <span className="font-serif italic text-[clamp(1.05rem,1.55vw,1.38rem)] leading-none text-[#181716] mb-0.5">
              The
            </span>
            <span className="font-serif font-semibold text-[clamp(2.15rem,3.45vw,3.15rem)] leading-[0.94] tracking-[-0.025em] text-[#141414]">
              Psychology
            </span>
            <span className="font-serif italic text-[clamp(1.15rem,1.75vw,1.5rem)] leading-none text-[#181716] my-1">
              of
            </span>
            <span className="font-serif font-semibold text-[clamp(2.75rem,4.3vw,3.95rem)] leading-[0.88] tracking-[-0.022em] text-[#529B72]">
              Money
            </span>
          </div>

          {/* Refined Monochrome Etched Brain Illustration */}
          <div className="w-[70%] max-w-[210px] my-1 flex items-center justify-center">
            <svg
              viewBox="0 0 240 132"
              className="w-full h-auto"
              aria-hidden="true"
            >
              {/* Soft parchment halftone fill under engraving */}
              <path
                d="M120 18 C102 8 76 11 62 24 C44 24 30 39 32 58 C23 70 25 91 40 102 C50 116 74 122 95 114 C104 120 114 121 120 117 C126 121 136 120 145 114 C166 122 190 116 200 102 C215 91 217 70 208 58 C210 39 196 24 178 24 C164 11 138 8 120 18 Z"
                fill="#F5F4F0"
                stroke="#1E201F"
                strokeWidth="1.9"
                strokeLinejoin="round"
              />
              {/* Center longitudinal fissure */}
              <path
                d="M120 18 C119 46 121 86 120 117"
                fill="none"
                stroke="#1E201F"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
              {/* Left hemisphere detailed etching gyri */}
              <g fill="none" stroke="#1E201F" strokeLinecap="round" strokeLinejoin="round">
                <path d="M114 28 C98 22 80 28 74 42 C70 51 77 61 88 60 C98 59 102 49 95 43" strokeWidth="1.45" />
                <path d="M68 33 C52 34 42 48 47 62 C52 74 68 76 78 69" strokeWidth="1.45" />
                <path d="M44 69 C36 77 39 93 52 98 C65 103 77 95 79 84" strokeWidth="1.45" />
                <path d="M113 48 C104 52 103 66 112 72" strokeWidth="1.35" />
                <path d="M114 78 C102 74 88 80 86 93 C84 104 96 111 108 106" strokeWidth="1.45" />
                <path d="M60 85 C67 89 75 86 78 78" strokeWidth="1.2" />
                <path d="M56 50 C62 47 68 51 67 57" strokeWidth="1.15" />
                {/* Fine engraving cross-hatching lines */}
                <path d="M84 35 L90 38 M52 56 L58 58 M48 84 L55 86 M93 97 L100 95 M71 104 L79 101" strokeWidth="0.85" opacity="0.65" />
              </g>
              {/* Right hemisphere detailed etching gyri */}
              <g fill="none" stroke="#1E201F" strokeLinecap="round" strokeLinejoin="round">
                <path d="M126 28 C142 22 160 28 166 42 C170 51 163 61 152 60 C142 59 138 49 145 43" strokeWidth="1.45" />
                <path d="M172 33 C188 34 198 48 193 62 C188 74 172 76 162 69" strokeWidth="1.45" />
                <path d="M196 69 C204 77 201 93 188 98 C175 103 163 95 161 84" strokeWidth="1.45" />
                <path d="M127 48 C136 52 137 66 128 72" strokeWidth="1.35" />
                <path d="M126 78 C138 74 152 80 154 93 C156 104 144 111 132 106" strokeWidth="1.45" />
                <path d="M180 85 C173 89 165 86 162 78" strokeWidth="1.2" />
                <path d="M184 50 C178 47 172 51 173 57" strokeWidth="1.15" />
                {/* Fine engraving cross-hatching lines */}
                <path d="M156 35 L150 38 M188 56 L182 58 M192 84 L185 86 M147 97 L140 95 M169 104 L161 101" strokeWidth="0.85" opacity="0.65" />
              </g>
              {/* Subtle emerald accent filaments inside engraving */}
              <path
                d="M114 63 C106 60 98 64 95 72 M126 63 C134 60 142 64 145 72"
                fill="none"
                stroke="#529B72"
                strokeWidth="1.2"
                strokeLinecap="round"
                opacity="0.85"
              />
            </svg>
          </div>

          {/* Subtitle & Author Credit */}
          <div className="w-full space-y-1.5 pt-1">
            <p className="text-[8px] sm:text-[8.5px] leading-[1.35] text-[#4E4B46] font-medium max-w-[195px] mx-auto">
              Timeless lessons on wealth, greed, and happiness
            </p>
            <div className="font-sans font-bold tracking-[0.2em] text-[10px] sm:text-[11px] uppercase text-[#141414]">
              MORGAN HOUSEL
            </div>
          </div>
        </div>
      );

    case 'atomic-habits':
      return (
        <div
          className={`relative w-full h-full select-none overflow-hidden bg-[#FAF6EE] text-[#1B1A18] flex flex-col justify-between p-[9%] border border-black/8 ${className}`}
        >
          <div className="text-[5.5px] font-bold tracking-[0.18em] uppercase text-[#9A7432] text-center">
            TINY CHANGES · REMARKABLE RESULTS
          </div>
          <div className="my-auto text-center space-y-1">
            <div className="font-display font-black uppercase tracking-[-0.03em] leading-[0.9] text-[clamp(1.25rem,2.1vw,1.72rem)] text-[#1A1918]">
              ATOMIC
            </div>
            <div className="font-display font-black uppercase tracking-[-0.03em] leading-[0.9] text-[clamp(1.25rem,2.1vw,1.72rem)] text-[#C68E2F]">
              HABITS
            </div>
            <div className="flex justify-center gap-1.5 pt-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[#1A1918]" />
              <span className="w-1.5 h-1.5 rounded-full bg-[#C68E2F]" />
              <span className="w-1.5 h-1.5 rounded-full bg-[#1A1918]" />
            </div>
          </div>
          <div className="text-center border-t border-black/10 pt-2">
            <div className="font-display font-extrabold tracking-[0.12em] text-[8.5px] uppercase">
              JAMES CLEAR
            </div>
          </div>
        </div>
      );

    case 'deep-work':
      return (
        <div
          className={`relative w-full h-full select-none overflow-hidden bg-[#1D4ED8] text-white flex flex-col justify-between p-[9%] ${className}`}
        >
          <div className="text-[5.5px] font-bold tracking-[0.16em] uppercase text-[#FDE047]">
            RULES FOR FOCUSED SUCCESS
          </div>
          <div className="my-auto space-y-1">
            <div className="font-display font-black uppercase tracking-[-0.04em] leading-[0.88] text-[clamp(1.5rem,2.5vw,2.05rem)]">
              DEEP
            </div>
            <div className="font-display font-black uppercase tracking-[-0.04em] leading-[0.88] text-[clamp(1.5rem,2.5vw,2.05rem)] text-[#FDE047]">
              WORK
            </div>
            <div className="h-[2px] w-10 bg-white/80 mt-2" />
          </div>
          <div className="space-y-1">
            <p className="text-[6px] leading-[1.2] text-white/80">
              In a Distracted World
            </p>
            <div className="font-display font-extrabold text-[8.5px] tracking-[0.08em] uppercase">
              CAL NEWPORT
            </div>
          </div>
        </div>
      );

    case 'zero-to-one':
      return (
        <div
          className={`relative w-full h-full select-none overflow-hidden bg-[#181A1F] text-white flex flex-col justify-between p-[9%] ${className}`}
        >
          <div className="flex items-center justify-between text-[5.5px] tracking-[0.14em] uppercase text-white/60 font-semibold">
            <span>STARTUPS</span>
            <span>FUTURE</span>
          </div>
          <div className="my-auto flex flex-col items-start">
            <div className="font-display font-black text-[clamp(1.7rem,2.8vw,2.3rem)] leading-[0.88] tracking-[-0.04em] text-[#00D1DF]">
              0→1
            </div>
            <div className="font-display font-black uppercase tracking-[-0.02em] text-[clamp(0.95rem,1.55vw,1.25rem)] leading-[1.02] mt-2">
              ZERO TO ONE
            </div>
          </div>
          <div className="border-t border-white/15 pt-1.5">
            <div className="font-display font-bold tracking-[0.1em] text-[8.5px] uppercase text-white/95">
              PETER THIEL
            </div>
          </div>
        </div>
      );

    case 'thinking-fast-slow':
      return (
        <div
          className={`relative w-full h-full select-none overflow-hidden bg-[#0EA5E9] text-[#0C1B2A] flex flex-col justify-between p-[9%] ${className}`}
        >
          <div className="text-[5.5px] font-bold tracking-[0.14em] uppercase text-white">
            NOBEL PRIZE WINNER
          </div>
          <div className="my-auto bg-white px-2.5 py-3 shadow-xs">
            <div className="font-display font-black uppercase tracking-[-0.03em] leading-[0.94] text-[clamp(0.95rem,1.5vw,1.2rem)] text-[#0F172A]">
              THINKING,
            </div>
            <div className="font-display font-black uppercase tracking-[-0.03em] leading-[0.94] text-[clamp(1.1rem,1.8vw,1.45rem)] text-[#0284C7]">
              FAST
            </div>
            <div className="font-display font-black uppercase tracking-[-0.03em] leading-[0.94] text-[clamp(0.85rem,1.4vw,1.1rem)] text-[#0F172A]">
              AND SLOW
            </div>
          </div>
          <div className="font-display font-extrabold tracking-[0.06em] text-[8px] uppercase text-white">
            DANIEL KAHNEMAN
          </div>
        </div>
      );

    case 'sapiens':
      return (
        <div
          className={`relative w-full h-full select-none overflow-hidden bg-[#EFE6D5] text-[#1C1917] flex flex-col justify-between items-center text-center p-[9%] ${className}`}
        >
          <div className="text-[5.5px] font-bold tracking-[0.16em] uppercase text-[#A44A34]">
            A BRIEF HISTORY OF HUMANKIND
          </div>
          <div className="my-auto space-y-2">
            <div className="font-serif font-bold text-[clamp(1.45rem,2.4vw,1.95rem)] leading-none tracking-[-0.02em] text-[#1C1917]">
              Sapiens
            </div>
            <svg viewBox="0 0 64 42" className="w-12 h-8 mx-auto" aria-hidden="true">
              <path
                d="M16 36 C16 20 22 10 32 10 C42 10 48 20 48 36 M22 36 C22 24 26 16 32 16 C38 16 42 24 42 36 M28 36 C28 28 30 22 32 22 C34 22 36 28 36 36"
                fill="none"
                stroke="#C2593F"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </svg>
          </div>
          <div className="font-display font-extrabold tracking-[0.08em] text-[7.5px] uppercase text-[#1C1917]">
            YUVAL NOAH HARARI
          </div>
        </div>
      );

    case 'lean-startup':
      return (
        <div
          className={`relative w-full h-full select-none overflow-hidden bg-[#1E3A8A] text-white flex flex-col justify-between p-[9%] ${className}`}
        >
          <div className="h-1.5 w-10 bg-[#FACC15]" />
          <div className="my-auto space-y-0.5">
            <div className="text-[7px] font-bold tracking-[0.16em] uppercase text-[#FACC15]">
              THE
            </div>
            <div className="font-display font-black uppercase tracking-[-0.04em] leading-[0.88] text-[clamp(1.4rem,2.35vw,1.95rem)]">
              LEAN
            </div>
            <div className="font-display font-black uppercase tracking-[-0.03em] leading-[0.9] text-[clamp(1.05rem,1.75vw,1.42rem)] text-white/95">
              STARTUP
            </div>
          </div>
          <div className="border-t border-white/20 pt-1.5">
            <div className="font-display font-extrabold tracking-[0.12em] text-[8.5px] uppercase">
              ERIC RIES
            </div>
          </div>
        </div>
      );

    default: {
      const isYellow = accentHex.toUpperCase() === '#F7E300';
      const textColor = isYellow ? 'text-[#141414]' : 'text-white';
      const borderColor = isYellow ? 'border-black/20' : 'border-white/25';
      return (
        <div
          style={{ backgroundColor: accentHex }}
          className={`relative w-full h-full select-none overflow-hidden ${textColor} flex flex-col justify-between p-[9%] ${className}`}
        >
          <div className="text-[6px] font-bold tracking-[0.16em] uppercase opacity-75">
            OPENPAGES EDITION
          </div>
          <div className="my-auto py-2">
            <div className="font-display font-black uppercase tracking-[-0.03em] leading-[0.98] text-[clamp(0.95rem,1.6vw,1.3rem)] line-clamp-4">
              {title || 'Untitled Edition'}
            </div>
          </div>
          <div className={`border-t ${borderColor} pt-1.5`}>
            <div className="font-display font-extrabold tracking-[0.08em] text-[7.5px] uppercase truncate opacity-90">
              {author || 'OpenPages'}
            </div>
          </div>
        </div>
      );
    }
  }
}
