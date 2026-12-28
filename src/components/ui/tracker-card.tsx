import React from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { cn } from '@/lib/utils';

export interface PackageTrackerCardProps {
  packageNumber: string;
  destination: string;
  address?: string;
  qrCodeValue: string;
  /** Runs the conveyor strip while the parcel is really moving */
  moving?: boolean;
  className?: string;
}

/** The parcel label: who it is for, and a QR code that opens this order. */
export const PackageTrackerCard: React.FC<PackageTrackerCardProps> = ({
  packageNumber,
  destination,
  address,
  qrCodeValue,
  moving,
  className,
}) => (
  <section className={cn('panel overflow-hidden', className)}>
    <div className={cn('h-3', moving ? 'conveyor-bg' : 'bg-vanilla-300')} />
    <div className="p-5 flex items-center gap-4">
      <QRCodeSVG value={qrCodeValue} size={96} bgColor="#FFFFFF" fgColor="#302219" level="M" title={`QR code for ${packageNumber}`} className="shrink-0" />
      <div className="min-w-0">
        <p className="font-display font-bold text-lg">{packageNumber}</p>
        <p className="text-sm font-semibold">{destination}</p>
        {address && <p className="text-sm text-chocolate-600">{address}</p>}
        <p className="text-xs text-chocolate-600 mt-2">Scan to open this order on a phone.</p>
      </div>
    </div>
  </section>
);
