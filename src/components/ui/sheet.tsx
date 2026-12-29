import React from 'react';
import { Overlay } from './overlay';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: React.ReactNode;
  wide?: boolean;
  phone?: 'sheet' | 'page';
  footer?: React.ReactNode;
  children: React.ReactNode;
}

/** A panel at the right edge; on phones a full page, or a sheet from the bottom. */
export const Sheet: React.FC<SheetProps> = ({ subtitle, wide, phone = 'page', ...props }) => (
  <Overlay {...props} description={subtitle} desktop="drawer" phone={phone} width={wide ? 'max-w-[600px]' : 'max-w-[480px]'} />
);
