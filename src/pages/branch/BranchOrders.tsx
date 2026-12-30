import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import { HqOrder } from '@/types';
import { useRealtime } from '@/hooks/useRealtime';
import { PackageTrackerCard } from '@/components/ui/tracker-card';
import { BrandIllustration } from '@/components/BrandIllustration';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PageTransition, SkeletonCard } from '@/components/MotionPrimitives';

const FILTERS = ['all', 'New', 'Preparing', 'Dispatched', 'Completed', 'Cancelled'];

export const BranchOrders: React.FC = () => {
  const navigate = useNavigate();
  const [orders, setOrders] = useState<HqOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');

  const loadOrders = async () => {
    try {
      setOrders(await api.hqGetOrders({ status: filter }));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOrders();
  }, [filter]);

  useRealtime((evt) => {
    if (evt === 'order:updated' || evt === 'focus:revalidate') loadOrders();
  });

  const activeTrackingOrders = orders.filter((o) => ['Order Placed', 'Approved', 'Preparing', 'Dispatched'].includes(o.status));

  return (
    <PageTransition className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-2xl sm:text-3xl text-dark-chocolate">My Orders</h1>
          <p className="text-xs text-chocolate-500 mt-0.5">
            Track warehouse deliveries and confirm receipt when ingredients arrive at your cart.
          </p>
        </div>
        <Button onClick={() => navigate('/branch/order-materials')}>Order More Materials</Button>
      </div>

      {/* Filter Pills */}
      <div className="bg-milk-white p-1.5 rounded-2xl border border-vanilla-300/80 flex space-x-1 overflow-x-auto no-scrollbar">
        {FILTERS.map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-4 py-2 rounded-[12px] text-xs font-bold whitespace-nowrap ${
              filter === f ? 'bg-waffle-yellow text-dark-chocolate' : 'text-chocolate-500 hover:bg-vanilla-100'
            }`}
          >
            {f === 'all' ? 'All Orders' : f}
          </button>
        ))}
      </div>

      {loading ? (
        <SkeletonCard className="h-48" />
      ) : orders.length === 0 ? (
        <div className="bg-milk-white rounded-[22px] border border-vanilla-300/80 p-12 text-center space-y-3">
          <div className="w-24 h-24 mx-auto rounded-2xl overflow-hidden">
            <BrandIllustration name="empty-history" className="w-full h-full" />
          </div>
          <p className="font-display font-bold text-base text-dark-chocolate">No orders in this filter</p>
          <Button onClick={() => navigate('/branch/order-materials')}>Order Materials</Button>
        </div>
      ) : (
        <div className="space-y-6">
          {activeTrackingOrders.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {activeTrackingOrders.map((o) => (
                <PackageTrackerCard
                  key={o.id}
                  status={o.status}
                  packageNumber={o.order_number}
                  destination={`${o.branch_name} (${o.branch_code})`}
                  date={new Date(o.dispatched_at || o.created_at).toLocaleString()}
                  qrCodeValue={`${window.location.origin}/branch/orders/${o.id}`}
                  packageImage="/assets/delivery-boxes.svg"
                  onTrackClick={() => navigate(`/branch/orders/${o.id}`)}
                />
              ))}
            </div>
          )}

          {/* Full Order List */}
          <div className="bg-milk-white rounded-[20px] border border-vanilla-300/80 shadow-soft divide-y divide-vanilla-200">
            {orders.map((o) => {
              const tone =
                o.status === 'Delivered'
                  ? 'green'
                  : o.status === 'Dispatched'
                  ? 'blue'
                  : ['Cancelled', 'Rejected'].includes(o.status)
                  ? 'red'
                  : 'orange';
              return (
                <div
                  key={o.id}
                  onClick={() => navigate(`/branch/orders/${o.id}`)}
                  className="cursor-pointer p-4 sm:p-5 hover:bg-vanilla-100/50 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center space-x-2">
                      <span className="font-display font-bold text-base text-dark-chocolate">{o.order_number}</span>
                      <Badge tone={tone}>{o.status}</Badge>
                    </div>
                    <p className="text-xs text-chocolate-600">
                      {o.items.map((i) => `${i.material_name_snapshot} (${i.quantity} ${i.unit_snapshot})`).join(' • ')}
                    </p>
                    <p className="text-[11px] text-chocolate-400">
                      Placed {new Date(o.created_at).toLocaleString()}
                    </p>
                  </div>
                  <Button size="sm" variant="outline">
                    View Tracking
                  </Button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </PageTransition>
  );
};

export default BranchOrders;
