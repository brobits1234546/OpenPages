import { motion, useReducedMotion } from 'motion/react';

interface SearchingDotsProps {
  label?: string;
  size?: 'sm' | 'md';
  className?: string;
  dotClassName?: string;
}

export function SearchingDots({
  label,
  size = 'sm',
  className = '',
  dotClassName = '',
}: SearchingDotsProps) {
  const prefersReducedMotion = useReducedMotion();
  const dotSizeClass = size === 'md' ? 'w-1.5 h-1.5' : 'w-1 h-1';
  const gapClass = size === 'md' ? 'gap-1.5' : 'gap-1';

  return (
    <span
      role="status"
      aria-live="polite"
      className={`inline-flex items-center gap-2 shrink-0 ${className}`}
    >
      {label && <span>{label}</span>}
      <span aria-hidden="true" className={`inline-flex items-center ${gapClass}`}>
        {[0, 1, 2].map((index) => (
          <motion.span
            key={index}
            animate={
              prefersReducedMotion
                ? { opacity: [0.45, 0.9, 0.45] }
                : {
                    y: [0, -3.5, 0],
                    opacity: [0.35, 1, 0.35],
                    scale: [0.9, 1.15, 0.9],
                  }
            }
            transition={{
              duration: 0.9,
              repeat: Infinity,
              ease: 'easeInOut',
              delay: index * 0.14,
            }}
            className={`block rounded-full ${dotSizeClass} ${
              dotClassName || 'bg-[#008C96] dark:bg-[#29C8D3]'
            } transform-gpu`}
          />
        ))}
      </span>
      <span className="sr-only">{label || 'Searching'}</span>
    </span>
  );
}
