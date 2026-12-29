import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import { useRealtime } from '@/hooks/useRealtime';
import { NEXT_ACTION, useOrderActions } from '@/hooks/useOrderActions';
import { HqMaterial, HqOrder } from '@/types';
import { AdminSearch } from '@/components/admin/AdminLayout';
import { BrandIllustration } from '@/components/BrandIllustration';
import { Icon } from '@/components/Icon';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState, LoadError, PageHeader, StatusBadge, StockMeter, summarizeItems } from '@/components/shared';
import { PageTransition, SkeletonCard } from '@/components/MotionPrimitives';
import { formatAge, dateInText, formatQty, shortBranch } from '@/lib/format';
import { cn } from '@/lib/utils';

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
    { label: 'To approve', value: count('Order Placed'), to: '/admin/orders?tab=todo' },
    { label: 'To pack and dispatch', value: count('Approved') + count('Preparing'), to: '/admin/orders?tab=todo' },
    { label: 'On the way', value: count('Dispatched'), to: '/admin/orders?tab=way' },
    { label: 'Running low or out', value: alerts.length, to: '/admin/inventory?stock=attention', alert: alerts.length > 0 },
  ];

  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <PageTransition className="space-y-5 md:space-y-6">
      <AdminSearch className="md:hidden" />
      <div className="md:!mt-0">
        <PageHeader
          title={queue.length ? `${queue.length} ${queue.length === 1 ? 'order needs' : 'orders need'} you` : 'All orders are handled'}
          description={today}
        >
          <Button onClick={() => navigate('/admin/inventory?action=add-stock')}>
            <Icon name="plus" className="max-md:hidden" /> Add stock
          </Button>
        </PageHeader>
        <p className="md:hidden text-sm text-chocolate-600">{today}</p>
      </div>
      {error && <LoadError message={error} onRetry={load} />}

      <section
        aria-label="At a glance"
        className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 md:gap-0 md:bg-milk-white md:rounded-[20px] md:border md:border-vanilla-300 md:overflow-hidden"
      >
        {metrics.map((m, i) => (
          <Link
            key={m.label}
            to={m.to}
            className={cn(
              'p-4 md:p-6 max-md:rounded-[20px] max-md:bg-milk-white max-md:border border-vanilla-300 hover:bg-vanilla-100',
              i % 2 && 'md:border-l',
              i > 1 && 'md:max-lg:border-t',
              i === 2 && 'lg:border-l'
            )}
          >
            <span className={cn('block font-display font-bold text-[28px] md:text-[40px] tabular-nums leading-none', m.alert && 'text-rose-900')}>{m.value}</span>
            <span className="block text-sm text-chocolate-600 mt-2">{m.label}</span>
          </Link>
        ))}
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_400px] gap-6 items-start">
        <section className="md:bg-milk-white md:border md:border-vanilla-300 md:rounded-[20px] min-w-0">
          <div className="md:px-6 md:pt-6 pb-3 flex items-baseline justify-between gap-3">
            <h2 className="section-title">Next up</h2>
            <Link to="/admin/orders" className="text-sm font-bold text-caramel-brown hover:underline py-3 -my-3">All orders</Link>
          </div>
          {queue.length === 0 ? (
            <div className="max-md:bg-milk-white max-md:rounded-[20px] max-md:border max-md:border-vanilla-300">
              <EmptyState image="delivery-success" title="Nothing waiting" hint="New branch orders appear here the moment they're placed." />
            </div>
          ) : (
            <ul className="max-md:space-y-2.5 md:divide-y md:divide-vanilla-300">
              {queue.map((o) => (
                <li
                  key={o.id}
                  className={cn(
                    'max-md:p-4 max-md:rounded-[20px] max-md:border max-md:bg-milk-white md:px-6 md:py-5 md:flex items-center gap-5',
                    o.status === 'Order Placed' ? 'max-md:border-caramel-brown' : 'max-md:border-vanilla-300'
                  )}
                >
                  <Link to={`/admin/orders?orderId=${o.id}`} className="block flex-1 min-w-0 group">
                    <span className="flex items-start md:items-center justify-between md:justify-start gap-3">
                      <span className="md:flex items-baseline gap-3">
                        <span className="block font-bold group-hover:underline">{shortBranch(o.branch_name)}</span>
                        <span className="block text-xs md:text-sm text-chocolate-600">{o.order_number}</span>
                      </span>
                      <StatusBadge status={o.status} />
                    </span>
                    <span className="block text-sm text-chocolate-700 mt-1.5">{summarizeItems(o.items)}</span>
                    <span className="hidden md:block text-xs text-chocolate-600 mt-1.5">Placed {formatAge(o.created_at)} ago</span>
                  </Link>
                  <div className="max-md:mt-3 flex items-center justify-between">
                    <span className="md:hidden text-xs text-chocolate-600">Placed {formatAge(o.created_at)} ago</span>
                    <Button size="sm" variant={o.status === 'Order Placed' ? 'primary' : 'outline'} disabled={busyId === o.id} onClick={() => advance(o)}>
                      {NEXT_ACTION[o.status]!.label}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel p-4 md:p-6 min-w-0">
          <h2 className="section-title">Restock soon</h2>
          <p className="text-sm text-chocolate-600">
            {alerts.length === 0 ? 'Everything is above its low-stock mark.' : `${outOfStock} out of stock, ${alerts.length - outOfStock} running low`}
          </p>
          <ul className="mt-2 divide-y divide-vanilla-300">
            {alerts.map((a) => (
              <li key={a.id} className="py-3.5 last:pb-0 flex items-center gap-3">
                <BrandIllustration name={a.image_path} alt="" className="w-12 h-12 picture" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold truncate">{a.name}</p>
                  <StockMeter material={a} className="my-1.5" />
                  <p className={cn('text-xs', a.stock_status === 'Out of Stock' ? 'text-rose-800 font-semibold' : 'text-chocolate-600')}>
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
        <div className="px-4 md:px-6 pt-4 md:pt-6 pb-2 flex items-baseline justify-between gap-3">
          <h2 className="section-title">Branches</h2>
          <Link to="/admin/branches" className="text-sm font-bold text-caramel-brown hover:underline py-3 -my-3">Manage branches</Link>
        </div>
        <ul className="divide-y divide-vanilla-300">
          {data.branches.map((b: any) => (
            <li key={b.id}>
              <Link to={`/admin/branches/${b.id}`} className="px-4 md:px-6 py-3.5 flex items-center gap-4 hover:bg-vanilla-100">
                <BrandIllustration name="food-cart" alt="" className="w-12 h-12 picture" />
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-bold">{shortBranch(b.name)} <span className="font-normal text-chocolate-600">{b.branch_code}</span></span>
                  <span className="block text-sm text-chocolate-600 truncate">{b.location}</span>
                </span>
                <span className="hidden md:block text-sm text-chocolate-600 w-56">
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
