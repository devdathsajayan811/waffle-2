import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download } from 'lucide-react';
import { api } from '@/services/api';
import { HqBranch, HqOrder } from '@/types';
import { useRealtime } from '@/hooks/useRealtime';
import { NEXT_ACTION, useOrderActions } from '@/hooks/useOrderActions';
import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import {
  EmptyState,
  FilterTabs,
  LoadError,
  OrderItemList,
  OrderProgress,
  PageHeader,
  SearchInput,
  StatusBadge, statusLabel,
  summarizeItems,
  useFeedback,
} from '@/components/shared';
import { PageTransition, SkeletonCard } from '@/components/MotionPrimitives';
import { dayStartIso, downloadCsv, formatDateTime, shortBranch } from '@/lib/format';

const TABS = ['all', 'New', 'Approved', 'Preparing', 'Dispatched', 'Completed', 'Cancelled'].map((value) => ({
  value,
  label: value === 'all' ? 'All' : statusLabel(value),
}));

export const AdminOrders: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const { toast } = useFeedback();
  const [orders, setOrders] = useState<HqOrder[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [branches, setBranches] = useState<HqBranch[]>([]);
  const [selected, setSelected] = useState<HqOrder | null>(null);
  const [note, setNote] = useState('');

  const [tab, setTab] = useState('all');
  const [branchId, setBranchId] = useState('all');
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
      setTab(TABS.some((t) => t.value === linkedTab) ? linkedTab! : 'all');
      setSearch(linkedSearch || '');
      setBranchId('all');
      setStartDate('');
      setEndDate('');
    }
    if (orderId) api.hqGetOrder(orderId).then(openOrder, (err) => toast(err.message, 'error'));
    setParams({}, { replace: true });
  }, [params]);

  const requestId = useRef(0);
  const load = async () => {
    const id = ++requestId.current;
    try {
      const rows = await api.hqGetOrders({
        status: tab,
        branch_id: branchId,
        search,
        from: dayStartIso(startDate),
        to: dayStartIso(endDate, 1),
      });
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
  }, [tab, branchId, search, startDate, endDate]);
  useEffect(() => {
    api.hqGetBranches().then(setBranches, () => {});
  }, []);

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

  const exportCsv = () =>
    downloadCsv(
      'waffle_hq_orders',
      ['Order', 'Branch ID', 'Branch', 'Status', 'Placed', 'Dispatched', 'Delivered', 'Items', 'Note'],
      (orders || []).map((o) => [
        o.order_number,
        o.branch_code,
        o.branch_name,
        o.status,
        formatDateTime(o.created_at),
        o.dispatched_at ? formatDateTime(o.dispatched_at) : '',
        o.delivered_at ? formatDateTime(o.delivered_at) : '',
        summarizeItems(o.items),
        o.notes,
      ])
    );

  const filtered = tab !== 'all' || branchId !== 'all' || !!search || !!startDate || !!endDate;
  const canReject = selected && ['Order Placed', 'Approved', 'Preparing'].includes(selected.status);
  const next = selected && NEXT_ACTION[selected.status];

  return (
    <PageTransition className="space-y-5">
      <PageHeader title="Orders" description="Approve, pack and dispatch. Stock leaves the warehouse count when you dispatch.">
        <Button variant="outline" onClick={exportCsv} disabled={!orders?.length}>
          <Download className="w-4 h-4" /> Export CSV
        </Button>
      </PageHeader>

      <FilterTabs label="Filter by status" options={TABS} value={tab} onChange={setTab} />

      <div className="grid grid-cols-2 lg:grid-cols-[minmax(0,1fr)_220px_auto_auto] gap-2.5">
        <SearchInput value={search} onChange={setSearch} placeholder="Order number or branch" className="col-span-2 lg:col-span-1" />
        <select value={branchId} onChange={(e) => setBranchId(e.target.value)} aria-label="Branch" className="field col-span-2 lg:col-span-1">
          <option value="all">All branches</option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>{shortBranch(b.name)} ({b.branch_code})</option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm text-chocolate-600">
          From <input type="date" value={startDate} max={endDate || undefined} onChange={(e) => setStartDate(e.target.value)} className="field min-w-0" />
        </label>
        <label className="flex items-center gap-2 text-sm text-chocolate-600">
          To <input type="date" value={endDate} min={startDate || undefined} onChange={(e) => setEndDate(e.target.value)} className="field min-w-0" />
        </label>
      </div>

      {error && <LoadError message={error} onRetry={load} />}
      {!orders ? (
        !error && <SkeletonCard className="h-64" />
      ) : orders.length === 0 ? (
        <div className="panel">
          <EmptyState title={filtered ? 'No orders match' : 'No orders yet'} hint={filtered ? 'Try a different status, branch or date.' : 'Branch orders will appear here.'} />
        </div>
      ) : (
        <ul className="panel divide-y divide-vanilla-300 overflow-hidden">
          {orders.map((o) => (
            <li key={o.id} className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5 px-5 py-4 hover:bg-vanilla-100">
              <button type="button" onClick={() => openOrder(o)} className="flex-1 min-w-0 text-left lg:grid lg:grid-cols-[170px_minmax(0,1fr)_170px] lg:gap-5 lg:items-center group">
                <span className="block">
                  <span className="font-bold text-sm group-hover:underline">{o.order_number}</span>
                  <span className="block text-sm text-chocolate-600">{shortBranch(o.branch_name)}</span>
                </span>
                <span className="block text-sm text-chocolate-700 mt-1 lg:mt-0">{summarizeItems(o.items)}</span>
                <span className="block mt-2 lg:mt-0">
                  <StatusBadge status={o.status} />
                  <span className="block text-xs text-chocolate-500 mt-1.5">{formatDateTime(o.created_at)}</span>
                </span>
              </button>
              <span className="sm:w-36 flex sm:justify-end">
                {NEXT_ACTION[o.status] && (
                  <Button size="sm" variant={o.status === 'Order Placed' ? 'primary' : 'outline'} disabled={busyId === o.id} onClick={() => advance(o)}>
                    {NEXT_ACTION[o.status]!.label}
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}

      <Sheet
        open={!!selected}
        onClose={() => setSelected(null)}
        wide
        title={selected?.order_number || ''}
        subtitle={selected ? `${shortBranch(selected.branch_name)} (${selected.branch_code}), ${selected.branch_location}` : ''}
        footer={
          selected && next ? (
            <div className="space-y-3">
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Add a note for the branch (optional)"
                aria-label="Note for the branch"
                className="field"
              />
              <div className="flex justify-end gap-2">
                {canReject && <Button variant="danger" disabled={busyId !== null} onClick={() => reject(selected)}>Reject</Button>}
                <Button className="flex-1 sm:flex-none" disabled={busyId !== null} onClick={() => advance(selected, note)}>{next.label}</Button>
              </div>
            </div>
          ) : undefined
        }
      >
        {selected && (
          <div className="space-y-7">
            {['Cancelled', 'Rejected'].includes(selected.status) ? <StatusBadge status={selected.status} /> : <OrderProgress order={selected} />}
            {selected.notes && (
              <p className="bg-waffle-100 rounded-btn px-4 py-3 text-sm">
                <b>Note from branch:</b> {selected.notes}
              </p>
            )}
            <section>
              <h3 className="section-title mb-1">Items</h3>
              <OrderItemList items={selected.items} />
            </section>
            {(selected.contact_person || selected.branch_phone) && (
              <section className="text-sm">
                <h3 className="section-title mb-1">Contact</h3>
                {selected.contact_person}
                {selected.branch_phone && (
                  <> on <a className="font-semibold text-caramel-brown hover:underline" href={`tel:${selected.branch_phone.replace(/\s/g, '')}`}>{selected.branch_phone}</a></>
                )}
              </section>
            )}
            <section>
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
