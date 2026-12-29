import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '@/context/AuthContext';
import { useBasket } from '@/context/BasketContext';
import { useIsPhone } from '@/hooks/useMediaQuery';
import { HqMaterial } from '@/types';
import { BrandIllustration } from '@/components/BrandIllustration';
import { Icon } from '@/components/Icon';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState, FilterTabs, LoadError, PageHeader, QuantityStepper, SearchInput } from '@/components/shared';
import { PageTransition, SkeletonCard } from '@/components/MotionPrimitives';
import { formatMoney, formatPrice, formatQty } from '@/lib/format';
import { cn } from '@/lib/utils';
import { CATEGORIES } from '../../../shared/rules';

export const OrderMaterials: React.FC = () => {
  const { liveMaterials, materialsLoaded, materialsError, refreshMaterials, lines, addToBasket, updateQuantity, setDrawerOpen, isCustomer } = useBasket();
  const { settings } = useAuth();
  const isPhone = useIsPhone();
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);

  const lineOf = (m: HqMaterial) => lines.find((l) => l.material_id === m.id);
  const isOut = (m: HqMaterial) => m.orderable_quantity <= 0 || !!m.sale_problem;
  // "In basket" exists only as a phone chip
  const filter = !isPhone && category === 'basket' ? 'all' : category;

  const q = search.trim().toLowerCase();
  const shown = liveMaterials
    .filter(
      (m) =>
        (filter === 'all' || (filter === 'basket' ? !!lineOf(m) : m.category === filter)) &&
        (!inStockOnly || m.orderable_quantity > 0) &&
        (!q || `${m.name} ${m.category} ${m.description || ''}`.toLowerCase().includes(q))
    )
    .sort((a, b) => Number(isOut(a)) - Number(isOut(b)) || a.name.localeCompare(b.name));
  const categories = CATEGORIES.filter((c) => liveMaterials.some((m) => m.category === c));
  const options = [
    { value: 'all', label: 'All', count: isPhone ? liveMaterials.length : undefined },
    ...(isPhone && lines.length ? [{ value: 'basket', label: 'In basket', count: lines.length }] : []),
    ...categories.map((c) => ({ value: c as string, label: c as string })),
  ];

  const addsGst = settings?.gst_status === 'REGULAR' && !settings?.price_includes_gst;
  const estimate = lines.reduce((sum, l) => sum + Math.round((liveMaterials.find((m) => m.id === l.material_id)?.price_paise || 0) * l.quantity), 0);

  const stock = (m: HqMaterial) =>
    m.sale_problem ? 'No price yet' : m.orderable_quantity <= 0 ? 'Out of stock' : `${formatQty(m.orderable_quantity, m.unit)} available`;
  const price = (m: HqMaterial) =>
    !!m.price_paise &&
    !m.sale_problem && (
      <>
        {formatPrice(m.price_paise, m.unit)}
        {!!m.gst_rate && addsGst && <span className="font-normal text-chocolate-600"> + {m.gst_rate}% GST</span>}
      </>
    );
  const step = (m: HqMaterial) => m.quantity_increment !== 1 && !isOut(m) && <span className="block text-xs text-chocolate-600">In steps of {formatQty(m.quantity_increment, m.unit)}</span>;
  const stepper = (m: HqMaterial, quantity: number) => (
    <QuantityStepper value={quantity} step={m.quantity_increment || 1} max={m.orderable_quantity} name={m.name} unit={m.unit} onChange={(n) => updateQuantity(m.id, n)} />
  );

  const phoneRow = (m: HqMaterial) => {
    const line = lineOf(m);
    const out = isOut(m);
    return (
      <li key={m.id} className={cn('p-3 flex items-center gap-3', line && 'bg-waffle-100')}>
        <BrandIllustration name={m.image_path} alt="" className={cn('w-[52px] h-[52px] picture shrink-0', out && 'opacity-40 grayscale')} />
        <div className="flex-1 min-w-0">
          <h3 className="text-sm font-bold leading-snug">{m.name}</h3>
          {price(m) && <p className="text-xs font-semibold">{price(m)}</p>}
          <p className={cn('text-xs', out ? 'text-rose-800 font-semibold' : 'text-chocolate-600')}>
            {m.stock_status === 'Low Stock' && !out ? `Running low, ${formatQty(m.orderable_quantity, m.unit)} left` : stock(m)}
          </p>
          {step(m)}
        </div>
        {line && !out
          ? stepper(m, line.quantity)
          : !out && (
              <button type="button" aria-label={`Add ${m.name}`} onClick={() => addToBasket(m, m.quantity_increment || 1)} className="w-11 h-11 shrink-0 rounded-full bg-waffle-yellow hover:bg-honey-orange flex items-center justify-center">
                <Icon name="plus" />
              </button>
            )}
      </li>
    );
  };

  const card = (m: HqMaterial) => {
    const line = lineOf(m);
    const out = isOut(m);
    return (
      <li key={m.id} className={cn('rounded-[20px] border p-2.5 flex flex-col', line ? 'bg-waffle-100 border-waffle-600' : 'bg-milk-white border-vanilla-300')}>
        <div className="relative picture rounded-[14px] h-48 p-3">
          <BrandIllustration name={m.image_path} alt="" className={cn('h-full aspect-square mx-auto soft-edges', out && 'opacity-40 grayscale')} />
          {m.stock_status === 'Low Stock' && !out && <Badge tone="orange" className="absolute left-2.5 top-2.5">Running low</Badge>}
        </div>
        <div className="px-2 pt-3.5 pb-1.5 flex-1 flex flex-col">
          <h2 className="font-bold leading-snug">{m.name}</h2>
          <p className={cn('text-sm mt-0.5', out ? 'text-rose-800 font-semibold' : 'text-chocolate-600')}>{stock(m)}</p>
          {step(m)}
          <div className="mt-auto pt-3.5 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-bold">{price(m)}</p>
            {out ? (
              <Button size="sm" variant="outline" disabled>Unavailable</Button>
            ) : line ? (
              stepper(m, line.quantity)
            ) : (
              <Button size="sm" className="h-11" aria-label={`Add ${m.name}`} onClick={() => addToBasket(m, m.quantity_increment || 1)}><Icon name="plus" className="w-[18px] h-[18px]" /> Add</Button>
            )}
          </div>
        </div>
      </li>
    );
  };

  return (
    <PageTransition className={cn('space-y-3.5 md:space-y-5', isPhone && lines.length > 0 && 'pb-20')}>
      <h1 className="sr-only md:hidden">Order materials</h1>
      <div className="hidden md:block !mt-0"><PageHeader title="Order materials" description="Amounts are live and shared with the other branches." /></div>

      <div className="max-md:!mt-0 flex items-center gap-4">
        <SearchInput value={search} onChange={setSearch} placeholder="Search materials" className="flex-1" />
        <label className="hidden md:flex items-center gap-2.5 h-12 px-4 rounded-[14px] border border-vanilla-400 bg-milk-white text-sm font-semibold cursor-pointer">
          <input type="checkbox" checked={inStockOnly} onChange={(e) => setInStockOnly(e.target.checked)} className="w-5 h-5 accent-waffle-600" />
          In stock only
        </label>
      </div>
      <FilterTabs label="Category" value={filter} onChange={setCategory} options={options} />
      <label className="md:hidden flex items-center gap-2.5 h-11 text-sm font-semibold">
        <input type="checkbox" checked={inStockOnly} onChange={(e) => setInStockOnly(e.target.checked)} className="w-5 h-5 accent-waffle-600" />
        In stock only
      </label>

      {materialsError && <LoadError message={materialsError} onRetry={refreshMaterials} />}
      {!materialsLoaded ? (
        !materialsError && (
          <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((i) => <SkeletonCard key={i} className="h-28 md:h-72" />)}
          </div>
        )
      ) : shown.length === 0 ? (
        <div className="panel">
          <EmptyState title="Nothing matches" hint="Try another word or category.">
            <Button variant="outline" onClick={() => { setSearch(''); setCategory('all'); setInStockOnly(false); }}>Show all materials</Button>
          </EmptyState>
        </div>
      ) : isPhone ? (
        [...new Set(shown.map((m) => m.category))]
          .sort((a, b) => (CATEGORIES as readonly string[]).indexOf(a) - (CATEGORIES as readonly string[]).indexOf(b))
          .map((c) => {
            const inGroup = shown.filter((m) => m.category === c);
            const picked = inGroup.filter(lineOf).length;
            return (
              <section key={c}>
                <div className="flex items-baseline justify-between mb-2">
                  <h2 className="font-sans font-bold">{c}</h2>
                  {picked > 0 && <span className="text-xs font-semibold text-caramel-brown">{picked} in basket</span>}
                </div>
                <ul className="panel overflow-hidden divide-y divide-vanilla-300">{inGroup.map(phoneRow)}</ul>
              </section>
            );
          })
      ) : (
        <ul className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">{shown.map(card)}</ul>
      )}

      {isPhone &&
        lines.length > 0 &&
        createPortal(
          <div className="fixed inset-x-4 bottom-[calc(88px+env(safe-area-inset-bottom))] z-20 rounded-[20px] bg-dark-chocolate text-vanilla-100 pl-4 pr-2.5 py-2.5 flex items-center gap-3 shadow-soft-lg">
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-bold">
                {lines.length} {lines.length === 1 ? 'material' : 'materials'}
                {isCustomer && `, ${formatMoney(estimate)}${addsGst ? ' + GST' : ''}`}
              </span>
              <span className="block text-xs text-vanilla-300">Nothing is reserved yet</span>
            </span>
            <Button onClick={() => setDrawerOpen(true)}>View basket</Button>
          </div>,
          document.body
        )}
    </PageTransition>
  );
};

export default OrderMaterials;
