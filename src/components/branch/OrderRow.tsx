import React from 'react';
import { Link } from 'react-router-dom';
import { HqOrder } from '@/types';
import { OrderProgress, StatusBadge, summarizeItems } from '@/components/shared';
import { dateInText } from '@/lib/format';

export const OrderRow: React.FC<{ order: HqOrder }> = ({ order: o }) => (
  <Link to={`/branch/orders/${o.id}`} className="block px-5 py-4 hover:bg-vanilla-100 transition-colors">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm font-bold">{o.order_number}</p>
        <p className="text-sm text-chocolate-700 mt-0.5 line-clamp-2">{summarizeItems(o.items)}</p>
        <p className="text-xs text-chocolate-600 mt-1">
          {o.delivered_at ? `Delivered ${dateInText(o.delivered_at)}` : `Placed ${dateInText(o.created_at)}`}
        </p>
      </div>
      <StatusBadge status={o.status} />
    </div>
    {o.status !== 'Delivered' && <div className="mt-3 max-w-sm"><OrderProgress order={o} compact /></div>}
  </Link>
);
