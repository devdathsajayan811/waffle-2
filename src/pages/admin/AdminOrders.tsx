import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '@/services/api';
import { HqOrder } from '@/types';
import { useRealtime } from '@/hooks/useRealtime';
import { NEXT_ACTION, useOrderActions } from '@/hooks/useOrderActions';
import { BrandIllustration } from '@/components/BrandIllustration';
import { Icon } from '@/components/Icon';
import { Button } from '@/components/ui/button';
import { FilterSelect } from '@/components/ui/field';
import { Sheet } from '@/components/ui/sheet';
import {
  EmptyState,
  FilterTabs,
  LoadError,
  OrderItemList,
  OrderProgress,
  PriceSummary,
  PageHeader,
  SearchInput,
  StatusBadge,
  statusLabel,
  summarizeItems,
  useFeedback,
} from '@/components/shared';
import { PageTransition, SkeletonCard } from '@/components/MotionPrimitives';
import { dateInText, dayStartIso, downloadCsv, formatDateTime, formatMoney, formatQty, parseDate, shortBranch } from '@/lib/format';
import { cn } from '@/lib/utils';
import { RESERVING_STATUSES } from '../../../shared/rules';

type Group = 'todo' | 'way' | 'finished';
const GROUPS: Array<{ id: Group; title: string; match: (o: HqOrder) => boolean; hint: (n: number) => string }> = [
  {
    id: 'todo',
    title: 'To do',
    match: (o) => RESERVING_STATUSES.includes(o.status),
    hint: (n) => `${n} ${n === 1 ? 'order' : 'orders'} waiting for you`,
  },
  { id: 'way', title: 'On the way', match: (o) => o.status === 'Dispatched', hint: () => 'The cart confirms when it arrives' },
  { id: 'finished', title: 'Finished', match: (o) => ['Delivered', 'Cancelled', 'Rejected'].includes(o.status), hint: () => 'Nothing left to do' },
];
type Tab = 'all' | Group;
type Period = '7' | '30' | 'all' | 'dates';

const OrderCard: React.FC<{ order: HqOrder; busy: boolean; onOpen: () => void; onAdvance: () => void }> = ({ order: o, busy, onOpen, onAdvance }) => {
  const isNew = o.status === 'Order Placed';
  const next = NEXT_ACTION[o.status];
  return (
    <li className={cn('relative bg-milk-white rounded-[20px] border p-4 md:p-[18px] flex flex-col hover:border-waffle-600 transition-colors', isNew ? 'border-caramel-brown' : 'border-vanilla-300')}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {/* The whole card opens the order; its own button sits above that */}
          <button type="button" onClick={onOpen} className="font-bold after:absolute after:inset-0 after:rounded-[20px] focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-waffle-700">
            {o.order_number}
          </button>
          <p className="text-xs text-chocolate-600 mt-0.5">{shortBranch(o.branch_name)}, {dateInText(o.created_at)}</p>
        </div>
        <StatusBadge status={o.status} />
      </div>
      <ul className="mt-3 space-y-2">
        {o.items.slice(0, 2).map((i) => (
          <li key={i.id} className="flex items-center gap-2.5 text-sm">
            <BrandIllustration name={i.image_path_snapshot} alt="" className="w-9 h-9 picture shrink-0" />
            <span className="flex-1 min-w-0 truncate">{i.material_name_snapshot}</span>
            <b className="tabular-nums whitespace-nowrap">{formatQty(i.quantity, i.unit_snapshot)}</b>
          </li>
        ))}
      </ul>
      {o.items.length > 2 && <p className="text-xs text-chocolate-600 mt-2">and {o.items.length - 2} more</p>}
      <div className="mt-auto pt-3.5 min-h-[52px] flex items-center justify-between gap-3">
        {typeof o.total_paise === 'number' ? <b className="font-display text-lg">{formatMoney(o.total_paise)}</b> : <span className="text-sm text-chocolate-600">Own cart</span>}
        {next && (
          <Button size="sm" className="relative" variant={isNew ? 'primary' : 'outline'} disabled={busy} aria-label={`${next.label}: ${o.order_number}`} onClick={onAdvance}>
            {next.label}
          </Button>
        )}
      </div>
    </li>
  );
};

const PeriodSelect: React.FC<{ value: Period; onChange: (p: Period) => void; className?: string }> = ({ value, onChange, className }) => (
  <FilterSelect aria-label="Finished orders from" className={className} value={value} onChange={(e) => onChange(e.target.value as Period)}>
    <option value="7">Last 7 days</option>
    <option value="30">Last 30 days</option>
    <option value="all">All dates</option>
    <option value="dates">Choose dates</option>
  </FilterSelect>
);

export const AdminOrders: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const { toast } = useFeedback();
  const [orders, setOrders] = useState<HqOrder[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<HqOrder | null>(null);
  const [note, setNote] = useState('');

  const [tab, setTab] = useState<Tab>('all');
  const [period, setPeriod] = useState<Period>('7');
  const [search, setSearch] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const openOrder = (order: HqOrder) => {
    setNote('');
    setSelected(order);
  };

  // Links from anywhere (search bar, notifications, overview, QR code) arrive as query parameters
  useEffect(() => {
    const orderId = params.get('orderId');
    const linkedTab = params.get('tab');
    const linkedSearch = params.get('search');
    if (!orderId && !linkedTab && linkedSearch === null) return;
    if (linkedTab || linkedSearch !== null) {
      setTab(GROUPS.find((g) => g.id === linkedTab)?.id || 'all');
      setSearch(linkedSearch || '');
      // Someone looking for one order wants it however old it is
      setPeriod(linkedSearch ? 'all' : '7');
    }
    if (orderId) api.hqGetOrder(orderId).then(openOrder, (err) => toast(err.message, 'error'));
    setParams({}, { replace: true });
  }, [params]);

  const requestId = useRef(0);
  const load = async () => {
    const id = ++requestId.current;
    try {
      const rows = await api.hqGetOrders({ search });
      // Ignore a slow answer to an older filter
      if (id !== requestId.current) return;
      setOrders(rows);
      setError(null);
    } catch (err: any) {
      if (id === requestId.current) setError(err.message);
    }
  };

  useEffect(() => {
    load();
  }, [search]);

  useRealtime((evt, data) => {
    if (evt !== 'order:updated' && evt !== 'focus:revalidate') return;
    load();
    if (selected && (evt === 'focus:revalidate' || data?.order_id === selected.id)) {
      api.hqGetOrder(selected.id).then((fresh) => setSelected((s) => (s?.id === fresh.id ? fresh : s)), () => {});
    }
  });

  const { busyId, advance, reject } = useOrderActions((updated) => {
    setNote('');
    setSelected((s) => (s?.id === updated.id ? updated : s));
    load();
  });

  // Dates narrow down finished orders only: one still waiting must never drop out of sight because it is old
  const today = new Date().toLocaleDateString('en-CA');
  const from = period === 'dates' ? dayStartIso(startDate) : period === 'all' ? undefined : dayStartIso(today, 1 - Number(period));
  const to = period === 'dates' ? dayStartIso(endDate, 1) : undefined;
  const inPeriod = (o: HqOrder) => {
    const placed = parseDate(o.created_at)?.toISOString() || '';
    return (!from || placed >= from) && (!to || placed < to);
  };
  const byGroup = GROUPS.map((g) => ({ ...g, orders: (orders || []).filter((o) => g.match(o) && (g.id !== 'finished' || inPeriod(o))) }));
  const shownGroups = byGroup.filter((g) => (tab === 'all' || tab === g.id) && g.orders.length > 0);
  const shown = shownGroups.flatMap((g) => g.orders);

  const exportCsv = () =>
    downloadCsv(
      'waffle_hq_orders',
      ['Order', 'Branch ID', 'Branch', 'Status', 'Placed', 'Dispatched', 'Delivered', 'Items', 'Charged', 'Before GST', 'CGST', 'SGST', 'IGST', 'Total', 'Note'],
      shown.map((o) => [
        o.order_number,
        o.branch_code,
        o.branch_name,
        o.status,
        formatDateTime(o.created_at),
        o.dispatched_at ? formatDateTime(o.dispatched_at) : '',
        o.delivered_at ? formatDateTime(o.delivered_at) : '',
        summarizeItems(o.items),
        o.charge_type === 'SALE' ? 'Yes' : 'No, own cart',
        ...[o.taxable_paise, o.cgst_paise, o.sgst_paise, o.igst_paise, o.total_paise].map((p) => (typeof p === 'number' ? p / 100 : '')),
        o.notes,
      ])
    );

  const canReject = selected && ['Order Placed', 'Approved', 'Preparing'].includes(selected.status);
  const closed = !!selected && ['Cancelled', 'Rejected'].includes(selected.status);
  const phoneCard = 'max-md:bg-milk-white max-md:border max-md:border-vanilla-300 max-md:rounded-[20px] max-md:p-4';
  const next = selected && NEXT_ACTION[selected.status];

  return (
    <PageTransition className="space-y-4 md:space-y-5">
      <h1 className="sr-only md:hidden">Orders</h1>
      <div className="hidden md:block !mt-0">
        <PageHeader title="Orders" description="Each order shows the one thing to do next. Stock goes down when you dispatch.">
          <Button variant="outline" onClick={exportCsv} disabled={!shown.length}>
            <Icon name="download" /> Export CSV
          </Button>
        </PageHeader>
      </div>

      <div className="max-md:!mt-0 flex flex-col lg:flex-row lg:items-center gap-3.5 lg:gap-6">
        <FilterTabs
          className="lg:flex-1 max-lg:order-last"
          label="Filter orders"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'all', label: 'All', count: orders ? byGroup.reduce((n, g) => n + g.orders.length, 0) : undefined },
            ...byGroup.map((g) => ({ value: g.id as Tab, label: g.title, count: orders ? g.orders.length : undefined })),
          ]}
        />
        <div className="flex gap-2.5">
          <SearchInput value={search} onChange={setSearch} placeholder="Order number or branch" className="flex-1 lg:w-60" />
          <button type="button" onClick={exportCsv} disabled={!shown.length} aria-label="Export CSV" className="md:hidden w-12 h-12 shrink-0 rounded-full border border-vanilla-300 bg-milk-white flex items-center justify-center disabled:opacity-45">
            <Icon name="download" />
          </button>
          <PeriodSelect className="hidden md:block w-44" value={period} onChange={setPeriod} />
        </div>
      </div>
      {period === 'dates' && (
        <div className="flex flex-wrap items-center gap-3 text-sm text-chocolate-600">
          <label className="flex items-center gap-2 max-md:flex-1">
            From <input type="date" value={startDate} max={endDate || undefined} onChange={(e) => setStartDate(e.target.value)} className="field min-w-0" />
          </label>
          <label className="flex items-center gap-2 max-md:flex-1">
            To <input type="date" value={endDate} min={startDate || undefined} onChange={(e) => setEndDate(e.target.value)} className="field min-w-0" />
          </label>
        </div>
      )}

      {error && <LoadError message={error} onRetry={load} />}
      {!orders ? (
        !error && <SkeletonCard className="h-64" />
      ) : (
        <>
          {shown.length === 0 && (
            <div className="panel">
              <EmptyState title={orders.length || search ? 'No orders here' : 'No orders yet'} hint={orders.length || search ? 'Try another tab or search, or look at all dates.' : 'Branch orders will appear here.'}>
                {(search || period !== 'all') && orders.length > 0 && (
                  <Button variant="outline" onClick={() => { setSearch(''); setTab('all'); setPeriod('all'); }}>Show all orders</Button>
                )}
              </EmptyState>
            </div>
          )}
          {shownGroups.map((g) => (
            <section key={g.id}>
              <div className="md:flex items-baseline gap-2.5 mb-3">
                <h2 className="section-title">{g.title}</h2>
                <p className="text-sm text-chocolate-600">{g.hint(g.orders.length)}</p>
              </div>
              <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 md:gap-4">
                {g.orders.map((o) => (
                  <OrderCard key={o.id} order={o} busy={busyId === o.id} onOpen={() => openOrder(o)} onAdvance={() => advance(o)} />
                ))}
              </ul>
            </section>
          ))}
          {tab !== 'todo' && tab !== 'way' && (
            <div className="md:hidden">
              <p className="text-sm text-chocolate-600 mb-2">Finished orders from</p>
              <PeriodSelect value={period} onChange={setPeriod} />
            </div>
          )}
        </>
      )}

      <Sheet
        open={!!selected}
        onClose={() => setSelected(null)}
        wide
        title={selected?.order_number || ''}
        subtitle={selected && <span className="max-md:hidden">{shortBranch(selected.branch_name)} ({selected.branch_code}), {selected.branch_location}</span>}
        footer={
          selected && next ? (
            <div className="space-y-3">
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Add a note for the branch (optional)"
                aria-label="Note for the branch"
                className="field h-12"
              />
              <div className="flex gap-2.5">
                {canReject && <Button size="lg" variant="danger" disabled={busyId !== null} onClick={() => reject(selected)}>Reject</Button>}
                <Button size="lg" className="flex-1" disabled={busyId !== null} onClick={() => advance(selected, note)}>{next.label}</Button>
              </div>
            </div>
          ) : undefined
        }
      >
        {selected && (
          <div className="space-y-4 md:space-y-6">
            <div className="md:hidden panel p-4">
              <div className="flex items-center gap-3 mb-3.5">
                <BrandIllustration name="food-cart" alt="" className="w-14 h-14 picture shrink-0" />
                <div className="min-w-0">
                  <p className="font-bold">{shortBranch(selected.branch_name)} ({selected.branch_code})</p>
                  <p className="text-sm text-chocolate-600">{selected.branch_location}</p>
                  <p className="text-xs text-chocolate-600">Placed {dateInText(selected.created_at)}</p>
                </div>
              </div>
              {closed ? <StatusBadge status={selected.status} /> : <OrderProgress order={selected} compact />}
            </div>
            <div className="hidden md:block">{closed ? <StatusBadge status={selected.status} /> : <OrderProgress order={selected} />}</div>
            {selected.notes && (
              <p className="bg-waffle-100 rounded-[14px] px-4 py-3 text-sm">
                <b className="max-md:block">Note from branch<span className="max-md:hidden">:</span></b> {selected.notes}
              </p>
            )}
            <section className={phoneCard}>
              <h3 className="section-title mb-1">Items</h3>
              <OrderItemList items={selected.items} />
              <PriceSummary amounts={selected} className="mt-3 pt-4 border-t border-vanilla-300" />
            </section>
            {(selected.contact_person || selected.branch_phone) && (
              <section className={cn('text-sm', phoneCard)}>
                <h3 className="section-title mb-1">Contact</h3>
                {selected.contact_person}
                {selected.branch_phone && (
                  <> on <a className="font-semibold text-caramel-brown hover:underline inline-block py-3 -my-3" href={`tel:${selected.branch_phone.replace(/\s/g, '')}`}>{selected.branch_phone}</a></>
                )}
              </section>
            )}
            <section className={phoneCard}>
              <h3 className="section-title mb-2">History</h3>
              <ul className="space-y-3">
                {selected.history?.map((h) => (
                  <li key={h.id} className="text-sm flex justify-between gap-4">
                    <span>
                      <b>{statusLabel(h.updated_status)}</b> <span className="text-chocolate-600">by {shortBranch(h.updated_by)}</span>
                      {h.notes && <span className="block text-chocolate-700">{h.notes}</span>}
                    </span>
                    <span className="text-chocolate-500 whitespace-nowrap">{formatDateTime(h.created_at)}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        )}
      </Sheet>
    </PageTransition>
  );
};

export default AdminOrders;
