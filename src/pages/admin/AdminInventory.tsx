import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { api } from '@/services/api';
import { HqMaterial } from '@/types';
import { useRealtime } from '@/hooks/useRealtime';
import { BrandIllustration } from '@/components/BrandIllustration';
import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import { Modal } from '@/components/Modal';
import {
  EmptyState,
  FilterTabs,
  LoadError,
  Notice,
  PageHeader,
  SearchInput,
  StockBadge,
  StockLegend,
  StockMeter,
  useFeedback,
} from '@/components/shared';
import { PageTransition, SkeletonCard } from '@/components/MotionPrimitives';
import { formatQty } from '@/lib/format';
import { CATEGORIES, UNITS, isCountedUnit, roundQty } from '../../../shared/rules';

const ASSETS = [
  { path: '/assets/premix.jpg', label: 'Waffle premix' },
  { path: '/assets/flour.jpg', label: 'Flour bag' },
  { path: '/assets/chocolate-sauce.jpg', label: 'Chocolate sauce' },
  { path: '/assets/white-chocolate-sauce.svg', label: 'White chocolate sauce' },
  { path: '/assets/dark-chocolate-sauce.svg', label: 'Dark chocolate sauce' },
  { path: '/assets/milk.jpg', label: 'Milk carton' },
  { path: '/assets/butter.jpg', label: 'Butter block' },
  { path: '/assets/eggs.svg', label: 'Eggs' },
  { path: '/assets/sugar-jar.svg', label: 'Sugar jar' },
  { path: '/assets/strawberry-topping.jpg', label: 'Strawberry topping' },
  { path: '/assets/maple-syrup.svg', label: 'Maple syrup' },
  { path: '/assets/ice-cream.svg', label: 'Ice cream tub' },
  { path: '/assets/waffle-packaging.svg', label: 'Waffle boxes' },
  { path: '/assets/paper-cups.svg', label: 'Paper cups' },
  { path: '/assets/cutlery.svg', label: 'Disposable spoons' },
  { path: '/assets/napkins.svg', label: 'Napkins' },
];

type StockFilter = 'all' | 'attention' | 'archived';
const EMPTY_FORM = {
  name: '',
  sku: '',
  category: CATEGORIES[0] as string,
  image_path: ASSETS[0].path,
  description: '',
  unit: 'Bottles',
  quantity_increment: '1',
  initial_stock: '0',
  low_stock_threshold: '5',
  internal_cost: '',
};

export const AdminInventory: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { toast, confirm } = useFeedback();
  const [all, setAll] = useState<HqMaterial[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [filter, setFilter] = useState<StockFilter>('all');
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');

  // Stock drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerId, setDrawerId] = useState<number | null>(null);
  const [mode, setMode] = useState<'add' | 'adjust'>('add');
  const [qty, setQty] = useState('');
  const [counted, setCounted] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Create / edit form
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<HqMaterial | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const set = (key: keyof typeof EMPTY_FORM) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const load = async () => {
    try {
      setAll(await api.hqGetInventory());
      setError(null);
    } catch (err: any) {
      setError(err.message);
    }
  };
  useEffect(() => {
    load();
  }, []);
  useRealtime((evt) => {
    if (evt === 'inventory:updated' || evt === 'focus:revalidate') load();
  });

  const openStock = (id: number | null, nextMode: 'add' | 'adjust' = 'add') => {
    setDrawerId(id);
    setMode(nextMode);
    setQty('');
    setCounted('');
    setNotes('');
    setFormError(null);
    setDrawerOpen(true);
  };

  const openForm = (m: HqMaterial | null) => {
    setEditing(m);
    setFormError(null);
    setForm(
      m
        ? {
            ...EMPTY_FORM,
            name: m.name,
            sku: m.sku,
            category: m.category,
            image_path: m.image_path,
            description: m.description || '',
            unit: m.unit,
            quantity_increment: String(m.quantity_increment),
            low_stock_threshold: String(m.low_stock_threshold),
            internal_cost: m.internal_cost ? String(m.internal_cost) : '',
          }
        : EMPTY_FORM
    );
    setFormOpen(true);
  };

  // Links from elsewhere arrive as query parameters, including while this page is already open
  useEffect(() => {
    if (![...params.keys()].length) return;
    const linkedSearch = params.get('search');
    if (linkedSearch !== null || params.get('stock')) {
      setSearch(linkedSearch || '');
      setCategory('all');
      setFilter(params.get('stock') === 'attention' ? 'attention' : 'all');
    }
    if (params.get('addStockId')) openStock(Number(params.get('addStockId')));
    if (params.get('action') === 'add-stock') openStock(null);
    if (params.get('action') === 'new-material') openForm(null);
    setParams({}, { replace: true });
  }, [params]);

  const active = useMemo(() => (all || []).filter((m) => m.is_active), [all]);
  const attention = active.filter((m) => m.stock_status !== 'Available');
  const archived = (all || []).filter((m) => !m.is_active);
  const q = search.trim().toLowerCase();
  const visible = (filter === 'all' ? active : filter === 'attention' ? attention : archived).filter(
    (m) =>
      (category === 'all' || m.category === category) &&
      (!q || `${m.name} ${m.sku} ${m.category} ${m.description || ''}`.toLowerCase().includes(q))
  );

  const material = all?.find((m) => m.id === drawerId) || null;
  const physical = material?.physical_quantity || 0;
  const reserved = material?.reserved_quantity || 0;
  const stepAttr = material && isCountedUnit(material.unit) ? '1' : '0.01';
  const entered = mode === 'add' ? qty : counted;
  const delta = entered.trim() === '' ? 0 : mode === 'add' ? Number(qty) : roundQty(Number(counted) - physical);
  const nextPhysical = roundQty(physical + (Number.isFinite(delta) ? delta : 0));

  const saveStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!material) return;
    if (mode === 'adjust' && delta === 0) return setFormError('That matches the current count, so there is nothing to change.');
    setFormError(null);
    setSaving(true);
    try {
      if (mode === 'add') {
        await api.hqAddStock(material.id, delta, notes);
        toast(`Added ${formatQty(delta, material.unit)} of ${material.name}.`);
      } else {
        await api.hqAdjustStock(material.id, delta, notes);
        toast(`${material.name} corrected to ${formatQty(nextPhysical, material.unit)}.`);
      }
      setDrawerOpen(false);
      load();
    } catch (err: any) {
      setFormError(err.message);
      load();
    } finally {
      setSaving(false);
    }
  };

  const saveMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    const { sku, initial_stock, ...rest } = form;
    const body = { ...rest, internal_cost: form.internal_cost || 0 };
    try {
      if (editing) await api.hqUpdateMaterial(editing.id, body);
      else await api.hqCreateMaterial({ ...body, sku, initial_stock: initial_stock || 0 });
      toast(editing ? `${form.name} saved.` : `${form.name} added to the catalogue.`);
      setFormOpen(false);
      load();
    } catch (err: any) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleArchive = async (m: HqMaterial) => {
    if (m.is_active) {
      const ok = await confirm({
        title: `Archive ${m.name}?`,
        message: "Branches won't see it or be able to order it. Open orders and stock history are kept, and you can restore it any time.",
        confirmLabel: 'Archive',
        danger: true,
      });
      if (ok === null) return;
    }
    try {
      await api.hqUpdateMaterial(m.id, { is_active: !m.is_active });
      toast(m.is_active ? `${m.name} archived.` : `${m.name} is back in the catalogue.`);
      setFormOpen(false);
      load();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const unitLocked = !!editing && ((editing.physical_quantity || 0) > 0 || (editing.reserved_quantity || 0) > 0);

  return (
    <PageTransition className="space-y-5">
      <PageHeader title="Inventory" description="One shared warehouse. Branches can order whatever isn't already reserved.">
        <Button variant="outline" onClick={() => openForm(null)}>New ingredient</Button>
        <Button onClick={() => openStock(null)}><Plus className="w-4 h-4" /> Add stock</Button>
      </PageHeader>

      <div className="flex flex-col lg:flex-row lg:items-center gap-3">
        <FilterTabs
          label="Filter by stock level"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'All', count: active.length },
            { value: 'attention', label: 'Low or out', count: attention.length },
            ...(archived.length ? [{ value: 'archived' as const, label: 'Archived', count: archived.length }] : []),
          ]}
        />
        <div className="flex flex-col sm:flex-row gap-2.5 lg:ml-auto">
          <SearchInput value={search} onChange={setSearch} placeholder="Name or material ID" className="sm:w-72" />
          <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category" className="field sm:w-52">
            <option value="all">All categories</option>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
      </div>

      {error && <LoadError message={error} onRetry={load} />}
      {!all ? (
        !error && <SkeletonCard className="h-96" />
      ) : visible.length === 0 ? (
        <div className="panel">
          <EmptyState image="empty-stock" title={filter === 'attention' && !q ? 'Everything is well stocked' : 'No ingredients match'} hint={q ? 'Check the spelling or clear the search.' : undefined} />
        </div>
      ) : (
        <div className="panel overflow-hidden">
          <div className="px-5 py-3 border-b border-vanilla-300"><StockLegend /></div>
          <ul className="divide-y divide-vanilla-300">
            {visible.map((m) => (
              <li key={m.id} className="px-5 py-4 grid grid-cols-[48px_minmax(0,1fr)] lg:grid-cols-[48px_minmax(0,1.1fr)_minmax(0,1.3fr)_auto] gap-x-4 gap-y-3 items-center">
                <BrandIllustration name={m.image_path} alt="" className="w-12 h-12 rounded-lg" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <span className="font-bold text-sm">{m.name}</span>
                    {(m.stock_status !== 'Available' || !m.is_active) && <StockBadge material={m} />}
                  </div>
                  <p className="text-sm text-chocolate-600">{m.sku}, {m.category}</p>
                </div>
                <div className="col-span-2 lg:col-span-1">
                  <StockMeter material={m} />
                  <div className="flex justify-between gap-3 mt-1.5 text-sm tabular-nums">
                    <span><b>{formatQty(m.available_quantity, m.unit)}</b> available</span>
                    <span className="text-chocolate-600">
                      {m.reserved_quantity ? `${formatQty(m.reserved_quantity, m.unit)} reserved, ` : ''}{formatQty(m.physical_quantity || 0, m.unit)} on shelf
                    </span>
                  </div>
                </div>
                <div className="col-span-2 lg:col-span-1 flex gap-1.5">
                  <Button size="sm" variant="ghost" aria-label={`Edit ${m.name}`} onClick={() => openForm(m)}>Edit</Button>
                  <Button size="sm" variant="ghost" aria-label={`Correct the count of ${m.name}`} onClick={() => openStock(m.id, 'adjust')}>Correct</Button>
                  <Button size="sm" variant="outline" aria-label={`Add stock of ${m.name}`} onClick={() => openStock(m.id)}>Add stock</Button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Sheet open={drawerOpen} onClose={() => setDrawerOpen(false)} title={mode === 'add' ? 'Add stock' : 'Correct the count'} subtitle={mode === 'add' ? 'For new deliveries to the warehouse' : 'When the shelf and the system disagree'}>
        <form onSubmit={saveStock} className="space-y-5">
          <div role="group" aria-label="What are you doing?" className="grid grid-cols-2 gap-1 bg-vanilla-200 p-1 rounded-btn">
            {(['add', 'adjust'] as const).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={mode === k}
                onClick={() => { setMode(k); setFormError(null); }}
                className={`h-10 rounded-[9px] text-sm font-semibold ${mode === k ? 'bg-milk-white shadow-soft' : 'text-chocolate-600'}`}
              >
                {k === 'add' ? 'Add stock' : 'Correct count'}
              </button>
            ))}
          </div>

          <div>
            <label htmlFor="stock-material" className="label">Ingredient</label>
            <select id="stock-material" required value={drawerId ?? ''} onChange={(e) => { setDrawerId(Number(e.target.value) || null); setCounted(''); setFormError(null); }} className="field">
              <option value="">Choose an ingredient</option>
              {(material && !material.is_active ? [material, ...active] : active).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </div>

          {material && (
            <>
              <div>
                <StockMeter material={material} />
                <p className="text-sm text-chocolate-600 mt-2">
                  {formatQty(physical, material.unit)} on the shelf{reserved > 0 && `, ${formatQty(reserved, material.unit)} of it reserved for orders`}.
                </p>
              </div>

              {mode === 'add' ? (
                <div>
                  <label htmlFor="stock-qty" className="label">How many {material.unit.toLowerCase()} arrived?</label>
                  <input id="stock-qty" type="number" inputMode="decimal" required min={stepAttr} step={stepAttr} value={qty} onChange={(e) => setQty(e.target.value)} className="field text-lg font-bold tabular-nums" />
                </div>
              ) : (
                <div>
                  <label htmlFor="stock-count" className="label">How many {material.unit.toLowerCase()} are really on the shelf?</label>
                  <input id="stock-count" type="number" inputMode="decimal" required min={reserved} step={stepAttr} value={counted} onChange={(e) => setCounted(e.target.value)} className="field text-lg font-bold tabular-nums" />
                </div>
              )}

              <div>
                <label htmlFor="stock-notes" className="label">{mode === 'add' ? 'Note (optional)' : 'What happened?'}</label>
                <input id="stock-notes" required={mode === 'adjust'} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={mode === 'add' ? 'Supplier or batch' : 'Damaged, expired, miscounted…'} className="field" />
              </div>

              {delta !== 0 && Number.isFinite(delta) && nextPhysical >= reserved && (
                <p className="bg-waffle-100 rounded-btn px-4 py-3 text-sm">
                  {mode === 'adjust' && <>Changes the count by <b>{delta > 0 ? '+' : ''}{delta}</b>. </>}
                  Branches will be able to order <b>{formatQty(roundQty(nextPhysical - reserved), material.unit)}</b>.
                </p>
              )}
            </>
          )}

          {formError && <Notice>{formError}</Notice>}
          <Button type="submit" size="lg" className="w-full" disabled={saving || !material}>
            {saving ? 'Saving…' : mode === 'add' ? 'Add stock' : 'Save corrected count'}
          </Button>
          {material && (
            <button type="button" onClick={() => navigate(`/admin/history?search=${encodeURIComponent(material.name)}`)} className="block mx-auto text-sm font-semibold text-caramel-brown hover:underline">
              See its stock history
            </button>
          )}
        </form>
      </Sheet>

      <Modal isOpen={formOpen} onClose={() => setFormOpen(false)} title={editing ? `Edit ${editing.name}` : 'New ingredient'} maxWidth="xl">
        <form onSubmit={saveMaterial} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_170px] gap-4">
            <div>
              <label htmlFor="m-name" className="label">Name</label>
              <input id="m-name" required value={form.name} onChange={set('name')} className="field" />
            </div>
            <div>
              <label htmlFor="m-sku" className="label">Material ID</label>
              <input id="m-sku" disabled={!!editing} value={form.sku} onChange={set('sku')} placeholder="Automatic" className="field" />
            </div>
          </div>
          <div>
            <label htmlFor="m-desc" className="label">Description</label>
            <input id="m-desc" value={form.description} onChange={set('description')} placeholder="e.g. 500 ml squeeze bottle" className="field" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="m-cat" className="label">Category</label>
              <select id="m-cat" value={form.category} onChange={set('category')} className="field">
                {[...new Set([form.category, ...CATEGORIES])].map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="m-img" className="label">Picture</label>
              <div className="flex gap-2">
                <BrandIllustration name={form.image_path} alt="" className="w-11 h-11 rounded-lg shrink-0" />
                <select id="m-img" value={form.image_path} onChange={set('image_path')} className="field">
                  {ASSETS.map((a) => <option key={a.path} value={a.path}>{a.label}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="m-unit" className="label">Measured in</label>
              <select id="m-unit" disabled={unitLocked} value={form.unit} onChange={set('unit')} className="field">
                {[...new Set([form.unit, ...UNITS])].map((u) => <option key={u}>{u}</option>)}
              </select>
              {unitLocked && <p className="text-xs text-chocolate-600 mt-1">Locked while there is stock.</p>}
            </div>
            <div>
              <label htmlFor="m-step" className="label">Branches order in steps of</label>
              <input id="m-step" type="number" required min={isCountedUnit(form.unit) ? 1 : 0.01} step={isCountedUnit(form.unit) ? 1 : 0.01} value={form.quantity_increment} onChange={set('quantity_increment')} className="field" />
            </div>
            {!editing && (
              <div>
                <label htmlFor="m-init" className="label">Stock on the shelf now</label>
                <input id="m-init" type="number" min={0} step={isCountedUnit(form.unit) ? 1 : 0.01} value={form.initial_stock} onChange={set('initial_stock')} className="field" />
              </div>
            )}
            <div>
              <label htmlFor="m-low" className="label">Warn me at or below</label>
              <input id="m-low" type="number" required min={0} step="any" value={form.low_stock_threshold} onChange={set('low_stock_threshold')} className="field" />
            </div>
            <div>
              <label htmlFor="m-cost" className="label">Cost per unit, ₹ (hidden from branches)</label>
              <input id="m-cost" type="number" min={0} step="any" value={form.internal_cost} onChange={set('internal_cost')} className="field" />
            </div>
          </div>
          {formError && <Notice>{formError}</Notice>}
          <div className="pt-2 flex items-center gap-2">
            {editing && (
              <Button variant={editing.is_active ? 'danger' : 'outline'} onClick={() => toggleArchive(editing)}>
                {editing.is_active ? 'Archive' : 'Restore'}
              </Button>
            )}
            <Button variant="ghost" className="ml-auto" onClick={() => setFormOpen(false)}>Go back</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Add ingredient'}</Button>
          </div>
        </form>
      </Modal>
    </PageTransition>
  );
};

export default AdminInventory;
