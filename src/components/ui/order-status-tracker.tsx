import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { BrandIllustration } from '../BrandIllustration';
import { Badge } from './badge';

export interface OrderStatusItem {
  material_id: number;
  material_name: string;
  quantity: number;
  unit: string;
  image_path?: string | null;
}

export interface OrderStatusTrackerProps {
  orderId: string;
  branchId: string;
  branchName: string;
  status: string;
  orderPlacedAt: string;
  dispatchedAt?: string | null;
  deliveredAt?: string | null;
  items: OrderStatusItem[];
  onTrackClick?: () => void;
  trackLabel?: string;
  className?: string;
}

function getStatusVisual(status: string) {
  switch (status) {
    case 'Order Placed':
      return {
        image: 'ingredient-crates',
        heading: 'Your order is confirmed.',
        desc: 'We received your request and reserved these ingredients in our central stockroom.',
        tone: 'orange' as const,
      };
    case 'Approved':
      return {
        image: 'delivery-success',
        heading: 'Order approved!',
        desc: 'Our warehouse team has approved your order and queued it for packing.',
        tone: 'orange' as const,
      };
    case 'Preparing':
      return {
        image: 'delivery-boxes',
        heading: "We're packing your ingredients.",
        desc: 'Your raw materials are being picked and packed for dispatch.',
        tone: 'orange' as const,
      };
    case 'Dispatched':
      return {
        image: 'delivery-vehicle',
        heading: 'Your ingredients are on the way.',
        desc: 'This batch has left the central warehouse and is heading to your cart.',
        tone: 'blue' as const,
      };
    case 'Delivered':
      return {
        image: 'delivery-success',
        heading: 'Delivered to your cart!',
        desc: 'All ingredients were confirmed received. Ready for the waffle rush!',
        tone: 'green' as const,
      };
    case 'Cancelled':
      return {
        image: 'empty-stock',
        heading: 'Order cancelled',
        desc: 'Reserved stock has been returned to the shared central inventory.',
        tone: 'red' as const,
      };
    case 'Rejected':
      return {
        image: 'empty-stock',
        heading: 'Order rejected',
        desc: 'The central warehouse declined this order and released all reserved stock.',
        tone: 'red' as const,
      };
    default:
      return {
        image: 'delivery-boxes',
        heading: status,
        desc: 'Tracking your Waffle & Whisk supply order.',
        tone: 'neutral' as const,
      };
  }
}

export const OrderStatusTracker: React.FC<OrderStatusTrackerProps> = ({
  orderId,
  branchId,
  branchName,
  status,
  orderPlacedAt,
  dispatchedAt,
  deliveredAt,
  items,
  onTrackClick,
  trackLabel = 'View Tracking Timeline',
  className,
}) => {
  const reduce = useReducedMotion();
  const vis = getStatusVisual(status);

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className={cn(
        'bg-milk-white rounded-[22px] border border-vanilla-300/80 p-5 sm:p-6 shadow-soft space-y-5',
        className
      )}
    >
      {/* Status Illustration & Headline */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-4 border-b border-vanilla-200">
        <div className="w-20 h-20 rounded-2xl bg-vanilla-100 border border-vanilla-200 p-2 shrink-0 overflow-hidden mx-auto sm:mx-0">
          <BrandIllustration name={vis.image} alt={vis.heading} className="w-full h-full rounded-xl" />
        </div>
        <div className="text-center sm:text-left space-y-1 flex-1">
          <div className="flex items-center justify-center sm:justify-start gap-2">
            <Badge tone={vis.tone}>{status}</Badge>
            <span className="text-xs font-bold text-chocolate-500">{orderId}</span>
          </div>
          <h3 className="font-display font-bold text-xl text-chocolate-900">{vis.heading}</h3>
          <p className="text-xs text-chocolate-600">{vis.desc}</p>
        </div>
      </div>

      {/* Multi-Item Ordered Ingredients */}
      <div className="space-y-2">
        <p className="text-xs font-bold text-chocolate-500">Ordered Materials ({items.length})</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {items.map((item, idx) => (
            <motion.div
              key={`${item.material_id}-${idx}`}
              initial={reduce ? false : { opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: reduce ? 0 : idx * 0.04, duration: 0.2 }}
              className="p-3 rounded-2xl bg-vanilla-100/70 border border-vanilla-200 flex items-center justify-between gap-3"
            >
              <div className="flex items-center space-x-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-milk-white border border-vanilla-200 p-0.5 shrink-0 overflow-hidden">
                  <BrandIllustration name={item.image_path || 'premix'} alt={item.material_name} className="w-full h-full rounded-lg" />
                </div>
                <span className="text-xs font-bold text-chocolate-900 truncate">{item.material_name}</span>
              </div>
              <span className="text-xs font-extrabold text-caramel-brown tabular-nums shrink-0">
                {item.quantity} {item.unit}
              </span>
            </motion.div>
          ))}
        </div>
      </div>

      {/* Summary Details (No invented delivery dates, no retail prices) */}
      <div className="rounded-2xl bg-vanilla-100/60 border border-vanilla-200 p-4 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
        <div>
          <span className="text-[11px] text-chocolate-400 block">Order ID</span>
          <span className="font-bold text-chocolate-900">{orderId}</span>
        </div>
        <div>
          <span className="text-[11px] text-chocolate-400 block">Branch</span>
          <span className="font-bold text-chocolate-900">{branchName} ({branchId})</span>
        </div>
        <div>
          <span className="text-[11px] text-chocolate-400 block">Distinct Ingredients</span>
          <span className="font-bold text-chocolate-900 tabular-nums">{items.length} items</span>
        </div>
        <div>
          <span className="text-[11px] text-chocolate-400 block">Order Placed</span>
          <span className="font-semibold text-chocolate-800">{new Date(orderPlacedAt).toLocaleString()}</span>
        </div>
        {dispatchedAt && (
          <div>
            <span className="text-[11px] text-chocolate-400 block">Dispatched</span>
            <span className="font-semibold text-chocolate-800">{new Date(dispatchedAt).toLocaleString()}</span>
          </div>
        )}
        {deliveredAt && (
          <div>
            <span className="text-[11px] text-chocolate-400 block">Delivered</span>
            <span className="font-semibold text-emerald-800">{new Date(deliveredAt).toLocaleString()}</span>
          </div>
        )}
      </div>

      {onTrackClick && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onTrackClick}
            className="px-4 py-2.5 rounded-btn bg-waffle-yellow hover:bg-honey-orange text-chocolate-900 text-xs font-extrabold inline-flex items-center space-x-1.5 transition-colors"
          >
            <span>{trackLabel}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </motion.div>
  );
};
