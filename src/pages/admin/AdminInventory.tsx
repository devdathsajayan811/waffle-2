import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { LayoutGrid, Table2, Plus, Search, Edit3, SlidersHorizontal } from 'lucide-react';
import { api } from '@/services/api';
import { HqMaterial } from '@/types';
import { useRealtime } from '@/hooks/useRealtime';
import { BrandIllustration } from '@/components/BrandIllustration';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import { Modal } from '@/components/Modal';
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

const UNITS = ['Pieces', 'Bottles', 'Packets', 'Boxes', 'Kilograms', 'Grams', 'Litres', 'Millilitres'];

const ASSETS = [
  { path: '/assets/premix.jpg', label: 'Waffle Premix' },
  { path: '/assets/flour.jpg', label: 'Flour Bag' },
  { path: '/assets/chocolate-sauce.jpg', label: 'Chocolate Sauce' },
  { path: '/assets/white-chocolate-sauce.svg', label: 'White Chocolate Sauce' },
  { path: '/assets/dark-chocolate-sauce.svg', label: 'Dark Chocolate Sauce' },
  { path: '/assets/milk.jpg', label: 'Milk Carton' },
  { path: '/assets/butter.jpg', label: 'Butter Block' },
  { path: '/assets/eggs.svg', label: 'Eggs' },
  { path: '/assets/sugar-jar.svg', label: 'Sugar Jar' },
  { path: '/assets/strawberry-topping.jpg', label: 'Strawberry Topping' },
  { path: '/assets/maple-syrup.svg', label: 'Maple Syrup' },
  { path: '/assets/ice-cream.svg', label: 'Ice Cream Tub' },
  { path: '/assets/waffle-packaging.svg', label: 'Waffle Boxes' },
  { path: '/assets/paper-cups.svg', label: 'Paper Cups' },
  { path: '/assets/cutlery.svg', label: 'Disposable Spoons' },
  { path: '/assets/napkins.svg', label: 'Napkins' },
];

export const AdminInventory: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [materials, setMaterials] = useState<HqMaterial[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'cards' | 'table'>('cards');
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState(searchParams.get('search') || '');

  // Add Stock / Adjust Drawer
  const [drawerMat, setDrawerMat] = useState<HqMaterial | null>(null);
  const [drawerMode, setDrawerMode] = useState<'add' | 'adjust'>('add');
  const [qtyInput, setQtyInput] = useState('5');
  const [notesInput, setNotesInput] = useState('');
  const [drawerSaving, setDrawerSaving] = useState(false);
  const [drawerErr, setDrawerErr] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Add/Edit Material Modal
  const [matModalOpen, setMatModalOpen] = useState(false);
  const [editingMat, setEditingMat] = useState<HqMaterial | null>(null);
  const [mName, setMName] = useState('');
  const [mSku, setMSku] = useState('');
  const [mCat, setMCat] = useState('Waffle ingredients');
  const [mImg, setMImg] = useState('/assets/premix.jpg');
  const [mDesc, setMDesc] = useState('');
  const [mUnit, setMUnit] = useState('Bottles');
  const [mInc, setMInc] = useState('1');
  const [mInit, setMInit] = useState('10');
  const [mThresh, setMThresh] = useState('4');
  const [mCost, setMCost] = useState('150');
  const [matSaving, setMatSaving] = useState(false);

  const loadInventory = async () => {
    try {
      const data = await api.hqGetInventory({ category, search });
      setMaterials(data);

      const addStockId = searchParams.get('addStockId');
      if (addStockId) {
        const found = data.find((m) => m.id === Number(addStockId));
        if (found) {
          openStockDrawer(found, 'add');
          setSearchParams({});
        }
      }
      if (searchParams.get('action') === 'new-material') {
        openNewMaterial();
        setSearchParams({});
      } else if (searchParams.get('action') === 'add-stock' && data.length > 0 && !drawerMat) {
        openStockDrawer(data[0], 'add');
        setSearchParams({});
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInventory();
  }, [category, search]);

  useRealtime((evt) => {
    if (evt === 'inventory:updated' || evt === 'focus:revalidate') {
      loadInventory();
    }
  });

  const openStockDrawer = (mat: HqMaterial, mode: 'add' | 'adjust') => {
    setDrawerMat(mat);
    setDrawerMode(mode);
    setQtyInput(mode === 'add' ? '5' : '-1');
    setNotesInput('');
    setDrawerErr(null);
  };

  const handleConfirmDrawer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!drawerMat) return;
    setDrawerErr(null);
    setDrawerSaving(true);
    try {
      if (drawerMode === 'add') {
        await api.hqAddStock(drawerMat.id, Number(qtyInput), notesInput);
        setToastMsg(`Added ${qtyInput} ${drawerMat.unit} of ${drawerMat.name}. Synced to all branches!`);
      } else {
        await api.hqAdjustStock(drawerMat.id, Number(qtyInput), notesInput);
        setToastMsg(`Adjusted ${drawerMat.name} stock by ${qtyInput} ${drawerMat.unit}.`);
      }
      setDrawerMat(null);
      loadInventory();
      setTimeout(() => setToastMsg(null), 4000);
    } catch (err: any) {
      setDrawerErr(err.message || 'Operation failed');
    } finally {
      setDrawerSaving(false);
    }
  };

  const openNewMaterial = () => {
    setEditingMat(null);
    setMName('');
    setMSku('');
    setMCat('Waffle ingredients');
    setMImg('/assets/premix.jpg');
    setMDesc('');
    setMUnit('Bottles');
    setMInc('1');
    setMInit('10');
    setMThresh('4');
    setMCost('150');
    setMatModalOpen(true);
  };

  const openEditMaterial = (m: HqMaterial) => {
    setEditingMat(m);
    setMName(m.name);
    setMSku(m.sku);
    setMCat(m.category);
    setMImg(m.image_path);
    setMDesc(m.description || '');
    setMUnit(m.unit);
    setMInc(String(m.quantity_increment || 1));
    setMThresh(String(m.low_stock_threshold));
    setMCost(String(m.internal_cost || 0));
    setMatModalOpen(true);
  };

  const handleSaveMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    setMatSaving(true);
    try {
      if (editingMat) {
        await api.hqUpdateMaterial(editingMat.id, {
          name: mName,
          category: mCat,
          description: mDesc,
          image_path: mImg,
          unit: mUnit,
          quantity_increment: Number(mInc),
          low_stock_threshold: Number(mThresh),
          internal_cost: Number(mCost),
        });
      } else {
        await api.hqCreateMaterial({
          name: mName,
          sku: mSku,
          category: mCat,
          description: mDesc,
          image_path: mImg,
          unit: mUnit,
          quantity_increment: Number(mInc),
          initial_stock: Number(mInit),
          low_stock_threshold: Number(mThresh),
          internal_cost: Number(mCost),
        });
      }
      setMatModalOpen(false);
      loadInventory();
    } catch (err: any) {
      alert(err.message || 'Failed to save material');
    } finally {
      setMatSaving(false);
    }
  };

  const statusTone = (s: string) => (s === 'Available' ? 'green' : s === 'Low Stock' ? 'orange' : 'red');

  const previewPhysical =
    drawerMat && !isNaN(Number(qtyInput))
      ? Number(((drawerMat.physical_quantity || 0) + Number(qtyInput)).toFixed(2))
      : drawerMat?.physical_quantity || 0;
  const previewAvailable =
    drawerMat ? Math.max(0, Number((previewPhysical - (drawerMat.reserved_quantity || 0)).toFixed(2))) : 0;

  return (
    <PageTransition className="space-y-5 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display font-bold text-2xl text-dark-chocolate">Central Inventory</h2>
          <p className="text-xs text-chocolate-500 mt-0.5">
            One shared warehouse inventory — physical stock, reserved quantities, and live branch availability.
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <div className="bg-milk-white border border-vanilla-300 rounded-[12px] p-1 flex">
            <button
              onClick={() => setView('cards')}
              aria-label="Card view"
              className={`p-1.5 rounded-lg ${view === 'cards' ? 'bg-waffle-100 text-caramel-brown' : 'text-chocolate-400'}`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              onClick={() => setView('table')}
              aria-label="Table view"
              className={`p-1.5 rounded-lg ${view === 'table' ? 'bg-waffle-100 text-caramel-brown' : 'text-chocolate-400'}`}
            >
              <Table2 className="w-4 h-4" />
            </button>
          </div>
          <Button onClick={openNewMaterial}>
            <Plus className="w-4 h-4" />
            <span>Add Ingredient</span>
          </Button>
        </div>
      </div>

      {toastMsg && (
        <div className="p-3.5 rounded-2xl bg-pistachio-green/70 border border-emerald-300 text-emerald-950 text-xs font-bold">
          {toastMsg}
        </div>
      )}

      {/* Search & Categories */}
      <div className="bg-milk-white rounded-[18px] border border-vanilla-300/80 p-3.5 shadow-soft space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-chocolate-400 absolute left-3.5 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ingredient name, SKU, or category..."
            className="w-full pl-9 pr-4 py-2 text-xs rounded-[12px] border border-vanilla-300 bg-vanilla-100/40 focus:bg-milk-white focus:outline-none focus:ring-2 focus:ring-waffle-yellow"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              onClick={() => setCategory(c)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
                category === c ? 'bg-waffle-yellow text-dark-chocolate' : 'bg-vanilla-100 text-chocolate-600 hover:bg-vanilla-200'
              }`}
            >
              {c === 'all' ? 'All Categories' : c}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          <SkeletonCard className="h-64" />
          <SkeletonCard className="h-64" />
          <SkeletonCard className="h-64" />
          <SkeletonCard className="h-64" />
        </div>
      ) : view === 'cards' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {materials.map((m) => (
            <div key={m.id} className="bg-milk-white rounded-[20px] border border-vanilla-300/80 p-4 shadow-soft flex flex-col justify-between space-y-3.5">
              <div className="flex items-start justify-between gap-2">
                <div className="w-16 h-16 rounded-2xl bg-vanilla-100 border border-vanilla-200 p-1.5 shrink-0 overflow-hidden">
                  <BrandIllustration name={m.image_path} alt={m.name} className="w-full h-full rounded-xl" />
                </div>
                <Badge tone={statusTone(m.stock_status)}>{m.stock_status}</Badge>
              </div>

              <div>
                <span className="text-[10px] font-bold text-chocolate-400">
                  {m.sku} • {m.category}
                </span>
                <h3 className="font-bold text-sm text-dark-chocolate mt-0.5">{m.name}</h3>
                {m.description && <p className="text-[11px] text-chocolate-500 mt-0.5 line-clamp-1">{m.description}</p>}
              </div>

              <div className="rounded-xl bg-vanilla-100/70 border border-vanilla-200 p-2.5 space-y-1 text-xs tabular-nums">
                <div className="flex justify-between">
                  <span className="text-chocolate-500">Physical warehouse</span>
                  <span className="font-bold text-dark-chocolate">{m.physical_quantity} {m.unit}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-chocolate-500">Reserved for orders</span>
                  <span className="font-bold text-caramel-brown">{m.reserved_quantity} {m.unit}</span>
                </div>
                <div className="flex justify-between pt-1 border-t border-vanilla-200">
                  <span className="font-bold text-chocolate-700">Available to order</span>
                  <span className={`font-extrabold ${m.available_quantity <= 0 ? 'text-rose-700' : 'text-emerald-800'}`}>
                    {m.available_quantity} {m.unit}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  onClick={() => openEditMaterial(m)}
                  className="px-2.5 py-2 rounded-[10px] bg-vanilla-100 hover:bg-vanilla-200 text-chocolate-700 text-xs font-bold flex items-center space-x-1"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
                <button
                  onClick={() => openStockDrawer(m, 'adjust')}
                  className="px-2.5 py-2 rounded-[10px] bg-vanilla-100 hover:bg-vanilla-200 text-chocolate-700 text-xs font-bold"
                  title="Adjust stock"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                </button>
                <Button size="sm" className="flex-1" onClick={() => openStockDrawer(m, 'add')}>
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Stock</span>
                </Button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-milk-white rounded-[20px] border border-vanilla-300/80 shadow-soft overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-vanilla-100 text-chocolate-600 font-bold">
                <tr>
                  <th className="px-4 py-3">Material</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3 text-right">Physical</th>
                  <th className="px-4 py-3 text-right">Reserved</th>
                  <th className="px-4 py-3 text-right">Available</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-vanilla-200">
                {materials.map((m) => (
                  <tr key={m.id} className="hover:bg-vanilla-100/40">
                    <td className="px-4 py-3">
                      <div className="flex items-center space-x-2.5">
                        <div className="w-9 h-9 rounded-lg bg-vanilla-100 p-0.5 overflow-hidden">
                          <BrandIllustration name={m.image_path} className="w-full h-full rounded" />
                        </div>
                        <div>
                          <span className="font-bold text-dark-chocolate block">{m.name}</span>
                          <span className="text-[10px] text-chocolate-400">{m.sku}</span>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-chocolate-600">{m.category}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">{m.physical_quantity} {m.unit}</td>
                    <td className="px-4 py-3 text-right font-semibold text-caramel-brown tabular-nums">{m.reserved_quantity} {m.unit}</td>
                    <td className="px-4 py-3 text-right font-extrabold tabular-nums">{m.available_quantity} {m.unit}</td>
                    <td className="px-4 py-3"><Badge tone={statusTone(m.stock_status)}>{m.stock_status}</Badge></td>
                    <td className="px-4 py-3 text-right space-x-1.5">
                      <Button size="sm" variant="outline" onClick={() => openEditMaterial(m)}>Edit</Button>
                      <Button size="sm" onClick={() => openStockDrawer(m, 'add')}>Add Stock</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Stock / Adjust Side Drawer */}
      <Sheet
        open={!!drawerMat}
        onClose={() => setDrawerMat(null)}
        title={drawerMode === 'add' ? 'Add Stock to Warehouse' : 'Adjust Warehouse Stock'}
        subtitle={drawerMat ? `${drawerMat.name} (${drawerMat.sku})` : ''}
      >
        {drawerMat && (
          <form onSubmit={handleConfirmDrawer} className="space-y-5">
            <div className="flex items-center space-x-3.5 p-3.5 rounded-2xl bg-vanilla-100 border border-vanilla-200">
              <div className="w-14 h-14 rounded-xl bg-milk-white p-1 shrink-0 overflow-hidden">
                <BrandIllustration name={drawerMat.image_path} className="w-full h-full rounded-lg" />
              </div>
              <div>
                <p className="font-bold text-sm text-dark-chocolate">{drawerMat.name}</p>
                <p className="text-xs text-chocolate-500">Measured in {drawerMat.unit}</p>
              </div>
            </div>

            {/* Mode Switcher */}
            <div className="grid grid-cols-2 gap-2 bg-vanilla-100 p-1 rounded-btn">
              <button
                type="button"
                onClick={() => {
                  setDrawerMode('add');
                  setQtyInput('5');
                  setDrawerErr(null);
                }}
                className={`py-2 rounded-lg text-xs font-bold ${drawerMode === 'add' ? 'bg-waffle-yellow text-dark-chocolate' : 'text-chocolate-500'}`}
              >
                Add Stock
              </button>
              <button
                type="button"
                onClick={() => {
                  setDrawerMode('adjust');
                  setQtyInput('-1');
                  setDrawerErr(null);
                }}
                className={`py-2 rounded-lg text-xs font-bold ${drawerMode === 'adjust' ? 'bg-waffle-yellow text-dark-chocolate' : 'text-chocolate-500'}`}
              >
                Adjust Stock
              </button>
            </div>

            {/* Current Stock Snapshot */}
            <div className="grid grid-cols-3 gap-2 text-center text-xs bg-vanilla-100/70 p-3 rounded-2xl border border-vanilla-200">
              <div>
                <span className="text-[10px] text-chocolate-400 block">Physical</span>
                <span className="font-extrabold text-dark-chocolate tabular-nums">{drawerMat.physical_quantity}</span>
              </div>
              <div>
                <span className="text-[10px] text-chocolate-400 block">Reserved</span>
                <span className="font-extrabold text-caramel-brown tabular-nums">{drawerMat.reserved_quantity}</span>
              </div>
              <div>
                <span className="text-[10px] text-chocolate-400 block">Available</span>
                <span className="font-extrabold text-emerald-800 tabular-nums">{drawerMat.available_quantity}</span>
              </div>
            </div>

            {drawerErr && (
              <div className="p-3 rounded-xl bg-strawberry-pink/70 border border-rose-300 text-rose-950 text-xs font-semibold">
                {drawerErr}
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-chocolate-700 mb-1">
                {drawerMode === 'add' ? `Quantity to add (${drawerMat.unit}) *` : `Adjustment delta (+ or -) (${drawerMat.unit}) *`}
              </label>
              <input
                type="number"
                step="0.1"
                min={drawerMode === 'add' ? '0.1' : undefined}
                required
                value={qtyInput}
                onChange={(e) => setQtyInput(e.target.value)}
                className="w-full px-3.5 py-2.5 text-base font-extrabold rounded-btn border border-vanilla-300 tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-chocolate-700 mb-1">
                {drawerMode === 'add' ? 'Notes (Optional)' : 'Mandatory Reason *'}
              </label>
              <textarea
                rows={2}
                required={drawerMode === 'adjust'}
                value={notesInput}
                onChange={(e) => setNotesInput(e.target.value)}
                placeholder={drawerMode === 'add' ? 'Supplier batch arrival...' : 'Damaged container, recount correction...'}
                className="w-full px-3.5 py-2 text-xs rounded-btn border border-vanilla-300"
              />
            </div>

            {/* Updated Stock Preview */}
            <div className="p-3.5 rounded-2xl bg-waffle-50 border border-waffle-200 space-y-1 text-xs">
              <p className="font-bold text-caramel-brown">Updated Stock Preview</p>
              <div className="flex justify-between tabular-nums">
                <span>New physical stock</span>
                <span className="font-extrabold">{previewPhysical} {drawerMat.unit}</span>
              </div>
              <div className="flex justify-between tabular-nums">
                <span>New available to order</span>
                <span className="font-extrabold text-emerald-800">{previewAvailable} {drawerMat.unit}</span>
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <Button type="button" variant="secondary" className="flex-1" onClick={() => setDrawerMat(null)}>
                Cancel
              </Button>
              <Button type="submit" className="flex-1" disabled={drawerSaving}>
                {drawerSaving ? 'Saving...' : 'Confirm'}
              </Button>
            </div>
          </form>
        )}
      </Sheet>

      {/* Add / Edit Material Modal */}
      <Modal
        isOpen={matModalOpen}
        onClose={() => setMatModalOpen(false)}
        title={editingMat ? `Edit ${editingMat.name}` : 'Add Raw Material'}
        maxWidth="lg"
      >
        <form onSubmit={handleSaveMaterial} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-chocolate-700 mb-1">Ingredient Name *</label>
              <input type="text" required value={mName} onChange={(e) => setMName(e.target.value)} className="w-full px-3 py-2 text-xs rounded-btn border border-vanilla-300" />
            </div>
            <div>
              <label className="block text-xs font-bold text-chocolate-700 mb-1">Material ID / SKU</label>
              <input type="text" disabled={!!editingMat} value={mSku} onChange={(e) => setMSku(e.target.value)} placeholder="Auto e.g. MAT-017" className="w-full px-3 py-2 text-xs rounded-btn border border-vanilla-300 disabled:opacity-60" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-chocolate-700 mb-1">Category *</label>
              <select value={mCat} onChange={(e) => setMCat(e.target.value)} className="w-full px-3 py-2 text-xs rounded-btn border border-vanilla-300 bg-milk-white">
                {CATEGORIES.filter((c) => c !== 'all').map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-chocolate-700 mb-1">Measurement Unit *</label>
              <select value={mUnit} onChange={(e) => setMUnit(e.target.value)} className="w-full px-3 py-2 text-xs rounded-btn border border-vanilla-300 bg-milk-white">
                {UNITS.map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-chocolate-700 mb-1">Illustration Asset</label>
              <select value={mImg} onChange={(e) => setMImg(e.target.value)} className="w-full px-3 py-2 text-xs rounded-btn border border-vanilla-300 bg-milk-white">
                {ASSETS.map((a) => (
                  <option key={a.path} value={a.path}>{a.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {!editingMat && (
              <div>
                <label className="block text-xs font-bold text-chocolate-700 mb-1">Initial Stock</label>
                <input type="number" step="0.5" min="0" value={mInit} onChange={(e) => setMInit(e.target.value)} className="w-full px-3 py-2 text-xs rounded-btn border border-vanilla-300" />
              </div>
            )}
            <div>
              <label className="block text-xs font-bold text-chocolate-700 mb-1">Order Step</label>
              <input type="number" step="0.25" min="0.25" value={mInc} onChange={(e) => setMInc(e.target.value)} className="w-full px-3 py-2 text-xs rounded-btn border border-vanilla-300" />
            </div>
            <div>
              <label className="block text-xs font-bold text-chocolate-700 mb-1">Low-Stock Threshold</label>
              <input type="number" step="0.5" min="0" value={mThresh} onChange={(e) => setMThresh(e.target.value)} className="w-full px-3 py-2 text-xs rounded-btn border border-vanilla-300" />
            </div>
            <div>
              <label className="block text-xs font-bold text-chocolate-700 mb-1">Internal Cost (Optional)</label>
              <input type="number" min="0" value={mCost} onChange={(e) => setMCost(e.target.value)} className="w-full px-3 py-2 text-xs rounded-btn border border-vanilla-300" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-chocolate-700 mb-1">Description</label>
            <input type="text" value={mDesc} onChange={(e) => setMDesc(e.target.value)} placeholder="500 ml bottle, grade-A..." className="w-full px-3 py-2 text-xs rounded-btn border border-vanilla-300" />
          </div>

          <div className="pt-3 flex justify-end space-x-2 border-t border-vanilla-200">
            <Button type="button" variant="secondary" onClick={() => setMatModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={matSaving}>{matSaving ? 'Saving...' : 'Save Ingredient'}</Button>
          </div>
        </form>
      </Modal>
    </PageTransition>
  );
};

export default AdminInventory;
