import React, { createContext, useContext, useEffect, useState } from 'react';
import { BasketItem, HqMaterial } from '@/types';
import { api } from '@/services/api';
import { useAuth } from './AuthContext';
import { useRealtime } from '@/hooks/useRealtime';

interface BasketContextType {
  items: BasketItem[];
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  liveMaterials: HqMaterial[];
  isConnected: boolean;
  totalDistinctCount: number;
  addToBasket: (mat: HqMaterial, qty: number) => void;
  updateQuantity: (materialId: number, quantity: number) => void;
  removeItem: (materialId: number) => void;
  clearBasket: () => void;
  refreshMaterials: () => Promise<void>;
}

const BasketContext = createContext<BasketContextType | undefined>(undefined);

export const BasketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { token, isBranch, user } = useAuth();
  const storageKey = user?.branch_code ? `ww_basket_${user.branch_code}` : 'ww_basket';

  const [items, setItems] = useState<BasketItem[]>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [liveMaterials, setLiveMaterials] = useState<HqMaterial[]>([]);

  const refreshMaterials = async () => {
    if (!token) return;
    try {
      const data = await api.hqGetInventory();
      setLiveMaterials(data);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      setItems(saved ? JSON.parse(saved) : []);
    } catch {
      setItems([]);
    }
  }, [storageKey]);

  useEffect(() => {
    localStorage.setItem(storageKey, JSON.stringify(items));
  }, [items, storageKey]);

  useEffect(() => {
    if (token && isBranch) {
      refreshMaterials();
    }
  }, [token, isBranch]);

  const { connected } = useRealtime(
    (evt) => {
      if (evt === 'inventory:updated' || evt === 'focus:revalidate') {
        refreshMaterials();
      }
    },
    [token, isBranch]
  );

  const addToBasket = (mat: HqMaterial, qty: number) => {
    if (qty <= 0 || mat.available_quantity <= 0) return;
    setItems((prev) => {
      const existing = prev.find((i) => i.material_id === mat.id);
      if (existing) {
        const capped = Math.min(mat.available_quantity, Number((existing.quantity + qty).toFixed(2)));
        return prev.map((i) => (i.material_id === mat.id ? { ...i, quantity: capped } : i));
      }
      return [
        ...prev,
        {
          material_id: mat.id,
          name: mat.name,
          unit: mat.unit,
          image_path: mat.image_path,
          quantity: Math.min(mat.available_quantity, qty),
          increment: mat.quantity_increment || 1,
        },
      ];
    });
  };

  const updateQuantity = (materialId: number, quantity: number) => {
    if (quantity <= 0) {
      setItems((prev) => prev.filter((i) => i.material_id !== materialId));
      return;
    }
    setItems((prev) =>
      prev.map((i) => (i.material_id === materialId ? { ...i, quantity: Number(quantity.toFixed(2)) } : i))
    );
  };

  const removeItem = (materialId: number) => {
    setItems((prev) => prev.filter((i) => i.material_id !== materialId));
  };

  const clearBasket = () => setItems([]);

  return (
    <BasketContext.Provider
      value={{
        items,
        drawerOpen,
        setDrawerOpen,
        liveMaterials,
        isConnected: connected,
        totalDistinctCount: items.length,
        addToBasket,
        updateQuantity,
        removeItem,
        clearBasket,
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
