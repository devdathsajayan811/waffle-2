import React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { useDialog } from '@/hooks/useDialog';
import { useIsPhone } from '@/hooks/useMediaQuery';
import { Icon } from '../Icon';

export interface OverlayProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: React.ReactNode;
  /** On larger screens: a panel at the right edge, or a dialog in the middle */
  desktop: 'drawer' | 'dialog';
  /** On phones: slides up from the bottom, or takes over the whole screen with a back button */
  phone: 'sheet' | 'page';
  width: string;
  /** Stays visible below the scrolling content */
  footer?: React.ReactNode;
  children: React.ReactNode;
}

const Panel: React.FC<Omit<OverlayProps, 'open'>> = ({ onClose, title, description, desktop, phone, width, footer, children }) => {
  const reduce = useReducedMotion();
  const isPhone = useIsPhone();
  const ref = useDialog<HTMLDivElement>(true, onClose);
  const shape = isPhone ? phone : desktop;
  const hidden = { sheet: { y: '100%' }, page: { opacity: 0 }, drawer: { x: '100%' }, dialog: { opacity: 0, y: 12 } }[shape];

  return (
    <div className={cn('fixed inset-0 z-50 flex', { sheet: 'items-end', page: '', drawer: 'justify-end', dialog: 'items-center justify-center p-6' }[shape])}>
      <motion.div
        initial={reduce ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={reduce ? undefined : { opacity: 0 }}
        transition={{ duration: 0.18 }}
        onClick={onClose}
        className="fixed inset-0 bg-chocolate-900/55"
      />
      <motion.div
        key={shape}
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        initial={reduce ? false : hidden}
        animate={{ x: 0, y: 0, opacity: 1 }}
        exit={reduce ? undefined : hidden}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        className={cn(
          'relative w-full flex flex-col outline-none',
          {
            sheet: 'max-h-[92dvh] rounded-t-[28px] bg-milk-white pb-[env(safe-area-inset-bottom)]',
            page: 'h-full bg-vanilla-100',
            drawer: cn('h-full bg-milk-white shadow-soft-lg', width),
            dialog: cn('max-h-full rounded-3xl bg-milk-white shadow-soft-lg', width),
          }[shape]
        )}
      >
        {shape === 'page' ? (
          <div className="px-4 pt-3 pb-2 shrink-0">
            <div className="flex items-center gap-2">
              <button type="button" onClick={onClose} aria-label="Go back" className="w-11 h-11 -ml-1 rounded-full flex items-center justify-center hover:bg-vanilla-200">
                <Icon name="arrow-left" />
              </button>
              <h2 className="font-display font-bold text-xl leading-tight">{title}</h2>
            </div>
            {description && <p className="text-sm text-chocolate-600 mt-2">{description}</p>}
          </div>
        ) : (
          <div
            className={cn(
              'shrink-0 flex items-start justify-between gap-4',
              { sheet: 'px-5 pt-7 pb-3', drawer: 'px-7 pt-6 pb-5 border-b border-vanilla-300', dialog: 'px-7 pt-7 pb-4' }[shape]
            )}
          >
            {shape === 'sheet' && <span aria-hidden className="absolute top-2.5 left-1/2 -translate-x-1/2 w-10 h-[5px] rounded-full bg-vanilla-400" />}
            <div className="min-w-0">
              <h2 className="font-display font-bold text-xl md:text-[28px] leading-tight">{title}</h2>
              {description && <p className="text-sm text-chocolate-600 mt-1.5">{description}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              // A sheet closes by tapping above it; the button stays for keyboards and screen readers
              className={cn('w-10 h-10 shrink-0 rounded-full bg-vanilla-200 hover:bg-vanilla-300 flex items-center justify-center', shape === 'sheet' && 'sr-only')}
            >
              <Icon name="close" className="w-[18px] h-[18px]" />
            </button>
          </div>
        )}
        <div className={cn('flex-1 min-h-0 overflow-y-auto overscroll-contain', { sheet: 'px-5 pt-1 pb-5', page: 'px-4 pt-2 pb-6', drawer: 'px-7 py-6', dialog: 'px-7 pt-1 pb-6' }[shape])}>
          {children}
        </div>
        {footer && (
          <div
            className={cn(
              'shrink-0',
              {
                sheet: 'px-5 pb-5',
                page: 'px-4 pt-3.5 pb-[calc(14px+env(safe-area-inset-bottom))] bg-milk-white border-t border-vanilla-300',
                drawer: 'px-7 py-5 border-t border-vanilla-300',
                dialog: 'px-7 pb-6',
              }[shape]
            )}
          >
            {footer}
          </div>
        )}
      </motion.div>
    </div>
  );
};

// Portal to body: animated ancestors (transform) would otherwise trap position: fixed.
export const Overlay: React.FC<OverlayProps> = ({ open, ...props }) =>
  createPortal(<AnimatePresence>{open && <Panel {...props} />}</AnimatePresence>, document.body);
