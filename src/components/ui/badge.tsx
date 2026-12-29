import React from 'react';
import { cn } from '@/lib/utils';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: 'green' | 'orange' | 'red' | 'neutral' | 'blue' | 'lavender';
}

const tones: Record<NonNullable<BadgeProps['tone']>, [string, string]> = {
  green: ['bg-pistachio-green text-emerald-950', 'bg-emerald-600'],
  orange: ['bg-waffle-200 text-waffle-900', 'bg-waffle-600'],
  red: ['bg-strawberry-pink text-rose-950', 'bg-rose-800'],
  blue: ['bg-ice-blue text-sky-950', 'bg-sky-950'],
  lavender: ['bg-blueberry-lavender text-purple-950', 'bg-purple-950'],
  neutral: ['bg-vanilla-200 text-chocolate-700', 'bg-chocolate-500'],
};

export const Badge: React.FC<BadgeProps> = ({ className, tone = 'neutral', children, ...props }) => (
  <span
    className={cn(
      'inline-flex items-center gap-[7px] pl-2 pr-2.5 py-[5px] rounded-lg text-xs font-semibold leading-[17px] whitespace-nowrap',
      tones[tone][0],
      className
    )}
    {...props}
  >
    <span aria-hidden className={cn('w-[7px] h-[7px] rounded-full', tones[tone][1])} />
    {children}
  </span>
);
