import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, ClipboardCheck, Package, Truck, ShoppingBasket, XCircle } from 'lucide-react';
import { api } from '@/services/api';
import { HqOrder } from '@/types';
import { useRealtime } from '@/hooks/useRealtime';
import { OrderStatusTracker } from '@/components/ui/order-status-tracker';
import { PackageTrackerCard } from '@/components/ui/tracker-card';
import { Button } from '@/components/ui/button';
import { PageTransition, SkeletonCard } from '@/components/MotionPrimitives';

const STEPS = [
  { status: 'Order Placed', label: 'Order Placed', icon: ShoppingBasket },
  { status: 'Approved', label: 'Approved', icon: ClipboardCheck },
  { status: 'Preparing', label: 'Preparing', icon: Package },
  { status: 'Dispatched', label: 'Dispatched', icon: Truck },
  { status: 'Delivered', label: 'Delivered', icon: CheckCircle2 },
];

export const BranchOrderTracking: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [order, setOrder] = useState<HqOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);

  const loadOrder = async () => {
    if (!id) return;
    try {
      setOrder(await api.hqGetOrder(id));
      setError(null);
    } catch (err: any) {
      setError(err.message || 'Unable to load order');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOrder();
  }, [id]);

  useRealtime((evt, data) => {
    if ((evt === 'order:updated' && (!data?.order_id || String(data.order_id) === String(id))) || evt === 'focus:revalidate') {
      loadOrder();
    }
  });

  const handleAction = async (nextStatus: 'Cancelled' | 'Delivered') => {
    if (!order) return;
    setUpdating(true);
    try {
      setOrder(await api.hqUpdateOrderStatus(order.id, nextStatus));
    } catch (err: any) {
      alert(err.message || 'Action failed');
    } finally {
      setUpdating(false);
    }
  };

  if (loading && !order) return <SkeletonCard className="h-72 max-w-4xl mx-auto" />;

  if (error || !order) {
    return (
      <div className="max-w-xl mx-auto p-8 bg-milk-white rounded-[22px] border border-vanilla-300 text-center space-y-3">
        <p className="font-bold text-rose-800 text-sm">{error || 'Order not found'}</p>
        <Button onClick={() => navigate('/branch/orders')}>Back to My Orders</Button>
      </div>
    );
  }

  const currentIdx = STEPS.findIndex((s) => s.status === order.status);
  const isTerminated = order.status === 'Cancelled' || order.status === 'Rejected';
  const canCancel = ['Order Placed', 'Approved', 'Preparing'].includes(order.status);
  const canConfirmDelivery = order.status === 'Dispatched';

  return (
    <PageTransition className="space-y-6 max-w-4xl mx-auto">
      <button onClick={() => navigate('/branch/orders')} className="text-xs font-bold text-chocolate-600 hover:text-dark-chocolate flex items-center space-x-1">
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back to My Orders</span>
      </button>

      {/* Main Status Card */}
      <OrderStatusTracker
        orderId={order.order_number}
        branchId={order.branch_code}
        branchName={order.branch_name}
        status={order.status}
        orderPlacedAt={order.created_at}
        dispatchedAt={order.dispatched_at}
        deliveredAt={order.delivered_at}
        items={order.items.map((i) => ({
          material_id: i.material_id,
          material_name: i.material_name_snapshot,
          quantity: i.quantity,
          unit: i.unit_snapshot,
          image_path: i.image_path_snapshot,
        }))}
      />

      {/* Visual Delivery Timeline */}
      {!isTerminated && (
        <section className="bg-milk-white rounded-[22px] border border-vanilla-300/80 p-5 sm:p-6 shadow-soft space-y-4">
          <h3 className="font-display font-bold text-base text-dark-chocolate">Delivery Progress</h3>
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
            {STEPS.map((step, idx) => {
              const Icon = step.icon;
              const isCompleted = idx < currentIdx || (order.status === 'Delivered' && idx === 4);
              const isActive = idx === currentIdx && order.status !== 'Delivered';
              const histEntry = order.history?.find((h) => h.updated_status === step.status);

              return (
                <div
                  key={step.status}
                  className={`p-3 rounded-2xl border transition-colors ${
                    isActive
                      ? 'bg-waffle-yellow/35 border-waffle-yellow text-dark-chocolate'
                      : isCompleted
                      ? 'bg-pistachio-green/45 border-emerald-200 text-emerald-950'
                      : 'bg-vanilla-100/50 border-vanilla-200 text-chocolate-400'
                  }`}
                >
                  <div className="flex items-center space-x-2 mb-1">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="text-xs font-extrabold">{step.label}</span>
                  </div>
                  <p className="text-[10px]">
                    {histEntry ? new Date(histEntry.created_at).toLocaleString() : isActive ? 'In progress' : 'Pending'}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Package Tracker Card with QR */}
      <PackageTrackerCard
        status={order.status}
        packageNumber={order.order_number}
        destination={`${order.branch_name} (${order.branch_code})`}
        date={new Date(order.dispatched_at || order.created_at).toLocaleString()}
        qrCodeValue={`${window.location.origin}/branch/orders/${order.id}`}
        packageImage="/assets/delivery-boxes.svg"
      />

      {/* Action Buttons */}
      {(canCancel || canConfirmDelivery) && (
        <div className="bg-milk-white rounded-[20px] border border-vanilla-300/80 p-4 flex flex-wrap items-center justify-between gap-3 shadow-soft">
          <p className="text-xs text-chocolate-600 font-medium">
            {canConfirmDelivery
              ? 'Have the ingredients arrived at your cart? Confirm delivery to complete this order.'
              : 'Need to change this order? Cancelling releases all reserved stock immediately.'}
          </p>
          <div className="flex gap-2">
            {canCancel && (
              <Button variant="danger" disabled={updating} onClick={() => handleAction('Cancelled')}>
                <XCircle className="w-4 h-4" />
                <span>Cancel Order</span>
              </Button>
            )}
            {canConfirmDelivery && (
              <Button variant="success" size="lg" disabled={updating} onClick={() => handleAction('Delivered')}>
                <CheckCircle2 className="w-4 h-4" />
                <span>Confirm Receipt</span>
              </Button>
            )}
          </div>
        </div>
      )}
    </PageTransition>
  );
};

export default BranchOrderTracking;
