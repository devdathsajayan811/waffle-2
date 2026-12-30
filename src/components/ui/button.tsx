import React from 'react';
import { cn } from '@/lib/utils';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'success' | 'dark';
  size?: 'sm' | 'md' | 'lg';
}

const variants: Record<string, string> = {
  primary: 'bg-waffle-yellow hover:bg-honey-orange text-dark-chocolate shadow-[inset_0_-3px_0_rgba(217,130,18,0.5)]',
  secondary: 'bg-vanilla-200 hover:bg-vanilla-300 text-dark-chocolate',
  outline: 'bg-milk-white hover:bg-vanilla-200 text-dark-chocolate border-[1.5px] border-dark-chocolate',
  ghost: 'bg-transparent hover:bg-vanilla-200 text-caramel-brown',
  danger: 'bg-strawberry-pink hover:bg-rose-300 text-rose-950',
  success: 'bg-emerald-800 hover:bg-emerald-900 text-white',
  dark: 'bg-dark-chocolate hover:bg-chocolate-700 text-vanilla-100 shadow-[inset_0_-3px_0_rgba(0,0,0,0.45)]',
};

// Small buttons grow on phones, where they are tapped rather than clicked
const sizes: Record<string, string> = {
  sm: 'px-4 h-11 md:h-[38px] text-sm',
  md: 'px-5 h-[46px] text-sm',
  lg: 'px-[26px] h-14 text-base',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-full font-bold whitespace-nowrap transition-colors duration-150 disabled:opacity-45 disabled:pointer-events-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-waffle-700',
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    />
  )
);
Button.displayName = 'Button';
