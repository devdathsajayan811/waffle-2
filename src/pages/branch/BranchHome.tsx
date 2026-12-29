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
import { OrderList } from '@/components/branch/OrderRow';
import { PageTransition, SkeletonCard } from '@/components/MotionPrimitives';
import { dateInText, formatQty, shortBranch } from '@/lib/format';
import { cn } from '@/lib/utils';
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
    <PageTransition className="space-y-6 md:space-y-8">
      {arriving.length > 0 ? (
        <div className="space-y-4">
          {arriving.map((o) => (
            <section key={o.id} className="rounded-[20px] bg-ice-blue p-4 md:p-9 md:flex items-center gap-9">
              <div className="flex-1 min-w-0 flex items-center gap-4 md:gap-9">
                <BrandIllustration name="delivery-vehicle" alt="" className="w-20 h-20 md:w-[148px] md:h-[148px] picture md:rounded-[20px] p-1.5 md:p-3 shrink-0" />
                <div className="min-w-0">
                  <h1 className="page-title max-md:text-xl">{o.order_number} is on the way</h1>
                  <p className="hidden md:block text-sm text-chocolate-700 mt-2">{summarizeItems(o.items)}</p>
                  <p className="text-xs md:text-sm font-semibold mt-1 md:mt-2">Left the warehouse {dateInText(o.dispatched_at)}</p>
                </div>
              </div>
              <p className="md:hidden text-sm text-chocolate-700 mt-3">{summarizeItems(o.items)}</p>
              <div className="flex gap-2.5 md:gap-4 shrink-0 max-md:mt-4 max-md:[&>button]:flex-1">
                <Button variant="outline" onClick={() => navigate(`/branch/orders/${o.id}`)}>Check the list</Button>
                <Button variant="dark" disabled={busyId === o.id} onClick={() => confirmReceipt(o)}>It&apos;s arrived</Button>
              </div>
            </section>
          ))}
        </div>
      ) : (
        <section className="waffle-grid relative rounded-[20px] md:rounded-3xl p-3.5 md:p-9 overflow-hidden">
          <span className="absolute right-[-52px] md:right-14 top-1/2 -translate-y-1/2 w-[168px] h-[168px] md:w-60 md:h-60 rounded-full border-[10px] md:border-[12px] border-milk-white bg-vanilla-200 overflow-hidden">
            <BrandIllustration name="golden-waffle" alt="" className="w-full h-full object-cover scale-110" />
          </span>
          <div className="relative w-[68%] md:w-[520px] md:max-w-[62%] rounded-[18px] md:rounded-[20px] bg-milk-white p-4 md:p-8">
            <h1 className="page-title max-md:text-xl">What does {shortBranch(user?.branch_name)} need today?</h1>
            <p className="text-sm text-chocolate-600 mt-2">
              <span className="hidden md:inline">Order from the central warehouse and we</span>
              <span className="md:hidden">We</span>&apos;ll send it to {user?.branch_location || 'your cart'}.
            </p>
            <Button variant="dark" className="mt-3 md:mt-5 md:h-14 md:px-[26px] md:text-base" onClick={() => navigate('/branch/order-materials')}>Order materials</Button>
          </div>
        </section>
      )}

      {error && <LoadError message={error} onRetry={load} />}

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_420px] gap-7 items-start">
        <section className="min-w-0">
          <div className="flex items-baseline justify-between mb-3">
            <h2 className="section-title">Your orders</h2>
            {!!orders?.length && <Link to="/branch/orders" className="text-sm font-bold text-caramel-brown hover:underline py-3 -my-3">See all</Link>}
          </div>
          {!orders ? (
            !error && <SkeletonCard className="h-48" />
          ) : recent.length === 0 ? (
            <div className="panel">
              <EmptyState title={arriving.length ? 'No other orders' : 'No orders yet'} hint="Orders you place show up here with their progress." />
            </div>
          ) : (
            <OrderList orders={recent} />
          )}
        </section>

        {orders?.length === 0 && (
          <section className="max-lg:order-first min-w-0">
            <h2 className="section-title mb-3">Getting started</h2>
            <ol className="panel px-4 md:px-5 divide-y divide-vanilla-300">
              {(
                [
                  ['Choose your own password', 'The starting one came from the warehouse.', 'Change', '/branch/profile#change-password'],
                  ['Place your first order', "See what's in stock right now.", 'Order', '/branch/order-materials'],
                  ['Confirm it when it arrives', 'Check the items, then tell us.', null, ''],
                ] as const
              ).map(([title, hint, action, to], i) => (
                <li key={title} className="py-4 flex items-center gap-3.5">
                  <span aria-hidden className={cn('w-8 h-8 shrink-0 rounded-full text-sm font-bold flex items-center justify-center', i === 0 ? 'bg-waffle-yellow' : 'bg-vanilla-200')}>{i + 1}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-bold">{title}</span>
                    <span className="block text-xs text-chocolate-600 mt-0.5">{hint}</span>
                  </span>
                  {action && <Button size="sm" variant="outline" aria-label={`${action}: ${title}`} onClick={() => navigate(to)}>{action}</Button>}
                </li>
              ))}
            </ol>
          </section>
        )}

        {usual.length > 0 && (
          <section className="max-lg:order-first min-w-0">
            <h2 className="section-title mb-3">Order again</h2>
            {/* A row of cards to swipe on phones, a list beside the orders on larger screens */}
            <ul className="max-md:flex max-md:gap-3 max-md:overflow-x-auto no-scrollbar max-md:-mx-4 max-md:px-4 md:bg-milk-white md:border md:border-vanilla-300 md:rounded-[20px] md:divide-y md:divide-vanilla-300">
              {usual.map(({ it, live }) => {
                const m = live!;
                const inBasket = lines.find((l) => l.material_id === m.id);
                const qty = Math.min(it.quantity, m.orderable_quantity);
                const out = m.orderable_quantity <= 0;
                return (
                  <li
                    key={m.id}
                    className="flex max-md:flex-col max-md:w-[158px] max-md:shrink-0 max-md:p-3 max-md:rounded-[20px] max-md:border max-md:border-vanilla-300 max-md:bg-milk-white md:items-center gap-2.5 md:gap-3.5 md:px-4 md:py-3.5"
                  >
                    <BrandIllustration name={m.image_path} alt="" className="w-[72px] h-[72px] md:w-12 md:h-12 picture shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold leading-snug">{m.name}</p>
                      <p className={cn('text-xs md:text-sm mt-0.5', out ? 'text-rose-800' : 'text-chocolate-600')}>
                        {out ? 'Out of stock' : `${formatQty(m.orderable_quantity, m.unit)} available`}
                      </p>
                    </div>
                    {inBasket ? (
                      <Button size="sm" variant="ghost" onClick={() => setDrawerOpen(true)}>In basket</Button>
                    ) : (
                      !out && (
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
