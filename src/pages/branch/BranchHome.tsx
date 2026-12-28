import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useBasket } from '@/context/BasketContext';
import { api } from '@/services/api';
import { HqOrder, HqOrderItem } from '@/types';
import { useRealtime } from '@/hooks/useRealtime';
import { useOrderActions } from '@/hooks/useOrderActions';
import { BrandIllustration } from '@/components/BrandIllustration';
import { Button } from '@/components/ui/button';
import { EmptyState, LoadError, summarizeItems, useFeedback } from '@/components/shared';
import { OrderRow } from '@/components/branch/OrderRow';
import { PageTransition, SkeletonCard } from '@/components/MotionPrimitives';
import { dateInText, formatQty, shortBranch } from '@/lib/format';
import { OPEN_STATUSES } from '../../../shared/rules';

export const BranchHome: React.FC = () => {
  const { user } = useAuth();
  const { liveMaterials, lines, addToBasket, setDrawerOpen } = useBasket();
  const { toast } = useFeedback();
  const navigate = useNavigate();
  const [orders, setOrders] = useState<HqOrder[] | null>(null);
  const [error, setError] = useState<string | null>(null);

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
  const { busyId, confirmReceipt } = useOrderActions(load);

  const arriving = (orders || []).filter((o) => o.status === 'Dispatched');
  const open = (orders || []).filter((o) => OPEN_STATUSES.includes(o.status) && o.status !== 'Dispatched');
  const recent = [...open, ...(orders || []).filter((o) => o.status === 'Delivered')].slice(0, 4);

  // What this branch ordered most recently, in the amount it ordered then
  const usual = useMemo(() => {
    const seen = new Map<number, HqOrderItem>();
    for (const o of orders || []) {
      if (o.status === 'Cancelled' || o.status === 'Rejected') continue;
      for (const it of o.items) if (!seen.has(it.material_id)) seen.set(it.material_id, it);
    }
    return [...seen.values()]
      .map((it) => ({ it, live: liveMaterials.find((m) => m.id === it.material_id) }))
      .filter((x) => x.live)
      .slice(0, 5);
  }, [orders, liveMaterials]);

  return (
    <PageTransition className="space-y-8">
      {arriving.length > 0 ? (
        <div className="space-y-4">
          {arriving.map((o) => (
            <section key={o.id} className="rounded-2xl bg-ice-blue p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center gap-5 sm:gap-8">
              <BrandIllustration name="delivery-vehicle" alt="" className="w-28 h-28 shrink-0" />
              <div className="flex-1 min-w-0">
                <h1 className="page-title">{o.order_number} is on the way</h1>
                <p className="text-sm text-chocolate-800 mt-1.5">{summarizeItems(o.items)}</p>
                <p className="text-sm text-chocolate-700 mt-0.5">Left the warehouse {dateInText(o.dispatched_at)}</p>
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                <Button variant="outline" onClick={() => navigate(`/branch/orders/${o.id}`)}>Check the list</Button>
                <Button variant="dark" disabled={busyId === o.id} onClick={() => confirmReceipt(o)}>It&apos;s arrived</Button>
              </div>
            </section>
          ))}
        </div>
      ) : (
        <section className="waffle-grid rounded-2xl p-5 sm:p-8 flex items-center justify-between gap-8">
          <div className="max-w-md rounded-xl bg-milk-white p-5 sm:p-6">
            <h1 className="page-title">What does {shortBranch(user?.branch_name)} need today?</h1>
            <p className="text-sm text-chocolate-600 mt-1.5">Order from the central warehouse and we&apos;ll send it to {user?.branch_location || 'your cart'}.</p>
            <Button size="lg" variant="dark" className="mt-4" onClick={() => navigate('/branch/order-materials')}>Order materials</Button>
          </div>
          <BrandIllustration name="golden-waffle" alt="" className="hidden md:block w-44 h-44 mr-8 rounded-3xl" />
        </section>
      )}

      {error && <LoadError message={error} onRetry={load} />}

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px] gap-6 items-start">
        <section>
          <div className="flex items-baseline justify-between mb-3">
            <h2 className="section-title">Your orders</h2>
            <Link to="/branch/orders" className="text-sm font-semibold text-caramel-brown hover:underline">See all</Link>
          </div>
          {!orders ? (
            !error && <SkeletonCard className="h-48" />
          ) : (
            <div className="panel overflow-hidden divide-y divide-vanilla-300">
              {recent.length === 0 ? (
                <EmptyState title={arriving.length ? 'No other orders' : 'No orders yet'} hint="Orders you place show up here with their progress." />
              ) : (
                recent.map((o) => <OrderRow key={o.id} order={o} />)
              )}
            </div>
          )}
        </section>

        {usual.length > 0 && (
          <section>
            <h2 className="section-title mb-3">Order again</h2>
            <ul className="panel divide-y divide-vanilla-300">
              {usual.map(({ it, live }) => {
                const m = live!;
                const inBasket = lines.find((l) => l.material_id === m.id);
                const qty = Math.min(it.quantity, m.orderable_quantity);
                return (
                  <li key={m.id} className="px-4 py-3 flex items-center gap-3">
                    <BrandIllustration name={m.image_path} alt="" className="w-11 h-11 rounded-lg shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold leading-snug">{m.name}</p>
                      <p className="text-sm text-chocolate-600">
                        {m.orderable_quantity <= 0 ? 'Out of stock' : `${formatQty(m.orderable_quantity, m.unit)} available`}
                      </p>
                    </div>
                    {inBasket ? (
                      <Button size="sm" variant="ghost" onClick={() => setDrawerOpen(true)}>In basket</Button>
                    ) : (
                      m.orderable_quantity > 0 && (
                        <Button
                          size="sm"
                          variant="outline"
                          aria-label={`Add ${formatQty(qty, m.unit)} of ${m.name}`}
                          onClick={() => {
                            const added = addToBasket(m, qty);
                            if (added) toast(`${formatQty(added, m.unit)} of ${m.name} added to your basket.`);
                          }}
                        >
                          Add {formatQty(qty, m.unit)}
                        </Button>
                      )
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </PageTransition>
  );
};

export default BranchHome;
