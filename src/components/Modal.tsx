import React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useDialog } from '@/hooks/useDialog';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl';
}

const widthClasses = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-xl',
  '2xl': 'max-w-2xl',
};

export const Modal: React.FC<ModalProps> = ({ isOpen, onClose, title, description, children, maxWidth = 'md' }) => {
  const ref = useDialog<HTMLDivElement>(isOpen, onClose);
  if (!isOpen) return null;

  // Portal to body: animated ancestors (transform) would otherwise trap position: fixed.
  return createPortal(
    <div className="fixed inset-0 z-[60] overflow-y-auto">
      <div className="fixed inset-0 bg-chocolate-900/55" onClick={onClose} />
      <div className="flex min-h-full items-end justify-center sm:items-center sm:p-4 pointer-events-none">
        <div
          ref={ref}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label={title}
          className={`pointer-events-auto relative w-full ${widthClasses[maxWidth]} rounded-t-2xl sm:rounded-2xl bg-milk-white shadow-soft-lg outline-none`}
        >
          <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-3">
            <div className="min-w-0">
              <h2 className="font-display text-xl font-bold leading-snug text-dark-chocolate">{title}</h2>
              {description && <p className="mt-1 text-sm text-chocolate-600">{description}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="-mr-2 -mt-1 shrink-0 w-10 h-10 rounded-btn flex items-center justify-center text-chocolate-500 hover:bg-vanilla-200"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="max-h-[calc(100dvh-120px)] overflow-y-auto px-6 pb-6 pt-1">{children}</div>
        </div>
      </div>
    </div>,
    document.body
  );
};
