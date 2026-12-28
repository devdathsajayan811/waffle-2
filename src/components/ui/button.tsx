import React from 'react';
import { cn } from '@/lib/utils';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'success' | 'dark';
  size?: 'sm' | 'md' | 'lg';
}

const variants: Record<string, string> = {
  primary: 'bg-waffle-yellow hover:bg-honey-orange text-dark-chocolate',
  secondary: 'bg-vanilla-200 hover:bg-vanilla-300 text-dark-chocolate',
  outline: 'bg-milk-white hover:bg-vanilla-200 text-dark-chocolate border border-vanilla-400',
  ghost: 'bg-transparent hover:bg-vanilla-200 text-chocolate-700',
  danger: 'bg-milk-white hover:bg-strawberry-pink text-rose-800 border border-rose-300',
  success: 'bg-emerald-800 hover:bg-emerald-900 text-white',
  dark: 'bg-dark-chocolate hover:bg-chocolate-700 text-vanilla-100',
};

const sizes: Record<string, string> = {
  sm: 'px-3.5 h-9 text-sm rounded-[10px]',
  md: 'px-4 h-11 text-sm rounded-btn',
  lg: 'px-5 h-12 text-base rounded-btn',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        'inline-flex items-center justify-center gap-2 font-bold whitespace-nowrap transition-colors duration-150 disabled:opacity-45 disabled:pointer-events-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-waffle-700',
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    />
  )
);
Button.displayName = 'Button';
