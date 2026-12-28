import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { api } from '@/services/api';
import { HqOrder } from '@/types';
import { useBasket } from '@/context/BasketContext';
import { useRealtime } from '@/hooks/useRealtime';
import { useOrderActions } from '@/hooks/useOrderActions';
import { OrderStatusTracker } from '@/components/ui/order-status-tracker';
import { PackageTrackerCard } from '@/components/ui/tracker-card';
import { Button } from '@/components/ui/button';
import { LoadError, Notice, OrderItemList, useFeedback } from '@/components/shared';
import { PageTransition, SkeletonCard } from '@/components/MotionPrimitives';
import { dateInText, shortBranch } from '@/lib/format';
import { roleMayTransition } from '../../../shared/rules';

export const BranchOrderTracking: React.FC = () => {
  const { id } = useParams();
  const { liveMaterials, addToBasket, setDrawerOpen } = useBasket();
  const { toast } = useFeedback();
  const [order, setOrder] = useState<HqOrder | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      setOrder(await api.hqGetOrder(id!));
      setError(null);
    } catch (err: any) {
      setError(err.message);
    }
  };
  useEffect(() => {
    setOrder(null);
    load();
  }, [id]);
  useRealtime((evt, data) => {
    if ((evt === 'order:updated' && (!data?.order_id || String(data.order_id) === id)) || evt === 'focus:revalidate') load();
  });
  const { busyId, cancel, confirmReceipt } = useOrderActions(setOrder);

  const back = (
    <Link to="/branch/orders" className="inline-flex items-center gap-1.5 text-sm font-semibold text-chocolate-600 hover:text-dark-chocolate">
      <ArrowLeft className="w-4 h-4" /> My orders
    </Link>
  );
  if (!order) return <div className="space-y-5">{back}{error ? <LoadError message={error} onRetry={load} /> : <SkeletonCard className="h-72" />}</div>;

  const busy = busyId === order.id;
  const closed = ['Delivered', 'Cancelled', 'Rejected'].includes(order.status);
  const rejection = order.status === 'Rejected' && order.history?.find((h) => h.updated_status === 'Rejected')?.notes;

  const orderAgain = () => {
    let missed = 0;
    for (const it of order.items) {
      const m = liveMaterials.find((x) => x.id === it.material_id);
      if (!m || addToBasket(m, it.quantity) < it.quantity) missed++;
    }
    if (missed) toast(`${missed} of ${order.items.length} items couldn't be added in full because of current stock.`, 'error');
    setDrawerOpen(true);
  };

  return (
    <PageTransition className="space-y-5">
      {back}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">{order.order_number}</h1>
          <p className="text-sm text-chocolate-600 mt-1">Placed {dateInText(order.created_at)} by {shortBranch(order.requested_by_name)}</p>
        </div>
        {closed && <Button variant="outline" onClick={orderAgain}>Order these again</Button>}
      </div>

      {rejection && <Notice>Reason from the warehouse: {rejection}</Notice>}

      <OrderStatusTracker order={order}>
        {order.status === 'Dispatched' && (
          <Button size="lg" variant="dark" disabled={busy} onClick={() => confirmReceipt(order)}>Confirm it&apos;s arrived</Button>
        )}
        {roleMayTransition(order.status, 'Cancelled', 'BRANCH') && (
          <Button variant="danger" disabled={busy} onClick={() => cancel(order)}>Cancel order</Button>
        )}
      </OrderStatusTracker>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-5 items-start">
        <section className="panel p-5">
          <h2 className="section-title mb-1">Items</h2>
          <OrderItemList items={order.items} />
          {order.notes && (
            <div className="mt-3 pt-4 border-t border-vanilla-300">
              <p className="text-sm font-semibold">Your note</p>
              <p className="text-sm text-chocolate-700 whitespace-pre-line">{order.notes}</p>
            </div>
          )}
        </section>
        <PackageTrackerCard
          packageNumber={order.order_number}
          destination={`${shortBranch(order.branch_name)} (${order.branch_code})`}
          address={order.branch_location}
          qrCodeValue={`${window.location.origin}/branch/orders/${order.id}`}
          moving={order.status === 'Dispatched'}
        />
      </div>
    </PageTransition>
  );
};

export default BranchOrderTracking;
