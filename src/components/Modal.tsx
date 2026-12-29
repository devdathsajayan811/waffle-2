import React from 'react';
import { cn } from '@/lib/utils';
import { Overlay } from './ui/overlay';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  phone?: 'sheet' | 'page';
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl';
}

const widthClasses = {
  sm: 'max-w-[480px]',
  md: 'max-w-[540px]',
  lg: 'max-w-[600px]',
  xl: 'max-w-[680px]',
  '2xl': 'max-w-[760px]',
};

/** A dialog in the middle of the screen; on phones a sheet from the bottom, or a full page for long forms. */
export const Modal: React.FC<ModalProps> = ({ isOpen, maxWidth = 'md', phone = 'sheet', ...props }) => (
  <Overlay {...props} open={isOpen} desktop="dialog" phone={phone} width={widthClasses[maxWidth]} />
);

/** Buttons for a dialog: side by side on larger screens, stacked with the main one on top in a phone sheet. */
export const ModalActions: React.FC<{ children: React.ReactNode; phone?: 'sheet' | 'page' }> = ({ children, phone = 'sheet' }) => (
  <div
    className={cn(
      'flex md:items-center md:justify-end gap-2 md:gap-3 max-md:[&>button]:h-14 max-md:[&>button]:text-base',
      phone === 'sheet' ? 'flex-col-reverse md:flex-row max-md:[&>button]:w-full' : 'max-md:[&>button:last-child]:flex-1'
    )}
  >
    {children}
  </div>
);
