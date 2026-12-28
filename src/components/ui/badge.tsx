import React from 'react';
import { cn } from '@/lib/utils';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: 'green' | 'orange' | 'red' | 'neutral' | 'blue' | 'lavender';
}

export const Badge: React.FC<BadgeProps> = ({ className, tone = 'neutral', ...props }) => {
  const tones: Record<string, string> = {
    green: 'bg-pistachio-green text-emerald-950',
    orange: 'bg-waffle-200 text-waffle-900',
    red: 'bg-strawberry-pink text-rose-950',
    blue: 'bg-ice-blue text-sky-950',
    lavender: 'bg-blueberry-lavender text-purple-950',
    neutral: 'bg-vanilla-200 text-chocolate-800',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold leading-none whitespace-nowrap',
        tones[tone],
        className
      )}
      {...props}
    />
  );
};
