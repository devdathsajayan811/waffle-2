import React from 'react';
import { cn } from '@/lib/utils';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'success';
  size?: 'sm' | 'md' | 'lg';
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', ...props }, ref) => {
    const variants: Record<string, string> = {
      primary: 'bg-waffle-yellow hover:bg-honey-orange text-dark-chocolate font-extrabold shadow-sm',
      secondary: 'bg-vanilla-200 hover:bg-vanilla-300 text-dark-chocolate font-bold',
      outline: 'bg-milk-white hover:bg-vanilla-100 text-dark-chocolate border border-vanilla-300 font-bold',
      ghost: 'bg-transparent hover:bg-vanilla-100 text-chocolate-700 font-semibold',
      danger: 'bg-strawberry-pink hover:bg-rose-200 text-rose-950 font-bold',
      success: 'bg-pistachio-green hover:bg-emerald-200 text-emerald-950 font-bold',
    };

    const sizes: Record<string, string> = {
      sm: 'px-3 py-1.5 text-xs rounded-[10px] min-h-[34px]',
      md: 'px-4 py-2.5 text-xs rounded-[12px] min-h-[40px]',
      lg: 'px-5 py-3 text-sm rounded-[14px] min-h-[46px]',
    };

    return (
      <button
        ref={ref}
        className={cn(
          'inline-flex items-center justify-center gap-1.5 transition-all duration-150 active:scale-[0.98] disabled:opacity-45 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-waffle-yellow',
          variants[variant],
          sizes[size],
          className
        )}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';
