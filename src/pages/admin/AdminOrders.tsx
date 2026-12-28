import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, Download, CheckCircle2, Truck, PackageCheck, XCircle } from 'lucide-react';
import { api } from '@/services/api';
import { HqBranch, HqOrder } from '@/types';
import { useRealtime } from '@/hooks/useRealtime';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/Modal';
import { OrderStatusTracker } from '@/components/ui/order-status-tracker';
import { PackageTrackerCard } from '@/components/ui/tracker-card';
import { BrandIllustration } from '@/components/BrandIllustration';
import { PageTransition, SkeletonCard } from '@/components/MotionPrimitives';

const TABS = ['all', 'New', 'Preparing', 'Dispatched', 'Completed', 'Cancelled'];

function statusTone(status: string): 'green' | 'orange' | 'red' | 'blue' | 'neutral' {
  if (status === 'Delivered') return 'green';
  if (status === 'Dispatched') return 'blue';
  if (status === 'Order Placed' || status === 'Approved' || status === 'Preparing') return 'orange';
  if (status === 'Cancelled' || status === 'Rejected') return 'red';
  return 'neutral';
}

export const AdminOrders: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [orders, setOrders] = useState<HqOrder[]>([]);
  const [branches, setBranches] = useState<HqBranch[]>([]);
  const [loading, setLoading] = useState(true);

  const [tab, setTab] = useState('all');
  const [branchId, setBranchId] = useState('all');
  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [selectedOrder, setSelectedOrder] = useState<HqOrder | null>(null);
  const [actionNotes, setActionNotes] = useState('');
  const [updating, setUpdating] = useState(false);

  const loadOrders = async () => {
    try {
      const [ordData, brData] = await Promise.all([
        api.hqGetOrders({ status: tab, branch_id: branchId, search, start_date: startDate, end_date: endDate }),
        api.hqGetBranches(),
      ]);
      setOrders(ordData);
      setBranches(brData);

      const qOrderId = searchParams.get('orderId');
      if (qOrderId) {
        const match = ordData.find((o) => o.id === Number(qOrderId));
        if (match) {
          setSelectedOrder(match);
          setSearchParams({});
        }
      } else if (selectedOrder) {
        const fresh = ordData.find((o) => o.id === selectedOrder.id);
        if (fresh) setSelectedOrder(fresh);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOrders();
  }, [tab, branchId, search, startDate, endDate]);

  useRealtime((evt) => {
    if (evt === 'order:updated' || evt === 'focus:revalidate') {
      loadOrders();
    }
  });

  const handleTransition = async (orderId: number, nextStatus: string) => {
    setUpdating(true);
    try {
      const updated = await api.hqUpdateOrderStatus(orderId, nextStatus, actionNotes);
      setSelectedOrder(updated);
      setActionNotes('');
      loadOrders();
    } catch (err: any) {
      alert(err.message || 'Status update failed');
    } finally {
      setUpdating(false);
    }
  };

  const exportCsv = () => {
    if (!orders.length) return;
    const headers = ['Order ID', 'Branch ID', 'Branch Name', 'Status', 'Created At', 'Dispatched At', 'Delivered At', 'Ingredients'];
    const lines = [
      headers.join(','),
      ...orders.map((o) =>
        [
          o.order_number,
          o.branch_code,
          `"${o.branch_name}"`,
          o.status,
          o.created_at,
          o.dispatched_at || '',
          o.delivered_at || '',
          `"${o.items.map((i) => `${i.material_name_snapshot} (${i.quantity} ${i.unit_snapshot})`).join('; ')}"`,
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `waffle_hq_orders_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <PageTransition className="space-y-5 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display font-bold text-2xl text-dark-chocolate">Branch Orders</h2>
          <p className="text-xs text-chocolate-500 mt-0.5">
            Approve, pack, and dispatch branch orders with automatic warehouse stock deduction.
          </p>
        </div>
        <Button variant="outline" onClick={exportCsv} disabled={orders.length === 0}>
          <Download className="w-4 h-4" />
          <span>Export Orders CSV</span>
        </Button>
      </div>

      {/* Tabs */}
      <div className="bg-milk-white p-1.5 rounded-2xl border border-vanilla-300/80 flex space-x-1 overflow-x-auto no-scrollbar">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-2 rounded-[12px] text-xs font-bold whitespace-nowrap transition-colors ${
              tab === t ? 'bg-waffle-yellow text-dark-chocolate' : 'text-chocolate-500 hover:bg-vanilla-100'
            }`}
          >
            {t === 'all' ? 'All Orders' : t}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-milk-white rounded-[18px] border border-vanilla-300/80 p-3.5 shadow-soft flex flex-wrap gap-2.5 items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-chocolate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order ID or branch..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-[12px] border border-vanilla-300 bg-vanilla-100/40"
          />
        </div>
        <select
          value={branchId}
          onChange={(e) => setBranchId(e.target.value)}
          className="px-3 py-2 text-xs font-semibold rounded-[12px] border border-vanilla-300 bg-milk-white"
        >
          <option value="all">All Branches</option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>{b.name} ({b.branch_code})</option>
          ))}
        </select>
        <input
          type="date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          className="px-3 py-2 text-xs rounded-[12px] border border-vanilla-300"
          aria-label="Start date"
        />
        <input
          type="date"
          value={endDate}
          onChange={(e) => setEndDate(e.target.value)}
          className="px-3 py-2 text-xs rounded-[12px] border border-vanilla-300"
          aria-label="End date"
        />
      </div>

      {loading ? (
        <SkeletonCard className="h-64" />
      ) : orders.length === 0 ? (
        <div className="bg-milk-white rounded-[22px] border border-vanilla-300/80 p-12 text-center space-y-3">
          <div className="w-24 h-24 mx-auto rounded-2xl overflow-hidden">
            <BrandIllustration name="empty-history" className="w-full h-full" />
          </div>
          <p className="font-display font-bold text-base text-dark-chocolate">No orders in this filter</p>
        </div>
      ) : (
        <div className="bg-milk-white rounded-[20px] border border-vanilla-300/80 shadow-soft overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-vanilla-100 text-chocolate-600 font-bold">
                <tr>
                  <th className="px-5 py-3.5">Order ID</th>
                  <th className="px-5 py-3.5">Branch</th>
                  <th className="px-5 py-3.5">Order Date</th>
                  <th className="px-5 py-3.5">Ingredients</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-vanilla-200">
                {orders.map((o) => (
                  <tr key={o.id} className="hover:bg-vanilla-100/40">
                    <td className="px-5 py-3.5 font-bold text-dark-chocolate whitespace-nowrap">
                      {o.order_number}
                      {o.status === 'Order Placed' && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-waffle-yellow text-[10px] font-extrabold">NEW</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="font-semibold text-dark-chocolate block">{o.branch_name}</span>
                      <span className="text-[10px] text-chocolate-400">{o.branch_code}</span>
                    </td>
                    <td className="px-5 py-3.5 text-chocolate-500 whitespace-nowrap">
                      {new Date(o.created_at).toLocaleString()}
                    </td>
                    <td className="px-5 py-3.5 text-chocolate-700 max-w-[260px] truncate">
                      {o.items.map((i) => `${i.material_name_snapshot} (${i.quantity} ${i.unit_snapshot})`).join(', ')}
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge tone={statusTone(o.status)}>{o.status}</Badge>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <Button size="sm" variant="outline" onClick={() => setSelectedOrder(o)}>
                        View Details
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Order Detail & Lifecycle Controls Modal */}
      <Modal
        isOpen={!!selectedOrder}
        onClose={() => setSelectedOrder(null)}
        title={`Order ${selectedOrder?.order_number || ''}`}
        maxWidth="3xl"
      >
        {selectedOrder && (
          <div className="space-y-5">
            <OrderStatusTracker
              orderId={selectedOrder.order_number}
              branchId={selectedOrder.branch_code}
              branchName={selectedOrder.branch_name}
              status={selectedOrder.status}
              orderPlacedAt={selectedOrder.created_at}
              dispatchedAt={selectedOrder.dispatched_at}
              deliveredAt={selectedOrder.delivered_at}
              items={selectedOrder.items.map((i) => ({
                material_id: i.material_id,
                material_name: i.material_name_snapshot,
                quantity: i.quantity,
                unit: i.unit_snapshot,
                image_path: i.image_path_snapshot,
              }))}
            />

            {(selectedOrder.status === 'Dispatched' || selectedOrder.status === 'Delivered') && (
              <PackageTrackerCard
                status={selectedOrder.status}
                packageNumber={selectedOrder.order_number}
                destination={`${selectedOrder.branch_name} (${selectedOrder.branch_code})`}
                date={new Date(selectedOrder.dispatched_at || selectedOrder.created_at).toLocaleString()}
                qrCodeValue={`${window.location.origin}/branch/orders/${selectedOrder.id}`}
                packageImage="/assets/delivery-boxes.svg"
              />
            )}

            {selectedOrder.notes && (
              <div className="p-3.5 rounded-xl bg-vanilla-100 border border-vanilla-200 text-xs text-chocolate-700">
                <strong>Branch note:</strong> “{selectedOrder.notes}”
              </div>
            )}

            {/* Admin Controls */}
            {!['Delivered', 'Cancelled', 'Rejected'].includes(selectedOrder.status) && (
              <div className="p-4 rounded-2xl bg-vanilla-100/70 border border-vanilla-300 space-y-3">
                <input
                  type="text"
                  value={actionNotes}
                  onChange={(e) => setActionNotes(e.target.value)}
                  placeholder="Optional warehouse note (or rejection reason)..."
                  className="w-full px-3 py-2 text-xs rounded-btn border border-vanilla-300 bg-milk-white"
                />
                <div className="flex flex-wrap justify-end gap-2">
                  {['Order Placed', 'Approved', 'Preparing'].includes(selectedOrder.status) && (
                    <Button
                      variant="danger"
                      disabled={updating}
                      onClick={() => handleTransition(selectedOrder.id, 'Rejected')}
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Reject Order</span>
                    </Button>
                  )}
                  {selectedOrder.status === 'Order Placed' && (
                    <Button disabled={updating} onClick={() => handleTransition(selectedOrder.id, 'Approved')}>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Approve Order</span>
                    </Button>
                  )}
                  {['Order Placed', 'Approved'].includes(selectedOrder.status) && (
                    <Button
                      variant="secondary"
                      disabled={updating}
                      onClick={() => handleTransition(selectedOrder.id, 'Preparing')}
                    >
                      <PackageCheck className="w-3.5 h-3.5" />
                      <span>Start Preparing</span>
                    </Button>
                  )}
                  {['Approved', 'Preparing'].includes(selectedOrder.status) && (
                    <Button disabled={updating} onClick={() => handleTransition(selectedOrder.id, 'Dispatched')}>
                      <Truck className="w-3.5 h-3.5" />
                      <span>Dispatch Order</span>
                    </Button>
                  )}
                  {selectedOrder.status === 'Dispatched' && (
                    <Button
                      variant="success"
                      disabled={updating}
                      onClick={() => handleTransition(selectedOrder.id, 'Delivered')}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Mark Delivered</span>
                    </Button>
                  )}
                </div>
              </div>
            )}

            {/* Order Timeline */}
            {selectedOrder.history && selectedOrder.history.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-chocolate-500">Order Timeline</p>
                <div className="space-y-1.5">
                  {selectedOrder.history.map((h) => (
                    <div key={h.id} className="p-2.5 rounded-xl bg-vanilla-100/50 border border-vanilla-200 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-bold text-dark-chocolate">{h.updated_status}</span>
                        <span className="text-chocolate-500 ml-2">by {h.updated_by}</span>
                        {h.notes && <span className="text-chocolate-400 ml-2">• {h.notes}</span>}
                      </div>
                      <span className="text-[11px] text-chocolate-400">{new Date(h.created_at).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </PageTransition>
  );
};

export default AdminOrders;
