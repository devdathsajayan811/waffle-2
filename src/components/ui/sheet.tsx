import React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';
import { useDialog } from '@/hooks/useDialog';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  wide?: boolean;
  /** Stays visible below the scrolling content */
  footer?: React.ReactNode;
  children: React.ReactNode;
}

const Panel: React.FC<Omit<SheetProps, 'open'>> = ({ onClose, title, subtitle, wide, footer, children }) => {
  const reduce = useReducedMotion();
  const ref = useDialog<HTMLElement>(true, onClose);
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <motion.div
        initial={reduce ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={reduce ? undefined : { opacity: 0 }}
        transition={{ duration: 0.18 }}
        onClick={onClose}
        className="fixed inset-0 bg-chocolate-900/50"
      />
      <motion.aside
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        initial={reduce ? false : { x: '100%' }}
        animate={{ x: 0 }}
        exit={reduce ? undefined : { x: '100%' }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        className={`relative w-full ${wide ? 'max-w-xl' : 'max-w-md'} bg-milk-white h-full shadow-soft-lg flex flex-col outline-none`}
      >
        <div className="px-5 sm:px-6 py-4 border-b border-vanilla-300 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display font-bold text-xl text-dark-chocolate">{title}</h2>
            {subtitle && <p className="text-sm text-chocolate-600 truncate">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="w-10 h-10 shrink-0 -mr-2 rounded-btn flex items-center justify-center text-chocolate-500 hover:bg-vanilla-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5">{children}</div>
        {footer && <div className="px-5 sm:px-6 py-4 border-t border-vanilla-300">{footer}</div>}
      </motion.aside>
    </div>
  );
};

export const Sheet: React.FC<SheetProps> = ({ open, ...props }) =>
  createPortal(<AnimatePresence>{open && <Panel {...props} />}</AnimatePresence>, document.body);
