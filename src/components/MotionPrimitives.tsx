import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Check } from 'lucide-react';

export const PageTransition: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = '',
}) => {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

export const AnimatedCounter: React.FC<{
  value: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
}> = ({ value, prefix = '', suffix = '', decimals = 0 }) => {
  const reduce = useReducedMotion();
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    if (reduce) {
      setDisplay(value);
      return;
    }
    let start: number | null = null;
    const from = 0;
    const duration = 420;
    let rafId = 0;

    const tick = (ts: number) => {
      if (!start) start = ts;
      const progress = Math.min(1, (ts - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(from + (value - from) * eased);
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value, reduce]);

  const formatted =
    decimals > 0
      ? display.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
      : Math.round(display).toLocaleString('en-IN');

  return (
    <span className="tabular-nums">
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
};

export const AnimatedProgressBar: React.FC<{
  pct: number;
  barClassName?: string;
  trackClassName?: string;
}> = ({ pct, barClassName = 'bg-waffle-400', trackClassName = 'bg-vanilla-200' }) => {
  const reduce = useReducedMotion();
  const clamped = Math.max(0, Math.min(100, pct));

  return (
    <div className={`w-full h-2 rounded-full overflow-hidden ${trackClassName}`}>
      <motion.div
        initial={reduce ? { width: `${clamped}%` } : { width: 0 }}
        animate={{ width: `${clamped}%` }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className={`h-full rounded-full ${barClassName}`}
      />
    </div>
  );
};

export const SuccessCheckmark: React.FC<{ size?: 'md' | 'lg' }> = ({ size = 'lg' }) => {
  const reduce = useReducedMotion();
  const dim = size === 'lg' ? 'w-16 h-16' : 'w-11 h-11';
  const iconDim = size === 'lg' ? 'w-8 h-8' : 'w-5 h-5';
  return (
    <motion.div
      initial={reduce ? false : { scale: 0.6, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 360, damping: 20 }}
      className={`${dim} rounded-full bg-pistachio-green text-emerald-800 flex items-center justify-center mx-auto shadow-soft`}
    >
      <Check className={`${iconDim} stroke-[3]`} />
    </motion.div>
  );
};

export const SkeletonCard: React.FC<{ className?: string }> = ({ className = 'h-32' }) => (
  <div className={`rounded-[20px] bg-white border border-vanilla-300/70 p-5 animate-pulse ${className}`}>
    <div className="h-3.5 w-24 bg-vanilla-200 rounded-full mb-3" />
    <div className="h-7 w-16 bg-vanilla-200 rounded-lg mb-2" />
    <div className="h-2.5 w-32 bg-vanilla-100 rounded-full" />
  </div>
);
