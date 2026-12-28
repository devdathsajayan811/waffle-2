import React from 'react';
import { cn } from '@/lib/utils';
import { HqOrder, HqOrderStatus } from '@/types';
import { BrandIllustration } from '../BrandIllustration';
import { OrderProgress } from '../shared';

const VISUALS: Record<HqOrderStatus, { image: string; heading: string; text: string }> = {
  'Order Placed': {
    image: 'ingredient-crates',
    heading: 'Waiting for the warehouse to approve',
    text: 'Your items are reserved, so no other branch can take them.',
  },
  Approved: { image: 'ingredient-crates', heading: 'Approved', text: 'The warehouse will start packing it next.' },
  Preparing: { image: 'delivery-boxes', heading: 'Being packed', text: "We'll let you know when it leaves the warehouse." },
  Dispatched: {
    image: 'delivery-vehicle',
    heading: 'On the way to you',
    text: 'Check the items against the list when they arrive, then confirm.',
  },
  Delivered: { image: 'delivery-success', heading: 'Delivered', text: 'This order is complete.' },
  Cancelled: { image: 'empty-stock', heading: 'You cancelled this order', text: 'Its items are available to all branches again.' },
  Rejected: { image: 'empty-stock', heading: "The warehouse couldn't take this order", text: 'Its items are no longer reserved.' },
};

/** Where an order stands, in words and as a five-step progress line. */
export const OrderStatusTracker: React.FC<{ order: HqOrder; className?: string; children?: React.ReactNode }> = ({
  order,
  className,
  children,
}) => {
  const v = VISUALS[order.status];
  return (
    <section className={cn('panel overflow-hidden', className)}>
      <div className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6">
        <BrandIllustration name={v.image} alt="" className="w-24 h-24 shrink-0" />
        <div className="flex-1 min-w-0">
          <h2 className="font-display font-bold text-xl text-dark-chocolate">{v.heading}</h2>
          <p className="text-sm text-chocolate-600 mt-1">{v.text}</p>
        </div>
        {children && <div className="shrink-0">{children}</div>}
      </div>
      {order.status !== 'Cancelled' && order.status !== 'Rejected' && (
        <div className="px-5 sm:px-6 py-5 border-t border-vanilla-300">
          <OrderProgress order={order} />
        </div>
      )}
    </section>
  );
};
