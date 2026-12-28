import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { QRCodeSVG } from 'qrcode.react';
import { ArrowRight, Store } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Badge } from './badge';

export interface PackageTrackerCardProps {
  status: string;
  packageNumber: string;
  destination: string;
  destinationFlag?: React.ReactNode;
  date: string;
  qrCodeValue: string;
  packageImage?: string;
  onTrackClick?: () => void;
  className?: string;
}

function statusTone(status: string): 'green' | 'orange' | 'red' | 'blue' | 'neutral' {
  if (status === 'Delivered') return 'green';
  if (status === 'Dispatched') return 'blue';
  if (status === 'Order Placed' || status === 'Approved' || status === 'Preparing') return 'orange';
  if (status === 'Cancelled' || status === 'Rejected') return 'red';
  return 'neutral';
}

export const PackageTrackerCard: React.FC<PackageTrackerCardProps> = ({
  status,
  packageNumber,
  destination,
  destinationFlag,
  date,
  qrCodeValue,
  packageImage = '/assets/delivery-boxes.svg',
  onTrackClick,
  className,
}) => {
  const reduce = useReducedMotion();

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      className={cn(
        'bg-milk-white rounded-[22px] border border-vanilla-300/90 shadow-soft overflow-hidden flex flex-col justify-between',
        className
      )}
    >
      {/* Top Animated Conveyor Visual Strip */}
      <div className="conveyor-bg px-5 pt-4 pb-3 border-b border-vanilla-200 relative flex items-center justify-between gap-3">
        <div className="space-y-1.5 min-w-0">
          <Badge tone={statusTone(status)}>{status}</Badge>
          <p className="font-display font-bold text-lg text-chocolate-900 tracking-tight truncate">
            {packageNumber}
          </p>
          <p className="text-[11px] font-semibold text-chocolate-500">{date}</p>
        </div>

        <motion.div
          animate={reduce || status !== 'Dispatched' ? undefined : { y: [0, -3, 0] }}
          transition={{ repeat: Infinity, duration: 2.2, ease: 'easeInOut' }}
          className="w-20 h-20 rounded-2xl bg-milk-white/95 border border-vanilla-300/80 p-1.5 shrink-0 shadow-sm overflow-hidden"
        >
          <img
            src={packageImage}
            alt="Waffle & Whisk ingredient delivery"
            className="w-full h-full object-contain"
          />
        </motion.div>
      </div>

      {/* Bottom Destination + QR + Track Action */}
      <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
        <div className="space-y-2.5 min-w-0 flex-1">
          <div className="flex items-center space-x-2">
            <span className="w-7 h-7 rounded-lg bg-waffle-100 text-caramel-brown flex items-center justify-center shrink-0">
              {destinationFlag || <Store className="w-4 h-4" />}
            </span>
            <div className="min-w-0">
              <span className="text-[10px] font-bold text-chocolate-400 uppercase block">Destination</span>
              <span className="text-xs font-bold text-chocolate-900 truncate block">{destination}</span>
            </div>
          </div>

          {onTrackClick && (
            <button
              type="button"
              onClick={onTrackClick}
              className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-[10px] bg-waffle-yellow hover:bg-honey-orange text-chocolate-900 text-xs font-extrabold transition-colors"
            >
              <span>Track Order</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="p-1.5 rounded-xl bg-milk-white border border-vanilla-300 shrink-0" title="Order Tracking QR">
          <QRCodeSVG
            value={qrCodeValue}
            size={64}
            bgColor="#FFFFFF"
            fgColor="#302219"
            level="M"
            includeMargin
          />
        </div>
      </div>
    </motion.div>
  );
};
