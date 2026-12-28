import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import { useBasket } from '@/context/BasketContext';
import { api } from '@/services/api';
import { HqOrder } from '@/types';
import { Sheet } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { BrandIllustration } from '@/components/BrandIllustration';
import { EmptyState, Notice, OrderItemList, QuantityStepper } from '@/components/shared';
import { formatQty } from '@/lib/format';

const newKey = () => `ORD-${crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;

export const BranchBasketDrawer: React.FC = () => {
  const navigate = useNavigate();
  const { lines, drawerOpen, setDrawerOpen, isConnected, updateQuantity, removeItem, clearBasket, refreshMaterials } = useBasket();

  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [placed, setPlaced] = useState<HqOrder | null>(null);

  // Retrying the same basket must not order twice, but a changed basket is a new order
  const contents = JSON.stringify([lines.map((l) => [l.material_id, l.quantity]), notes]);
  const attempt = useRef({ contents: '', key: '' });

  useEffect(() => {
    setError(null);
  }, [contents]);

  const problems = lines.filter((l) => l.problem);

  const placeOrder = async () => {
    if (attempt.current.contents !== contents) attempt.current = { contents, key: newKey() };
    setError(null);
    setSubmitting(true);
    try {
      const order = await api.hqPlaceOrder({
        items: lines.map((l) => ({ material_id: l.material_id, quantity: l.quantity })),
        notes,
        idempotency_key: attempt.current.key,
      });
      attempt.current = { contents: '', key: '' };
      setPlaced(order);
      clearBasket();
      setNotes('');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
      refreshMaterials();
    }
  };

  const close = () => {
    setDrawerOpen(false);
    setPlaced(null);
    setError(null);
  };
  const go = (path: string) => {
    close();
    navigate(path);
  };

  if (placed) {
    return (
      <Sheet
        open={drawerOpen}
        onClose={close}
        title="Order placed"
        subtitle={placed.order_number}
        footer={
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={close}>Done</Button>
            <Button className="flex-1" onClick={() => go(`/branch/orders/${placed.id}`)}>Track order</Button>
          </div>
        }
      >
        <div className="text-center mb-6">
          <BrandIllustration name="ingredient-crates" alt="" className="w-28 h-28 mx-auto" />
          <p className="text-sm text-chocolate-700 mt-3 max-w-xs mx-auto">
            These items are now reserved for you. We&apos;ll let you know when the warehouse approves and sends them.
          </p>
        </div>
        <OrderItemList items={placed.items} />
      </Sheet>
    );
  }

  return (
    <Sheet
      open={drawerOpen}
      onClose={close}
      title="Your basket"
      subtitle={lines.length ? `${lines.length} ${lines.length === 1 ? 'material' : 'materials'}. Nothing is reserved until you order.` : undefined}
      footer={
        lines.length > 0 ? (
          <div className="space-y-3">
            {error && <Notice>{error}</Notice>}
            <Button size="lg" className="w-full" disabled={submitting || problems.length > 0 || !isConnected} onClick={placeOrder}>
              {submitting ? 'Placing order…' : !isConnected ? 'Waiting for connection' : problems.length ? 'Fix the marked items first' : 'Place order'}
            </Button>
          </div>
        ) : undefined
      }
    >
      {lines.length === 0 ? (
        <EmptyState image="empty-basket" title="Your basket is empty" hint="Add what your cart needs and it will wait here.">
          <Button onClick={() => go('/branch/order-materials')}>Browse materials</Button>
        </EmptyState>
      ) : (
        <>
          <ul className="divide-y divide-vanilla-300 -mt-3">
            {lines.map((l) => (
              <li key={l.material_id} className="py-4">
                <div className="flex items-center gap-3">
                  <BrandIllustration name={l.image_path} alt="" className="w-12 h-12 rounded-lg shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold leading-snug">{l.name}</p>
                    <p className="text-sm text-chocolate-600">{formatQty(l.quantity, l.unit)}</p>
                  </div>
                  {l.problem === 'gone' || l.problem === 'out' ? null : (
                    <div className="w-36 shrink-0">
                      <QuantityStepper value={l.quantity} step={l.increment} max={l.max} name={l.name} unit={l.unit} onChange={(q) => updateQuantity(l.material_id, q)} />
                    </div>
                  )}
                  <button type="button" onClick={() => removeItem(l.material_id)} aria-label={`Remove ${l.name}`} className="w-10 h-11 -mr-2 rounded-btn flex items-center justify-center text-chocolate-500 hover:text-rose-800 hover:bg-strawberry-pink">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                {l.problem && (
                  <p className="mt-2 px-3 py-2 rounded-lg bg-strawberry-pink text-rose-950 text-sm">
                    {l.problem === 'gone' && 'The warehouse no longer offers this. Please remove it.'}
                    {l.problem === 'out' && 'Out of stock now. Another branch may have ordered the last of it.'}
                    {l.problem === 'bad-step' && `This is ordered in steps of ${formatQty(l.increment, l.unit)}. Please adjust it.`}
                    {l.problem === 'too-many' && (
                      <>
                        Only {formatQty(l.max, l.unit)} left.{' '}
                        <button type="button" className="font-bold underline" onClick={() => updateQuantity(l.material_id, l.max)}>Take {l.max}</button>
                      </>
                    )}
                  </p>
                )}
              </li>
            ))}
          </ul>
          <div className="pt-4 border-t border-vanilla-300">
            <label htmlFor="order-notes" className="label">Note for the warehouse (optional)</label>
            <textarea id="order-notes" rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Please deliver before 4 PM" className="field" />
          </div>
        </>
      )}
    </Sheet>
  );
};
