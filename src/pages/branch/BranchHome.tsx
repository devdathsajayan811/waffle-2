import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShoppingBag, Truck, CheckCircle2, Clock, RefreshCw } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useBasket } from '@/context/BasketContext';
import { api } from '@/services/api';
import { HqOrder } from '@/types';
import { useRealtime } from '@/hooks/useRealtime';
import { BrandIllustration } from '@/components/BrandIllustration';
import { Button } from '@/components/ui/button';
import { PackageTrackerCard } from '@/components/ui/tracker-card';
import { PageTransition, SkeletonCard } from '@/components/MotionPrimitives';

export const BranchHome: React.FC = () => {
  const { user } = useAuth();
  const { liveMaterials, addToBasket, setDrawerOpen } = useBasket();
  const navigate = useNavigate();

  const [orders, setOrders] = useState<HqOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [reorderNote, setReorderNote] = useState<string | null>(null);

  const loadOrders = async () => {
    try {
      setOrders(await api.hqGetOrders());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOrders();
  }, []);

  useRealtime((evt) => {
    if (evt === 'order:updated' || evt === 'focus:revalidate') loadOrders();
  });

  const activeOrders = orders.filter((o) => ['Order Placed', 'Approved', 'Preparing'].includes(o.status));
  const onTheWayOrders = orders.filter((o) => o.status === 'Dispatched');
  const completedOrders = orders.filter((o) => o.status === 'Delivered');

  // Frequently / recently ordered items from this branch's history
  const recentMaterialsMap = new Map<number, { material_id: number; name: string; unit: string; qty: number; image_path: string }>();
  for (const ord of orders) {
    for (const it of ord.items) {
      if (!recentMaterialsMap.has(it.material_id)) {
        recentMaterialsMap.set(it.material_id, {
          material_id: it.material_id,
          name: it.material_name_snapshot,
          unit: it.unit_snapshot,
          qty: it.quantity,
          image_path: it.image_path_snapshot || '/assets/premix.jpg',
        });
      }
    }
  }
  const quickReorderList =
    recentMaterialsMap.size > 0
      ? Array.from(recentMaterialsMap.values()).slice(0, 4)
      : liveMaterials.slice(0, 4).map((m) => ({
          material_id: m.id,
          name: m.name,
          unit: m.unit,
          qty: 1,
          image_path: m.image_path,
        }));

  const handleReorder = (materialId: number, desiredQty: number) => {
    const live = liveMaterials.find((m) => m.id === materialId);
    if (!live || live.available_quantity <= 0) {
      setReorderNote(`${live?.name || 'This ingredient'} is currently unavailable in the central warehouse.`);
      setTimeout(() => setReorderNote(null), 4000);
      return;
    }
    const qtyToAdd = Math.min(desiredQty, live.available_quantity);
    addToBasket(live, qtyToAdd);
    setDrawerOpen(true);
  };

  const shortCartTitle = user?.branch_name?.replace('Waffle & Whisk — ', '') || 'Branch';

  return (
    <PageTransition className="space-y-6 max-w-6xl mx-auto">
      {/* Branch Friendly Greeting */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="font-display font-bold text-2xl sm:text-3xl text-dark-chocolate">
            Hey, {shortCartTitle}!
          </h1>
          <p className="text-xs text-chocolate-500 mt-0.5">
            Let&apos;s get ready for today&apos;s waffle rush. •{' '}
            <span className="font-bold text-caramel-brown">{user?.branch_code}</span>
          </p>
        </div>
      </div>

      {/* Main Warm Yellow Illustrated Banner */}
      <section className="rounded-[24px] bg-waffle-yellow p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-soft">
        <div className="space-y-3 max-w-lg">
          <span className="inline-block px-3 py-1 rounded-full bg-vanilla-100 text-caramel-brown text-xs font-extrabold">
            Central Warehouse Procurement
          </span>
          <h2 className="font-display font-bold text-2xl sm:text-3xl text-dark-chocolate leading-tight">
            Everything you need, in one place.
          </h2>
          <p className="text-xs sm:text-sm text-chocolate-800/90 leading-relaxed">
            Browse real-time central stock, add raw materials to your basket, and track deliveries straight to your cart.
          </p>
          <div className="pt-1">
            <Button
              size="lg"
              variant="outline"
              className="bg-dark-chocolate hover:bg-chocolate-800 text-waffle-yellow border-dark-chocolate"
              onClick={() => navigate('/branch/order-materials')}
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Order Materials</span>
            </Button>
          </div>
        </div>

        <div className="flex items-center justify-center gap-3 shrink-0">
          <div className="w-32 h-32 sm:w-40 sm:h-40 rounded-3xl bg-vanilla-100 p-2 shadow-soft overflow-hidden animate-float-slow">
            <BrandIllustration name="golden-waffle" alt="Golden Belgian Waffle" className="w-full h-full rounded-2xl" />
          </div>
        </div>
      </section>

      {/* Quick Summary */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-milk-white rounded-[20px] border border-vanilla-300/80 p-5 shadow-soft flex items-center justify-between">
          <div>
            <span className="text-xs font-bold text-chocolate-500">Active orders</span>
            <p className="font-display font-bold text-3xl text-dark-chocolate mt-1 tabular-nums">{activeOrders.length}</p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-waffle-100 text-caramel-brown flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-milk-white rounded-[20px] border border-vanilla-300/80 p-5 shadow-soft flex items-center justify-between">
          <div>
            <span className="text-xs font-bold text-chocolate-500">Orders on the way</span>
            <p className="font-display font-bold text-3xl text-sky-900 mt-1 tabular-nums">{onTheWayOrders.length}</p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-ice-blue text-sky-900 flex items-center justify-center">
            <Truck className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-milk-white rounded-[20px] border border-vanilla-300/80 p-5 shadow-soft flex items-center justify-between">
          <div>
            <span className="text-xs font-bold text-chocolate-500">Completed orders</span>
            <p className="font-display font-bold text-3xl text-emerald-800 mt-1 tabular-nums">{completedOrders.length}</p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-pistachio-green text-emerald-950 flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>
      </section>

      {/* Active / Recent Orders Tracker Preview */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-lg text-dark-chocolate">Recent Orders</h3>
          <button onClick={() => navigate('/branch/orders')} className="text-xs font-bold text-caramel-brown hover:underline">
            View all orders
          </button>
        </div>

        {loading ? (
          <SkeletonCard className="h-44" />
        ) : orders.length === 0 ? (
          <div className="bg-milk-white rounded-[20px] border border-vanilla-300/80 p-8 text-center space-y-2">
            <div className="w-20 h-20 mx-auto rounded-2xl overflow-hidden">
              <BrandIllustration name="empty-history" className="w-full h-full" />
            </div>
            <p className="text-sm font-bold text-dark-chocolate">No orders placed yet</p>
            <p className="text-xs text-chocolate-500">Tap Order Materials above to request your first batch.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {orders.slice(0, 2).map((o) => (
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
      </section>

      {/* Available Materials / Quick Reorder */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-lg text-dark-chocolate">Quick Reorder</h3>
          <button onClick={() => navigate('/branch/order-materials')} className="text-xs font-bold text-caramel-brown hover:underline">
            See full catalog
          </button>
        </div>

        {reorderNote && (
          <div className="p-3 rounded-xl bg-strawberry-pink/70 border border-rose-200 text-xs font-bold text-rose-950">
            {reorderNote}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {quickReorderList.map((item) => {
            const live = liveMaterials.find((m) => m.id === item.material_id);
            const avail = live ? live.available_quantity : 0;
            return (
              <div key={item.material_id} className="bg-milk-white rounded-[20px] border border-vanilla-300/80 p-4 shadow-soft flex flex-col justify-between space-y-3">
                <div className="flex items-center space-x-3">
                  <div className="w-14 h-14 rounded-2xl bg-vanilla-100 border border-vanilla-200 p-1 shrink-0 overflow-hidden">
                    <BrandIllustration name={item.image_path} alt={item.name} className="w-full h-full rounded-xl" />
                  </div>
                  <div className="min-w-0">
                    <h4 className="font-bold text-sm text-dark-chocolate truncate">{item.name}</h4>
                    <p className={`text-[11px] font-bold ${avail <= 0 ? 'text-rose-700' : 'text-emerald-800'}`}>
                      {avail <= 0 ? 'Out of Stock' : `${avail} ${item.unit} available`}
                    </p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant={avail <= 0 ? 'secondary' : 'primary'}
                  disabled={avail <= 0}
                  onClick={() => handleReorder(item.material_id, item.qty)}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{avail <= 0 ? 'Unavailable' : `Reorder ${Math.min(item.qty, avail)} ${item.unit}`}</span>
                </Button>
              </div>
            );
          })}
        </div>
      </section>
    </PageTransition>
  );
};

export default BranchHome;
