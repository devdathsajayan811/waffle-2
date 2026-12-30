import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Minus, Plus, Trash2, AlertCircle, ShoppingBag } from 'lucide-react';
import { useBasket } from '@/context/BasketContext';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/services/api';
import { HqOrder } from '@/types';
import { Sheet } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { BrandIllustration } from '@/components/BrandIllustration';
import { OrderStatusTracker } from '@/components/ui/order-status-tracker';

export const BranchBasketDrawer: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const {
    items,
    drawerOpen,
    setDrawerOpen,
    liveMaterials,
    isConnected,
    updateQuantity,
    removeItem,
    clearBasket,
    refreshMaterials,
  } = useBasket();

  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<HqOrder | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => `ORD-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  // Group quantities by compatible unit (never mix kg, bottles, litres, packets!)
  const groupedByUnit = useMemo(() => {
    const map = new Map<string, number>();
    for (const it of items) {
      map.set(it.unit, Number(((map.get(it.unit) || 0) + it.quantity).toFixed(2)));
    }
    return Array.from(map.entries());
  }, [items]);

  // Flag conflicts against live central inventory
  const enrichedItems = items.map((it) => {
    const live = liveMaterials.find((m) => m.id === it.material_id);
    const avail = live ? live.available_quantity : it.quantity;
    const isUnavailable = live ? avail <= 0 : false;
    const exceedsAvailable = live ? it.quantity > avail && avail > 0 : false;
    return { ...it, available: avail, isUnavailable, exceedsAvailable };
  });

  const hasConflicts = enrichedItems.some((i) => i.isUnavailable || i.exceedsAvailable);

  const handleConfirmOrder = async () => {
    if (!isConnected) {
      setError('You appear to be offline. Reconnect before submitting an order.');
      return;
    }
    if (items.length === 0) return;

    setError(null);
    setSubmitting(true);
    try {
      // Revalidate against live backend inventory first
      await refreshMaterials();
      const order = await api.hqPlaceOrder({
        items: items.map((i) => ({ material_id: i.material_id, quantity: i.quantity })),
        notes,
        idempotency_key: idempotencyKey,
      });

      setConfirmedOrder(order);
      clearBasket();
      setNotes('');
      setIdempotencyKey(`ORD-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
      await refreshMaterials();
    } catch (err: any) {
      setError(err.message || 'Could not confirm order. Please review stock availability.');
      await refreshMaterials();
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    setDrawerOpen(false);
    setConfirmedOrder(null);
    setError(null);
  };

  return (
    <Sheet
      open={drawerOpen}
      onClose={handleClose}
      title="Order Basket"
      subtitle={`${user?.branch_name || 'Branch'} (${user?.branch_code || ''})`}
    >
      {confirmedOrder ? (
        <div className="space-y-4">
          <OrderStatusTracker
            orderId={confirmedOrder.order_number}
            branchId={confirmedOrder.branch_code}
            branchName={confirmedOrder.branch_name}
            status={confirmedOrder.status}
            orderPlacedAt={confirmedOrder.created_at}
            items={confirmedOrder.items.map((i) => ({
              material_id: i.material_id,
              material_name: i.material_name_snapshot,
              quantity: i.quantity,
              unit: i.unit_snapshot,
              image_path: i.image_path_snapshot,
            }))}
            onTrackClick={() => {
              const id = confirmedOrder.id;
              handleClose();
              navigate(`/branch/orders/${id}`);
            }}
            trackLabel="Track My Order"
          />
          <Button variant="outline" className="w-full" onClick={handleClose}>
            Continue Browsing Materials
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="py-12 text-center space-y-4">
          <div className="w-28 h-28 mx-auto rounded-3xl bg-vanilla-100 p-2 overflow-hidden">
            <BrandIllustration name="empty-basket" alt="Empty order basket" className="w-full h-full" />
          </div>
          <div>
            <h4 className="font-display font-bold text-lg text-dark-chocolate">Your basket is empty</h4>
            <p className="text-xs text-chocolate-500 mt-1 max-w-xs mx-auto">
              Browse available raw materials and add what your cart needs for today&apos;s waffle rush.
            </p>
          </div>
          <Button
            onClick={() => {
              handleClose();
              navigate('/branch/order-materials');
            }}
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Browse Materials</span>
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          {error && (
            <div className="p-3.5 rounded-2xl bg-strawberry-pink/75 border border-rose-300 text-rose-950 text-xs font-semibold flex items-start space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-700 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {hasConflicts && (
            <div className="p-3.5 rounded-2xl bg-waffle-100 border border-waffle-300 text-caramel-brown text-xs font-semibold">
              Stock availability changed in the central warehouse. Please adjust or remove flagged items before confirming.
            </div>
          )}

          <div className="space-y-2.5">
            {enrichedItems.map((it) => (
              <div
                key={it.material_id}
                className={`p-3 rounded-2xl border space-y-2 ${
                  it.isUnavailable || it.exceedsAvailable
                    ? 'bg-strawberry-pink/35 border-rose-300'
                    : 'bg-vanilla-100/70 border-vanilla-200'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center space-x-3 min-w-0">
                    <div className="w-12 h-12 rounded-xl bg-milk-white border border-vanilla-200 p-1 shrink-0 overflow-hidden">
                      <BrandIllustration name={it.image_path} alt={it.name} className="w-full h-full rounded-lg" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-dark-chocolate truncate">{it.name}</p>
                      <p className="text-[11px] text-chocolate-500">
                        {it.quantity} {it.unit}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center space-x-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateQuantity(it.material_id, it.quantity - it.increment)}
                      aria-label={`Decrease ${it.name}`}
                      className="w-8 h-8 rounded-lg bg-milk-white border border-vanilla-300 flex items-center justify-center text-dark-chocolate hover:bg-vanilla-200"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-9 text-center text-xs font-extrabold tabular-nums">{it.quantity}</span>
                    <button
                      type="button"
                      disabled={it.quantity + it.increment > it.available}
                      onClick={() => updateQuantity(it.material_id, it.quantity + it.increment)}
                      aria-label={`Increase ${it.name}`}
                      className="w-8 h-8 rounded-lg bg-waffle-yellow flex items-center justify-center text-dark-chocolate hover:bg-honey-orange disabled:opacity-40"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItem(it.material_id)}
                      aria-label={`Remove ${it.name}`}
                      className="p-1.5 text-rose-600 hover:bg-strawberry-pink/50 rounded-lg ml-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {it.isUnavailable && (
                  <p className="text-[11px] font-bold text-rose-800">
                    {it.name} is no longer available. Another branch has ordered the remaining stock.
                  </p>
                )}
                {it.exceedsAvailable && (
                  <div className="flex items-center justify-between text-[11px] font-bold text-rose-800">
                    <span>Only {it.available} {it.unit} left in warehouse.</span>
                    <button
                      type="button"
                      onClick={() => updateQuantity(it.material_id, it.available)}
                      className="underline text-caramel-brown"
                    >
                      Adjust to {it.available}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div>
            <label className="block text-xs font-bold text-chocolate-700 mb-1">Order Notes (Optional)</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Any delivery timing notes for the warehouse..."
              className="w-full px-3 py-2 text-xs rounded-btn border border-vanilla-300"
            />
          </div>

          {/* Summary grouped by compatible units */}
          <div className="p-4 rounded-2xl bg-vanilla-100 border border-vanilla-300/80 space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-chocolate-500">Destination</span>
              <span className="font-bold text-dark-chocolate">{user?.branch_code} • {user?.branch_name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-chocolate-500">Distinct ingredients</span>
              <span className="font-extrabold text-dark-chocolate tabular-nums">{items.length}</span>
            </div>
            <div className="pt-2 border-t border-vanilla-200">
              <span className="text-[11px] font-bold text-chocolate-500 block mb-1">Totals by unit</span>
              <div className="flex flex-wrap gap-1.5">
                {groupedByUnit.map(([unit, qty]) => (
                  <span key={unit} className="px-2.5 py-1 rounded-full bg-milk-white border border-vanilla-300 text-[11px] font-extrabold text-caramel-brown tabular-nums">
                    {qty} {unit}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <Button
            size="lg"
            className="w-full"
            disabled={submitting || hasConflicts || !isConnected}
            onClick={handleConfirmOrder}
          >
            {submitting ? 'Confirming Order...' : 'Confirm Order'}
          </Button>
        </div>
      )}
    </Sheet>
  );
};
