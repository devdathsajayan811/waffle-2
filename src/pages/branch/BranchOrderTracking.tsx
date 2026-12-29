import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '@/services/api';
import { HqOrder } from '@/types';
import { useBasket } from '@/context/BasketContext';
import { useRealtime } from '@/hooks/useRealtime';
import { useOrderActions } from '@/hooks/useOrderActions';
import { OrderStatusTracker } from '@/components/ui/order-status-tracker';
import { PackageTrackerCard } from '@/components/ui/tracker-card';
import { Button } from '@/components/ui/button';
import { LoadError, OrderItemList, PhoneActionBar, PriceSummary, SubPageHeader, useFeedback } from '@/components/shared';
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

  const parent = { to: '/branch/orders', label: 'My orders' };
  if (!order) {
    return (
      <div className="space-y-5">
        <SubPageHeader title="Order" parent={parent} />
        {error ? <LoadError message={error} onRetry={load} /> : <SkeletonCard className="h-72" />}
      </div>
    );
  }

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

  // The one thing to do next: beside the status on larger screens, along the bottom edge on phones
  const action = (size?: 'lg') =>
    order.status === 'Dispatched' ? (
      <Button size="lg" variant="dark" disabled={busy} onClick={() => confirmReceipt(order)}>Confirm it&apos;s arrived</Button>
    ) : roleMayTransition(order.status, 'Cancelled', 'BRANCH') ? (
      <Button size={size} variant="danger" disabled={busy} onClick={() => cancel(order)}>Cancel order</Button>
    ) : null;
  const phoneAction = closed ? <Button size="lg" onClick={orderAgain}>Order these again</Button> : action('lg');

  return (
    <PageTransition className="space-y-4 md:space-y-5">
      <SubPageHeader title={order.order_number} parent={parent} description={`Placed ${dateInText(order.created_at)} by ${shortBranch(order.requested_by_name)}`}>
        {closed && <Button variant="outline" onClick={orderAgain}>Order these again</Button>}
      </SubPageHeader>

      {rejection && (
        <div className="p-4 md:px-5 rounded-[14px] bg-strawberry-pink text-rose-950 text-sm">
          <p className="font-bold">Reason from the warehouse</p>
          <p className="mt-0.5">{rejection}</p>
        </div>
      )}

      <OrderStatusTracker order={order}>{action()}</OrderStatusTracker>
      {phoneAction && <PhoneActionBar><div className="grid">{phoneAction}</div></PhoneActionBar>}

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-5 items-start">
        <section className="panel p-4 md:p-6">
          <h2 className="section-title mb-1">Items</h2>
          <OrderItemList items={order.items} />
          <PriceSummary amounts={order} className="mt-3 pt-4 border-t border-vanilla-300" />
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
