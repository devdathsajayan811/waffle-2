import React, { useState } from 'react';
import { useBasket } from '@/context/BasketContext';
import { BrandIllustration } from '@/components/BrandIllustration';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState, FilterTabs, LoadError, PageHeader, QuantityStepper, SearchInput } from '@/components/shared';
import { PageTransition, SkeletonCard } from '@/components/MotionPrimitives';
import { formatQty } from '@/lib/format';
import { CATEGORIES } from '../../../shared/rules';

export const OrderMaterials: React.FC = () => {
  const { liveMaterials, materialsLoaded, materialsError, refreshMaterials, lines, addToBasket, updateQuantity } = useBasket();
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);

  const q = search.trim().toLowerCase();
  const shown = liveMaterials
    .filter(
      (m) =>
        (category === 'all' || m.category === category) &&
        (!inStockOnly || m.orderable_quantity > 0) &&
        (!q || `${m.name} ${m.category} ${m.description || ''}`.toLowerCase().includes(q))
    )
    .sort((a, b) => Number(b.orderable_quantity > 0) - Number(a.orderable_quantity > 0) || a.name.localeCompare(b.name));
  const categories = CATEGORIES.filter((c) => liveMaterials.some((m) => m.category === c));

  return (
    <PageTransition className="space-y-5">
      <PageHeader title="Order materials" description="Amounts are live and shared with the other branches." />

      <div className="space-y-2">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <SearchInput value={search} onChange={setSearch} placeholder="Search materials" className="flex-1" />
          <label className="flex items-center gap-2.5 h-11 text-sm font-semibold cursor-pointer">
            <input type="checkbox" checked={inStockOnly} onChange={(e) => setInStockOnly(e.target.checked)} className="w-5 h-5 accent-waffle-600" />
            In stock only
          </label>
        </div>
        <FilterTabs
          label="Category"
          value={category}
          onChange={setCategory}
          options={[{ value: 'all', label: 'All' }, ...categories.map((c) => ({ value: c as string, label: c as string }))]}
        />
      </div>

      {materialsError && <LoadError message={materialsError} onRetry={refreshMaterials} />}
      {!materialsLoaded ? (
        !materialsError && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((i) => <SkeletonCard key={i} className="h-72" />)}
          </div>
        )
      ) : shown.length === 0 ? (
        <div className="panel">
          <EmptyState image="empty-state" title="Nothing matches" hint="Try another word or category.">
            <Button variant="outline" onClick={() => { setSearch(''); setCategory('all'); setInStockOnly(false); }}>Show all materials</Button>
          </EmptyState>
        </div>
      ) : (
        <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {shown.map((m) => {
            const out = m.orderable_quantity <= 0;
            const line = lines.find((l) => l.material_id === m.id);
            return (
              <li key={m.id} className="panel overflow-hidden flex sm:flex-col">
                <div className="w-28 sm:w-full sm:h-36 shrink-0 bg-vanilla-100 p-3 flex items-center justify-center">
                  <BrandIllustration name={m.image_path} alt="" className={`w-full h-full max-h-32 rounded-lg ${out ? 'opacity-40 grayscale' : ''}`} />
                </div>
                <div className="p-4 flex-1 min-w-0 flex flex-col">
                  <h2 className="text-base font-bold leading-snug">{m.name}</h2>
                  <p className="text-sm mt-1 flex flex-wrap items-center gap-2">
                    {out ? (
                      <span className="text-rose-800 font-semibold">Out of stock</span>
                    ) : (
                      <>
                        <span className="text-chocolate-700">{formatQty(m.orderable_quantity, m.unit)} available</span>
                        {m.stock_status === 'Low Stock' && <Badge tone="orange">Running low</Badge>}
                      </>
                    )}
                  </p>
                  {m.quantity_increment !== 1 && !out && (
                    <p className="text-xs text-chocolate-600 mt-1">In steps of {formatQty(m.quantity_increment, m.unit)}</p>
                  )}
                  <div className="mt-auto pt-4">
                    {line && !out ? (
                      <QuantityStepper value={line.quantity} step={m.quantity_increment || 1} max={m.orderable_quantity} name={m.name} unit={m.unit} onChange={(n) => updateQuantity(m.id, n)} />
                    ) : (
                      <Button variant="outline" className="w-full h-11" disabled={out} aria-label={`Add ${m.name}`} onClick={() => addToBasket(m, m.quantity_increment || 1)}>
                        {out ? 'Unavailable' : 'Add'}
                      </Button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </PageTransition>
  );
};

export default OrderMaterials;
