import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { BasketItem, HqMaterial } from '@/types';
import { api } from '@/services/api';
import { useAuth } from './AuthContext';
import { useRealtime } from '@/hooks/useRealtime';
import { roundQty } from '../../shared/rules';

/** A basket line checked against live warehouse stock. */
export interface BasketLine extends BasketItem {
  /** Most that can be ordered right now, in whole order steps */
  max: number;
  problem: null | 'gone' | 'out' | 'too-many' | 'bad-step' | 'unpriced';
}

interface BasketContextType {
  lines: BasketLine[];
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  liveMaterials: HqMaterial[];
  materialsLoaded: boolean;
  materialsError: string | null;
  isConnected: boolean;
  /** Separate businesses see prices and pay; the shop's own carts don't */
  isCustomer: boolean;
  totalDistinctCount: number;
  /** Adds to the basket and returns how much was really added, which stock may limit. */
  addToBasket: (mat: HqMaterial, qty: number) => number;
  updateQuantity: (materialId: number, quantity: number) => void;
  removeItem: (materialId: number) => void;
  clearBasket: () => void;
  refreshMaterials: () => Promise<void>;
}

const BasketContext = createContext<BasketContextType | undefined>(undefined);

function readSaved(key: string | null): BasketItem[] {
  if (!key) return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(parsed) ? parsed.filter((i) => i?.material_id && i?.quantity > 0) : [];
  } catch {
    return [];
  }
}

export const BasketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isBranch } = useAuth();
  const active = !!user && isBranch;
  const storageKey = active && user?.branch_code ? `ww_basket_${user.branch_code}` : null;

  // The basket remembers whose it is, so switching accounts can never mix or overwrite baskets
  const [basket, setBasket] = useState<{ key: string | null; items: BasketItem[] }>({ key: null, items: [] });
  if (basket.key !== storageKey) setBasket({ key: storageKey, items: readSaved(storageKey) });
  const items = basket.key === storageKey ? basket.items : [];

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [liveMaterials, setLiveMaterials] = useState<HqMaterial[]>([]);
  const [materialsLoaded, setMaterialsLoaded] = useState(false);
  const [materialsError, setMaterialsError] = useState<string | null>(null);

  useEffect(() => {
    if (basket.key) localStorage.setItem(basket.key, JSON.stringify(basket.items));
  }, [basket]);

  const setItems = (fn: (prev: BasketItem[]) => BasketItem[]) => setBasket((b) => ({ ...b, items: fn(b.items) }));

  const refreshMaterials = useCallback(async () => {
    try {
      setLiveMaterials(await api.hqGetInventory());
      setMaterialsLoaded(true);
      setMaterialsError(null);
    } catch (err: any) {
      setMaterialsError(err.message || 'Could not load materials');
    }
  }, []);

  useEffect(() => {
    if (storageKey) {
      refreshMaterials();
    } else {
      setLiveMaterials([]);
      setMaterialsLoaded(false);
      setDrawerOpen(false);
    }
  }, [storageKey, refreshMaterials]);

  const { connected } = useRealtime((evt) => {
    if (evt === 'inventory:updated' || evt === 'branch:updated' || evt === 'focus:revalidate') refreshMaterials();
  }, active);

  const lines = useMemo<BasketLine[]>(
    () =>
      items.map((it) => {
        const live = liveMaterials.find((m) => m.id === it.material_id);
        if (!live) return { ...it, max: it.quantity, problem: materialsLoaded ? 'gone' : null };
        const max = live.orderable_quantity;
        const increment = live.quantity_increment || 1;
        const ratio = it.quantity / increment;
        const problem =
          live.sale_problem ? 'unpriced' : max <= 0 ? 'out' : it.quantity > max ? 'too-many' : Math.abs(ratio - Math.round(ratio)) > 1e-6 ? 'bad-step' : null;
        return { ...it, name: live.name, unit: live.unit, image_path: live.image_path, increment, max, problem };
      }),
    [items, liveMaterials, materialsLoaded]
  );

  const addToBasket = (mat: HqMaterial, qty: number) => {
    if (mat.sale_problem) return 0;
    const current = items.find((i) => i.material_id === mat.id)?.quantity || 0;
    const next = Math.min(mat.orderable_quantity, roundQty(current + qty));
    const added = roundQty(next - current);
    if (added <= 0) return 0;
    const line: BasketItem = {
      material_id: mat.id,
      name: mat.name,
      unit: mat.unit,
      image_path: mat.image_path,
      quantity: next,
      increment: mat.quantity_increment || 1,
    };
    setItems((prev) =>
      prev.some((i) => i.material_id === mat.id) ? prev.map((i) => (i.material_id === mat.id ? line : i)) : [...prev, line]
    );
    return added;
  };

  const removeItem = (materialId: number) => setItems((prev) => prev.filter((i) => i.material_id !== materialId));

  const updateQuantity = (materialId: number, quantity: number) => {
    if (quantity <= 0) return removeItem(materialId);
    setItems((prev) => prev.map((i) => (i.material_id === materialId ? { ...i, quantity: roundQty(quantity) } : i)));
  };

  return (
    <BasketContext.Provider
      value={{
        lines,
        drawerOpen,
        setDrawerOpen,
        liveMaterials,
        materialsLoaded,
        materialsError,
        isConnected: connected,
        isCustomer: user?.branch_ownership === 'CUSTOMER',
        totalDistinctCount: items.length,
        addToBasket,
        updateQuantity,
        removeItem,
        clearBasket: () => setItems(() => []),
        refreshMaterials,
      }}
    >
      {children}
    </BasketContext.Provider>
  );
};

export const useBasket = () => {
  const ctx = useContext(BasketContext);
  if (!ctx) throw new Error('useBasket must be used within BasketProvider');
  return ctx;
};
