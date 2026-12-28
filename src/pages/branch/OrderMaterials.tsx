import React, { useEffect, useState } from 'react';
import { Minus, Plus, Search, ShoppingBasket, Check } from 'lucide-react';
import { useBasket } from '@/context/BasketContext';
import { HqMaterial } from '@/types';
import { BrandIllustration } from '@/components/BrandIllustration';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PageTransition, SkeletonCard } from '@/components/MotionPrimitives';

const CATEGORIES = [
  'all',
  'Waffle ingredients',
  'Dairy',
  'Chocolate and spreads',
  'Toppings',
  'Syrups',
  'Fruits',
  'Packaging',
  'Other materials',
];

export const OrderMaterials: React.FC = () => {
  const { liveMaterials, refreshMaterials, addToBasket, setDrawerOpen, totalDistinctCount, items: basketItems } = useBasket();

  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [availableOnly, setAvailableOnly] = useState(false);
  const [sort, setSort] = useState('name');
  const [loading, setLoading] = useState(liveMaterials.length === 0);
  const [qtyDrafts, setQtyDrafts] = useState<Record<number, number>>({});
  const [justAddedId, setJustAddedId] = useState<number | null>(null);

  useEffect(() => {
    refreshMaterials().finally(() => setLoading(false));
  }, []);

  const filtered = liveMaterials
    .filter((m) => {
      if (category !== 'all' && m.category !== category) return false;
      if (availableOnly && m.available_quantity <= 0) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          m.name.toLowerCase().includes(q) ||
          m.category.toLowerCase().includes(q) ||
          (m.description || '').toLowerCase().includes(q)
        );
      }
      return true;
    })
    .sort((a, b) => {
      if (sort === 'low_first') return a.available_quantity - b.available_quantity;
      if (sort === 'high_first') return b.available_quantity - a.available_quantity;
      return a.name.localeCompare(b.name);
    });

  const getQty = (m: HqMaterial) => {
    const step = m.quantity_increment || 1;
    const raw = qtyDrafts[m.id] ?? step;
    return Math.min(Math.max(step, raw), Math.max(step, m.available_quantity));
  };

  const handleAdd = (m: HqMaterial) => {
    if (m.available_quantity <= 0) return;
    const q = Math.min(getQty(m), m.available_quantity);
    addToBasket(m, q);
    setJustAddedId(m.id);
    setTimeout(() => setJustAddedId((curr) => (curr === m.id ? null : curr)), 1200);
  };

  return (
    <PageTransition className="space-y-5 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-2xl sm:text-3xl text-dark-chocolate">Stock up your cart.</h1>
          <p className="text-xs text-chocolate-500 mt-0.5">
            Live quantities from the shared Waffle &amp; Whisk central warehouse.
          </p>
        </div>

        <Button onClick={() => setDrawerOpen(true)} size="lg" className="shrink-0">
          <ShoppingBasket className="w-4 h-4" />
          <span>View Basket ({totalDistinctCount})</span>
        </Button>
      </div>

      {/* Marketplace Controls */}
      <div className="bg-milk-white rounded-[20px] border border-vanilla-300/80 p-4 shadow-soft space-y-3">
        <div className="flex flex-col md:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-chocolate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search chocolate sauce, premix, boxes, milk..."
              className="w-full pl-10 pr-4 py-2.5 text-xs rounded-[12px] border border-vanilla-300 bg-vanilla-100/40 focus:bg-milk-white focus:outline-none focus:ring-2 focus:ring-waffle-yellow"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setAvailableOnly(!availableOnly)}
              className={`px-3.5 py-2 rounded-[12px] text-xs font-bold border transition-colors ${
                availableOnly
                  ? 'bg-pistachio-green border-emerald-300 text-emerald-950'
                  : 'bg-milk-white border-vanilla-300 text-chocolate-700'
              }`}
            >
              Available Only
            </button>

            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              aria-label="Sort materials"
              className="px-3.5 py-2 rounded-[12px] border border-vanilla-300 bg-milk-white text-xs font-bold text-chocolate-800"
            >
              <option value="name">Sort: A – Z</option>
              <option value="high_first">Availability: High to Low</option>
              <option value="low_first">Availability: Low to High</option>
            </select>
          </div>
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              onClick={() => setCategory(c)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-colors ${
                category === c ? 'bg-waffle-yellow text-dark-chocolate' : 'bg-vanilla-100 text-chocolate-600 hover:bg-vanilla-200'
              }`}
            >
              {c === 'all' ? 'All Ingredients' : c}
            </button>
          ))}
        </div>
      </div>

      {/* Grocery Marketplace Grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          <SkeletonCard className="h-72" />
          <SkeletonCard className="h-72" />
          <SkeletonCard className="h-72" />
          <SkeletonCard className="h-72" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-milk-white rounded-[22px] border border-vanilla-300/80 p-12 text-center space-y-3">
          <div className="w-24 h-24 mx-auto rounded-2xl overflow-hidden">
            <BrandIllustration name="empty-state" className="w-full h-full" />
          </div>
          <p className="font-display font-bold text-base text-dark-chocolate">No matching ingredients</p>
          <p className="text-xs text-chocolate-500">Try clearing your search or category filter.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((m) => {
            const isOut = m.available_quantity <= 0;
            const isLow = !isOut && m.available_quantity <= m.low_stock_threshold;
            const step = m.quantity_increment || 1;
            const qty = getQty(m);
            const inBasket = basketItems.find((b) => b.material_id === m.id);
            const justAdded = justAddedId === m.id;

            return (
              <div
                key={m.id}
                className={`bg-milk-white rounded-[22px] border p-4 shadow-soft flex flex-col justify-between space-y-4 transition-all ${
                  isOut ? 'border-vanilla-300/70 opacity-85' : 'border-vanilla-300/90 hover:shadow-elevate'
                }`}
              >
                <div>
                  <div className="relative aspect-[4/3] w-full rounded-2xl bg-vanilla-100 border border-vanilla-200 p-3 mb-3 overflow-hidden flex items-center justify-center">
                    <BrandIllustration
                      name={m.image_path}
                      alt={m.name}
                      className={`w-full h-full rounded-xl ${isOut ? 'opacity-45 grayscale-[35%]' : ''}`}
                    />
                    <div className="absolute top-2.5 right-2.5">
                      {isOut ? (
                        <Badge tone="red">Out of Stock</Badge>
                      ) : isLow ? (
                        <Badge tone="orange">Only {m.available_quantity} left!</Badge>
                      ) : (
                        <Badge tone="green">Available</Badge>
                      )}
                    </div>
                  </div>

                  <span className="text-[10px] font-bold text-chocolate-400">{m.category}</span>
                  <h3 className="font-bold text-base text-dark-chocolate leading-snug mt-0.5">{m.name}</h3>
                  {m.description && <p className="text-xs text-chocolate-500 mt-1 line-clamp-2">{m.description}</p>}

                  <p className={`text-xs font-extrabold mt-2 tabular-nums ${isOut ? 'text-rose-700' : 'text-caramel-brown'}`}>
                    {isOut
                      ? 'Currently unavailable'
                      : `${m.available_quantity} ${m.unit} available`}
                  </p>
                </div>

                <div className="space-y-2.5 pt-2 border-t border-vanilla-200">
                  <div className="flex items-center justify-between bg-vanilla-100 rounded-[12px] p-1 border border-vanilla-200">
                    <button
                      type="button"
                      disabled={isOut || qty <= step}
                      aria-label={`Decrease ${m.name} quantity`}
                      onClick={() =>
                        setQtyDrafts((p) => ({
                          ...p,
                          [m.id]: Math.max(step, Number((qty - step).toFixed(2))),
                        }))
                      }
                      className="w-10 h-10 rounded-[10px] bg-milk-white border border-vanilla-300 flex items-center justify-center text-dark-chocolate disabled:opacity-40"
                    >
                      <Minus className="w-4 h-4" />
                    </button>

                    <span className="text-sm font-extrabold text-dark-chocolate tabular-nums px-2">
                      {isOut ? 0 : qty} <span className="text-xs font-semibold text-chocolate-500">{m.unit}</span>
                    </span>

                    <button
                      type="button"
                      disabled={isOut || qty + step > m.available_quantity}
                      aria-label={`Increase ${m.name} quantity`}
                      onClick={() =>
                        setQtyDrafts((p) => ({
                          ...p,
                          [m.id]: Math.min(m.available_quantity, Number((qty + step).toFixed(2))),
                        }))
                      }
                      className="w-10 h-10 rounded-[10px] bg-waffle-yellow flex items-center justify-center text-dark-chocolate hover:bg-honey-orange disabled:opacity-40"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>

                  <Button
                    size="lg"
                    variant={isOut ? 'secondary' : justAdded ? 'success' : 'primary'}
                    className="w-full"
                    disabled={isOut}
                    onClick={() => handleAdd(m)}
                  >
                    {isOut ? (
                      <span>Out of Stock</span>
                    ) : justAdded ? (
                      <>
                        <Check className="w-4 h-4" />
                        <span>Added to Basket!</span>
                      </>
                    ) : (
                      <span>
                        Add to Basket{inBasket ? ` (${inBasket.quantity} in basket)` : ''}
                      </span>
                    )}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </PageTransition>
  );
};

export default OrderMaterials;
