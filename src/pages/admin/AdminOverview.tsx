import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { api } from '@/services/api';
import { useRealtime } from '@/hooks/useRealtime';
import { NEXT_ACTION, useOrderActions } from '@/hooks/useOrderActions';
import { HqMaterial, HqOrder } from '@/types';
import { BrandIllustration } from '@/components/BrandIllustration';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState, LoadError, PageHeader, StatusBadge, StockMeter, summarizeItems } from '@/components/shared';
import { PageTransition, SkeletonCard } from '@/components/MotionPrimitives';
import { formatAge, dateInText, formatQty, shortBranch } from '@/lib/format';

export const AdminOverview: React.FC = () => {
  const navigate = useNavigate();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      setData(await api.hqGetOverview());
      setError(null);
    } catch (err: any) {
      setError(err.message);
    }
  };
  useEffect(() => {
    load();
  }, []);
  useRealtime((evt) => {
    if (evt !== 'notification:created') load();
  });
  const { busyId, advance } = useOrderActions(load);

  if (!data) return error ? <LoadError message={error} onRetry={load} /> : <SkeletonCard className="h-96" />;

  const queue: HqOrder[] = data.queue;
  const alerts: HqMaterial[] = data.alerts;
  const count = (s: string) => data.statusCounts[s] || 0;
  const outOfStock = alerts.filter((a) => a.stock_status === 'Out of Stock').length;

  const metrics = [
    { label: 'To approve', value: count('Order Placed'), to: '/admin/orders?tab=New' },
    { label: 'To pack and dispatch', value: count('Approved') + count('Preparing'), to: '/admin/orders?tab=Preparing' },
    { label: 'On the way', value: count('Dispatched'), to: '/admin/orders?tab=Dispatched' },
    { label: 'Running low or out', value: alerts.length, to: '/admin/inventory?stock=attention' },
  ];
  if (count('Approved') > 0 && !count('Preparing')) metrics[1].to = '/admin/orders?tab=Approved';

  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <PageTransition className="space-y-6">
      <PageHeader
        title={queue.length ? `${queue.length} ${queue.length === 1 ? 'order needs' : 'orders need'} you` : 'All orders are handled'}
        description={today}
      >
        <Button onClick={() => navigate('/admin/inventory?action=add-stock')}>
          <Plus className="w-4 h-4" /> Add stock
        </Button>
      </PageHeader>

      <section aria-label="At a glance" className="panel grid grid-cols-2 lg:grid-cols-4 overflow-hidden">
        {metrics.map((m, i) => (
          <Link
            key={m.label}
            to={m.to}
            className={`p-5 hover:bg-vanilla-100 border-vanilla-300 ${i % 2 ? 'border-l' : ''} ${i > 1 ? 'border-t lg:border-t-0' : ''} ${i === 2 ? 'lg:border-l' : ''}`}
          >
            <span className="block font-display font-bold text-4xl tabular-nums leading-none">{m.value}</span>
            <span className="block text-sm text-chocolate-600 mt-2">{m.label}</span>
          </Link>
        ))}
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-6 items-start">
        <section className="panel">
          <div className="px-5 pt-5 pb-3 flex items-baseline justify-between gap-3">
            <h2 className="section-title">Next up</h2>
            <Link to="/admin/orders" className="text-sm font-semibold text-caramel-brown hover:underline">All orders</Link>
          </div>
          {queue.length === 0 ? (
            <EmptyState image="delivery-success" title="Nothing waiting" hint="New branch orders appear here the moment they're placed." />
          ) : (
            <ul className="divide-y divide-vanilla-300">
              {queue.map((o) => (
                <li key={o.id} className="px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5">
                  <Link to={`/admin/orders?orderId=${o.id}`} className="flex-1 min-w-0 group">
                    <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <span className="font-bold group-hover:underline">{shortBranch(o.branch_name)}</span>
                      <span className="text-sm text-chocolate-600">{o.order_number}</span>
                      <StatusBadge status={o.status} />
                    </span>
                    <span className="block text-sm text-chocolate-700 mt-1">{summarizeItems(o.items)}</span>
                    <span className="block text-xs text-chocolate-500 mt-1">Placed {formatAge(o.created_at)} ago</span>
                  </Link>
                  <Button variant={o.status === 'Order Placed' ? 'primary' : 'outline'} disabled={busyId === o.id} onClick={() => advance(o)}>
                    {NEXT_ACTION[o.status]!.label}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel p-5">
          <h2 className="section-title">Restock soon</h2>
          <p className="text-sm text-chocolate-600">
            {alerts.length === 0 ? 'Everything is above its low-stock mark.' : `${outOfStock} out of stock, ${alerts.length - outOfStock} running low`}
          </p>
          <ul className="mt-3 divide-y divide-vanilla-300">
            {alerts.map((a) => (
              <li key={a.id} className="py-3 flex items-center gap-3">
                <BrandIllustration name={a.image_path} alt="" className="w-11 h-11 rounded-lg" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold truncate">{a.name}</p>
                  <StockMeter material={a} className="my-1.5 h-2" />
                  <p className={`text-xs ${a.stock_status === 'Out of Stock' ? 'text-rose-800 font-semibold' : 'text-chocolate-600'}`}>
                    {a.stock_status === 'Out of Stock' ? 'Out of stock' : `${formatQty(a.available_quantity, a.unit)} left`}
                    {!!a.reserved_quantity && `, ${formatQty(a.reserved_quantity, a.unit)} reserved`}
                  </p>
                </div>
                <Button size="sm" variant="outline" aria-label={`Add stock of ${a.name}`} onClick={() => navigate(`/admin/inventory?addStockId=${a.id}`)}>
                  Add
                </Button>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="panel overflow-hidden">
        <div className="px-5 pt-5 pb-2 flex items-baseline justify-between gap-3">
          <h2 className="section-title">Branches</h2>
          <Link to="/admin/branches" className="text-sm font-semibold text-caramel-brown hover:underline">Manage branches</Link>
        </div>
        <ul className="divide-y divide-vanilla-300">
          {data.branches.map((b: any) => (
            <li key={b.id}>
              <Link to={`/admin/branches/${b.id}`} className="px-5 py-3.5 flex items-center gap-4 hover:bg-vanilla-100">
                <BrandIllustration name="food-cart" alt="" className="w-11 h-11 rounded-lg" />
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-semibold">{shortBranch(b.name)} <span className="font-normal text-chocolate-600">{b.branch_code}</span></span>
                  <span className="block text-sm text-chocolate-600 truncate">{b.location}</span>
                </span>
                <span className="hidden sm:block text-sm text-chocolate-600 w-44">
                  {b.last_order_date ? `Last order ${dateInText(b.last_order_date)}` : 'No orders yet'}
                </span>
                <span className="text-sm w-20 text-right tabular-nums">
                  {b.status !== 'Active' ? <Badge tone="red">Inactive</Badge> : <><b>{b.pending_orders}</b> open</>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </PageTransition>
  );
};

export default AdminOverview;
