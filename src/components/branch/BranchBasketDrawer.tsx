import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBasket } from '@/context/BasketContext';
import { api } from '@/services/api';
import { HqOrder, OrderAmounts } from '@/types';
import { Sheet } from '@/components/ui/sheet';
import { Icon } from '@/components/Icon';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/field';
import { BrandIllustration } from '@/components/BrandIllustration';
import { EmptyState, Notice, OrderItemList, PriceSummary, QuantityStepper } from '@/components/shared';
import { formatMoney, formatPrice, formatQty } from '@/lib/format';

const newKey = () => `ORD-${crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;

export const BranchBasketDrawer: React.FC = () => {
  const navigate = useNavigate();
  const { lines, drawerOpen, setDrawerOpen, isConnected, isCustomer, liveMaterials, updateQuantity, removeItem, clearBasket, refreshMaterials } = useBasket();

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

  // The server works out the total from saved prices, and refuses the order if it no longer matches what was shown
  const [quote, setQuote] = useState<{ for: string; amounts: OrderAmounts } | null>(null);
  const [quoteRound, setQuoteRound] = useState(0);
  const items = lines.map((l) => ({ material_id: l.material_id, quantity: l.quantity }));
  const quoteKey = JSON.stringify([items, liveMaterials.map((m) => [m.id, m.price_paise, m.gst_rate]), quoteRound]);
  const needsQuote = isCustomer && drawerOpen && !placed && items.length > 0 && problems.length === 0;
  useEffect(() => {
    if (!needsQuote) return;
    let stale = false;
    api.hqQuote(items).then(
      (amounts) => !stale && setQuote({ for: quoteKey, amounts }),
      (err) => !stale && setError(err.message)
    );
    return () => {
      stale = true;
    };
  }, [needsQuote, quoteKey]);
  const total = quote?.for === quoteKey ? quote.amounts : null;

  const placeOrder = async () => {
    if (attempt.current.contents !== contents) attempt.current = { contents, key: newKey() };
    setError(null);
    setSubmitting(true);
    try {
      const order = await api.hqPlaceOrder({
        items,
        notes,
        expected_total_paise: total?.total_paise ?? undefined,
        idempotency_key: attempt.current.key,
      });
      attempt.current = { contents: '', key: '' };
      setPlaced(order);
      clearBasket();
      setNotes('');
    } catch (err: any) {
      setError(err.message);
      setQuoteRound((n) => n + 1);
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
            <Button variant="outline" size="lg" className="flex-1" onClick={close}>Done</Button>
            <Button size="lg" className="flex-1" onClick={() => go(`/branch/orders/${placed.id}`)}>Track order</Button>
          </div>
        }
      >
        <div className="text-center mb-6">
          <BrandIllustration name="ingredient-crates" alt="" className="w-32 h-32 mx-auto picture rounded-[20px] p-3" />
          <p className="text-sm text-chocolate-700 mt-3 max-w-xs mx-auto">
            These items are now reserved for you. We&apos;ll let you know when the warehouse approves and sends them.
          </p>
        </div>
        <OrderItemList items={placed.items} />
        <PriceSummary amounts={placed} className="mt-3 pt-4 border-t border-vanilla-300" />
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
            {needsQuote && quote && <PriceSummary amounts={quote.amounts} className={total ? '' : 'opacity-50'} />}
            <Button size="lg" className="w-full" disabled={submitting || problems.length > 0 || !isConnected || (isCustomer && !total)} onClick={placeOrder}>
              {submitting ? 'Placing order…' : !isConnected ? 'Waiting for connection' : problems.length ? 'Fix the marked items first' : isCustomer && !total && !error ? 'Working out the total…' : 'Place order'}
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
          <ul className="divide-y divide-vanilla-300 max-md:bg-milk-white max-md:border max-md:border-vanilla-300 max-md:rounded-[20px] max-md:px-3.5 md:-mt-4">
            {lines.map((l) => {
              const price = liveMaterials.find((m) => m.id === l.material_id)?.price_paise;
              return (
              <li key={l.material_id} className="py-3.5 md:py-4">
                <div className="flex items-center gap-3">
                  <BrandIllustration name={l.image_path} alt="" className="w-12 h-12 picture shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold leading-snug">{l.name}</p>
                    <p className="text-sm text-chocolate-600" title={price ? formatPrice(price, l.unit) : undefined}>
                      {price ? formatMoney(Math.round(price * l.quantity)) : formatQty(l.quantity, l.unit)}
                    </p>
                  </div>
                  {l.problem === 'gone' || l.problem === 'out' || l.problem === 'unpriced' ? null : (
                    <div className="shrink-0">
                      <QuantityStepper value={l.quantity} step={l.increment} max={l.max} name={l.name} unit={l.unit} onChange={(q) => updateQuantity(l.material_id, q)} />
                    </div>
                  )}
                  <button type="button" onClick={() => removeItem(l.material_id)} aria-label={`Remove ${l.name}`} className="w-9 md:w-11 h-11 -mr-2 md:-mr-1 rounded-full flex items-center justify-center text-chocolate-500 hover:text-rose-800 hover:bg-strawberry-pink">
                    <Icon name="trash" className="w-[18px] h-[18px]" />
                  </button>
                </div>
                {l.problem && (
                  <p className="mt-2 px-3 py-2 rounded-lg bg-strawberry-pink text-rose-950 text-sm">
                    {l.problem === 'gone' && 'The warehouse no longer offers this. Please remove it.'}
                    {l.problem === 'unpriced' && 'This has no price yet. Please remove it, or ask the warehouse.'}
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
              );
            })}
          </ul>
          <TextField className="mt-4" label="Note for the warehouse (optional)" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Please deliver before 4 PM" />
        </>
      )}
    </Sheet>
  );
};
