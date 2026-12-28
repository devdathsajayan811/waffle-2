import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import { HqOrder } from '@/types';
import { useRealtime } from '@/hooks/useRealtime';
import { Button } from '@/components/ui/button';
import { EmptyState, FilterTabs, LoadError, PageHeader } from '@/components/shared';
import { OrderRow } from '@/components/branch/OrderRow';
import { PageTransition, SkeletonCard } from '@/components/MotionPrimitives';
import { OPEN_STATUSES } from '../../../shared/rules';

type Tab = 'all' | 'open' | 'arriving' | 'done' | 'cancelled';
const MATCH: Record<Tab, (o: HqOrder) => boolean> = {
  all: () => true,
  open: (o) => OPEN_STATUSES.includes(o.status) && o.status !== 'Dispatched',
  arriving: (o) => o.status === 'Dispatched',
  done: (o) => o.status === 'Delivered',
  cancelled: (o) => o.status === 'Cancelled' || o.status === 'Rejected',
};
const LABELS: Array<[Tab, string]> = [
  ['all', 'All'],
  ['open', 'At the warehouse'],
  ['arriving', 'On the way'],
  ['done', 'Delivered'],
  ['cancelled', 'Cancelled'],
];

export const BranchOrders: React.FC = () => {
  const navigate = useNavigate();
  const [orders, setOrders] = useState<HqOrder[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('all');

  const load = async () => {
    try {
      setOrders(await api.hqGetOrders());
      setError(null);
    } catch (err: any) {
      setError(err.message);
    }
  };
  useEffect(() => {
    load();
  }, []);
  useRealtime((evt) => {
    if (evt === 'order:updated' || evt === 'focus:revalidate') load();
  });

  const shown = (orders || []).filter(MATCH[tab]);

  return (
    <PageTransition className="space-y-5">
      <PageHeader title="My orders">
        <Button onClick={() => navigate('/branch/order-materials')}>Order materials</Button>
      </PageHeader>
      <FilterTabs
        label="Filter orders"
        value={tab}
        onChange={setTab}
        options={LABELS.map(([value, label]) => ({ value, label, count: orders?.filter(MATCH[value]).length }))}
      />
      {error && <LoadError message={error} onRetry={load} />}
      {!orders ? (
        !error && <SkeletonCard className="h-64" />
      ) : (
        <div className="panel overflow-hidden divide-y divide-vanilla-300">
          {shown.length === 0 ? <EmptyState title="No orders here" /> : shown.map((o) => <OrderRow key={o.id} order={o} />)}
        </div>
      )}
    </PageTransition>
  );
};

export default BranchOrders;
