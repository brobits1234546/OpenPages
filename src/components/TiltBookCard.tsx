import { type MouseEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { motion, useMotionTemplate, useMotionValue, useSpring } from 'motion/react';

interface TiltBookCardProps {
  children: ReactNode;
  className?: string;
  ariaLabel: string;
  tiltIntensity?: number;
  onClick?: () => void;
}

export function TiltBookCard({
  children,
  className = '',
  ariaLabel,
  tiltIntensity = 9,
  onClick,
}: TiltBookCardProps) {
  const [supportsHoverTilt, setSupportsHoverTilt] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
    setSupportsHoverTilt(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setSupportsHoverTilt(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  if (!supportsHoverTilt) {
    return (
      <div className={className}>
        <motion.div
          role="button"
          tabIndex={0}
          aria-label={ariaLabel}
          onClick={onClick}
          onKeyDown={(e) => {
            if (onClick && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              onClick();
            }
          }}
          whileTap={{ scale: 0.975 }}
          transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
          className="group relative w-full h-full cursor-pointer transform-gpu shadow-[0_10px_22px_-8px_rgba(20,18,16,0.28)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#141414]"
        >
          {children}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 book-spine-sheen"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-black/8"
          />
        </motion.div>
      </div>
    );
  }

  return (
    <DesktopTiltBookCard
      className={className}
      ariaLabel={ariaLabel}
      tiltIntensity={tiltIntensity}
      onClick={onClick}
    >
      {children}
    </DesktopTiltBookCard>
  );
}

function DesktopTiltBookCard({
  children,
  className = '',
  ariaLabel,
  tiltIntensity = 9,
  onClick,
}: TiltBookCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const rectRef = useRef<DOMRect | null>(null);

  const rawRotateX = useMotionValue(0);
  const rawRotateY = useMotionValue(0);
  const rawGlareX = useMotionValue(50);
  const rawGlareY = useMotionValue(50);
  const rawGlareOpacity = useMotionValue(0);

  const rotateX = useSpring(rawRotateX, { stiffness: 360, damping: 28, mass: 0.5 });
  const rotateY = useSpring(rawRotateY, { stiffness: 360, damping: 28, mass: 0.5 });
  const glareX = useSpring(rawGlareX, { stiffness: 300, damping: 28 });
  const glareY = useSpring(rawGlareY, { stiffness: 300, damping: 28 });
  const glareOpacity = useSpring(rawGlareOpacity, { stiffness: 280, damping: 28 });

  const glareBackground = useMotionTemplate`radial-gradient(circle at ${glareX}% ${glareY}%, rgba(255,255,255,0.34) 0%, rgba(255,255,255,0.06) 44%, transparent 72%)`;

  const handleMouseEnter = () => {
    if (cardRef.current) {
      rectRef.current = cardRef.current.getBoundingClientRect();
    }
  };

  const handleMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    const rect = rectRef.current ?? cardRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;

    const xRatio = (event.clientX - rect.left) / rect.width;
    const yRatio = (event.clientY - rect.top) / rect.height;

    rawRotateY.set((xRatio - 0.5) * tiltIntensity * 2);
    rawRotateX.set((0.5 - yRatio) * tiltIntensity * 2);
    rawGlareX.set(xRatio * 100);
    rawGlareY.set(yRatio * 100);
    rawGlareOpacity.set(1);
  };

  const handleMouseLeave = () => {
    rectRef.current = null;
    rawRotateX.set(0);
    rawRotateY.set(0);
    rawGlareOpacity.set(0);
  };

  return (
    <div style={{ perspective: 950 }} className={className}>
      <motion.div
        ref={cardRef}
        role="button"
        tabIndex={0}
        aria-label={ariaLabel}
        onClick={onClick}
        onKeyDown={(e) => {
          if (onClick && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onClick();
          }
        }}
        onMouseEnter={handleMouseEnter}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        style={{
          rotateX,
          rotateY,
          transformStyle: 'preserve-3d',
        }}
        whileHover={{ y: -7, scale: 1.028 }}
        whileTap={{ scale: 0.985 }}
        transition={{ type: 'spring', stiffness: 400, damping: 28, mass: 0.6 }}
        className="group relative w-full h-full cursor-pointer transform-gpu will-change-transform shadow-[0_14px_28px_-10px_rgba(20,18,16,0.3),0_4px_10px_-3px_rgba(20,18,16,0.14)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#141414]"
      >
        {children}

        {/* Subtle book spine hinge crease */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 book-spine-sheen"
        />

        {/* Pointer-responsive paper gloss sheen */}
        <motion.div
          aria-hidden="true"
          style={{
            background: glareBackground,
            opacity: glareOpacity,
          }}
          className="pointer-events-none absolute inset-0 mix-blend-soft-light will-change-[opacity]"
        />

        {/* Subtle inner print border for crispness */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-black/8"
        />
      </motion.div>
    </div>
  );
}
