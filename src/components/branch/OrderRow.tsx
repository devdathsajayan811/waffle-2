import React from 'react';
import { Link } from 'react-router-dom';
import { HqOrder } from '@/types';
import { OrderProgress, StatusBadge, summarizeItems } from '@/components/shared';
import { dateInText, formatMoney } from '@/lib/format';
import { OPEN_STATUSES } from '../../../shared/rules';

export const OrderRow: React.FC<{ order: HqOrder }> = ({ order: o }) => (
  <Link to={`/branch/orders/${o.id}`} className="block px-4 md:px-5 py-4 hover:bg-vanilla-100 transition-colors">
    <div className="flex items-start justify-between gap-3">
      <p className="font-bold md:text-sm pt-0.5">{o.order_number}</p>
      <StatusBadge status={o.status} />
    </div>
    <p className="text-sm text-chocolate-700 mt-1 line-clamp-3 md:line-clamp-2 md:pr-24">{summarizeItems(o.items)}</p>
    <p className="text-xs text-chocolate-600 mt-1">
      {o.delivered_at ? `Delivered ${dateInText(o.delivered_at)}` : `Placed ${dateInText(o.created_at)}`}
      {typeof o.total_paise === 'number' && `, ${formatMoney(o.total_paise)}`}
    </p>
    {OPEN_STATUSES.includes(o.status) && <div className="mt-3"><OrderProgress order={o} compact /></div>}
  </Link>
);

/** Separate cards on phones, one ruled list on larger screens. */
export const OrderList: React.FC<{ orders: HqOrder[] }> = ({ orders }) => (
  <ul className="max-md:space-y-3 md:bg-milk-white md:rounded-[20px] md:border md:border-vanilla-300 md:divide-y md:divide-vanilla-300 md:overflow-hidden">
    {orders.map((o) => (
      <li key={o.id} className="max-md:bg-milk-white max-md:rounded-[20px] max-md:border max-md:border-vanilla-300 max-md:overflow-hidden"><OrderRow order={o} /></li>
    ))}
  </ul>
);
