import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '@/services/api';
import { HqMaterial } from '@/types';
import { useRealtime } from '@/hooks/useRealtime';
import { BrandIllustration } from '@/components/BrandIllustration';
import { Icon } from '@/components/Icon';
import { Button } from '@/components/ui/button';
import { FilterSelect } from '@/components/ui/field';
import { Modal, ModalActions } from '@/components/Modal';
import { EMPTY_MATERIAL, MaterialFields } from '@/components/admin/MaterialFields';
import { StockDrawer, StockMode } from '@/components/admin/StockDrawer';
import { AvailableNow, EmptyState, FilterTabs, LoadError, Notice, PageHeader, SearchInput, StockBadge, useFeedback } from '@/components/shared';
import { PageTransition, SkeletonCard } from '@/components/MotionPrimitives';
import { formatDateTime, formatPrice, parseDate, shortBranch } from '@/lib/format';
import { cn } from '@/lib/utils';

type StockFilter = 'all' | 'low' | 'out' | 'archived';
type Sort = 'attention' | 'name' | 'recent';

const URGENCY = { 'Out of Stock': 0, 'Low Stock': 1, Available: 2 };
const SORTS: Record<Sort, (a: HqMaterial, b: HqMaterial) => number> = {
  attention: (a, b) => URGENCY[a.stock_status] - URGENCY[b.stock_status] || a.name.localeCompare(b.name),
  name: (a, b) => a.name.localeCompare(b.name),
  recent: (a, b) => (parseDate(b.last_change_at)?.getTime() || 0) - (parseDate(a.last_change_at)?.getTime() || 0),
};

/** "11:40 AM" for today, "Yesterday" or "22 Dec" before that */
const lastChanged = (at?: string | null) => {
  const [day, time] = formatDateTime(at).split(', ');
  return day === 'Today' ? time : day;
};

const MaterialCard: React.FC<{ material: HqMaterial; onUpdate: () => void }> = ({ material: m, onUpdate }) => {
  const urgent = !!m.is_active && m.stock_status !== 'Available';
  const changed = m.last_change_at && (
    <span className="block text-xs text-chocolate-600">
      <span className="md:block md:font-semibold md:text-dark-chocolate">{lastChanged(m.last_change_at)}</span>
      <span className="md:hidden">, </span>by {shortBranch(m.last_change_by)}
    </span>
  );
  return (
    <li className={cn('bg-milk-white rounded-[20px] border p-3.5 md:p-4 flex flex-col gap-3', urgent ? 'border-caramel-brown' : 'border-vanilla-300')}>
      <div className="flex md:block gap-3">
        <div className="md:flex items-start justify-between gap-2 shrink-0 md:mb-3.5">
          <BrandIllustration name={m.image_path} alt="" className="w-16 h-16 md:w-[72px] md:h-[72px] picture" />
          <span className="hidden md:block"><StockBadge material={m} /></span>
        </div>
        <div className="min-w-0">
          <h2 className="font-sans font-bold leading-snug">{m.name}</h2>
          <p className="text-xs text-chocolate-600 mt-0.5">
            {m.sku}, {m.price_paise ? formatPrice(m.price_paise, m.unit) : 'no selling price'}
            {m.sale_problem === 'no-rate' && <span className="text-rose-800 font-semibold">, GST rate missing</span>}
          </p>
          <span className="md:hidden block mt-1.5"><StockBadge material={m} /></span>
        </div>
      </div>
      <AvailableNow material={m} className="hidden md:block" />
      <dl className="inset px-3 py-2.5 grid grid-cols-3 gap-2 tabular-nums">
        {([['Reserved', m.reserved_quantity], ['On shelf', m.physical_quantity], ['Warn at', m.low_stock_threshold]] as const).map(([label, n]) => (
          <div key={label} className="flex flex-col-reverse">
            <dt className="text-xs text-chocolate-600">{label}</dt>
            <dd className="text-sm font-bold">{Number((n || 0).toFixed(2))}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-auto flex items-center justify-between gap-3">
        <div className="min-w-0">
          <AvailableNow material={m} className="md:hidden mb-0.5" />
          {changed}
        </div>
        <Button size="sm" variant={urgent ? 'primary' : 'outline'} aria-label={`Update ${m.name}`} onClick={onUpdate}>Update</Button>
      </div>
    </li>
  );
};

export const AdminInventory: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { toast, confirm } = useFeedback();
  const [all, setAll] = useState<HqMaterial[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [filter, setFilter] = useState<StockFilter>('all');
  const [sort, setSort] = useState<Sort>('attention');
  const [search, setSearch] = useState('');

  const [target, setTarget] = useState<{ id: number | null; mode: StockMode } | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(EMPTY_MATERIAL);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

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

  const openNew = () => {
    setForm(EMPTY_MATERIAL);
    setFormError(null);
    setCreating(true);
  };

  // Links from elsewhere arrive as query parameters, including while this page is already open
  useEffect(() => {
    if (![...params.keys()].length) return;
    const linkedSearch = params.get('search');
    if (linkedSearch !== null || params.get('stock')) {
      setSearch(linkedSearch || '');
      setFilter('all');
      setSort('attention');
    }
    if (params.get('addStockId')) setTarget({ id: Number(params.get('addStockId')), mode: 'add' });
    if (params.get('action') === 'add-stock') setTarget({ id: null, mode: 'add' });
    if (params.get('action') === 'new-material') openNew();
    setParams({}, { replace: true });
  }, [params]);

  const groups = useMemo(() => {
    const active = (all || []).filter((m) => m.is_active);
    return {
      all: active,
      low: active.filter((m) => m.stock_status === 'Low Stock'),
      out: active.filter((m) => m.stock_status === 'Out of Stock'),
      archived: (all || []).filter((m) => !m.is_active),
    };
  }, [all]);
  const q = search.trim().toLowerCase();
  const visible = groups[filter]
    .filter((m) => !q || `${m.name} ${m.sku} ${m.category} ${m.description || ''}`.toLowerCase().includes(q))
    .sort(SORTS[sort]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      await api.hqCreateMaterial({ ...form, internal_cost: form.internal_cost || 0, initial_stock: form.initial_stock || 0 });
      toast(`${form.name} added.`);
      setCreating(false);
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
      setTarget(null);
      if (filter === 'archived' && groups.archived.length === 1) setFilter('all');
      load();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const addStock = () => setTarget({ id: null, mode: 'add' });
  const countStock = () => navigate('/admin/inventory/count');

  return (
    <PageTransition className="space-y-4 md:space-y-5">
      <h1 className="sr-only md:hidden">Inventory</h1>
      <div className="hidden md:block !mt-0">
        <PageHeader title="Inventory" description="What's on the shelf, what's promised to orders, and what's left to sell.">
          <Button variant="ghost" onClick={openNew}>New ingredient</Button>
          <Button variant="outline" onClick={countStock}><Icon name="check" /> Count stock</Button>
          <Button onClick={addStock}><Icon name="plus" /> Add stock</Button>
        </PageHeader>
      </div>

      <div className="max-md:!mt-0 flex flex-col lg:flex-row lg:items-center gap-3 lg:gap-6">
        <div className="flex gap-2.5 lg:order-last">
          <SearchInput value={search} onChange={setSearch} placeholder="Name or material ID" className="flex-1 lg:w-60" />
          <FilterSelect className="hidden md:block w-56" aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="attention">Needs attention first</option>
            <option value="name">Name, A to Z</option>
            <option value="recent">Changed most recently</option>
          </FilterSelect>
        </div>
        <div className="md:hidden flex gap-2 [&>button]:px-4">
          <Button size="sm" className="flex-1" onClick={addStock}>Add stock</Button>
          <Button size="sm" variant="outline" className="flex-1" onClick={countStock}>Count stock</Button>
          <Button size="sm" variant="outline" aria-label="New ingredient" onClick={openNew}>New</Button>
        </div>
        <FilterTabs
          className="lg:flex-1"
          label="Filter by stock level"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'All', count: groups.all.length },
            { value: 'low', label: 'Running low', count: groups.low.length },
            { value: 'out', label: 'Out of stock', count: groups.out.length },
            ...(groups.archived.length ? [{ value: 'archived' as const, label: 'Archived', count: groups.archived.length }] : []),
          ]}
        />
      </div>

      {error && <LoadError message={error} onRetry={load} />}
      {!all ? (
        !error && <SkeletonCard className="h-96" />
      ) : visible.length === 0 ? (
        <div className="panel">
          <EmptyState
            title={q ? 'No ingredients match' : filter === 'low' ? 'Nothing is running low' : filter === 'out' ? 'Nothing is out of stock' : 'No ingredients yet'}
            hint={q ? 'Check the spelling or clear the search.' : undefined}
          />
        </div>
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 md:gap-4">
          {visible.map((m) => (
            <MaterialCard key={m.id} material={m} onUpdate={() => setTarget({ id: m.id, mode: m.is_active ? 'add' : 'details' })} />
          ))}
        </ul>
      )}

      <StockDrawer target={target} materials={all || []} onClose={() => setTarget(null)} onChanged={load} onArchive={toggleArchive} />

      <Modal
        isOpen={creating}
        onClose={() => setCreating(false)}
        title="New ingredient"
        description="Branches can order it as soon as it has stock and a price."
        maxWidth="2xl"
        phone="page"
        footer={
          <ModalActions phone="page">
            <Button variant="ghost" className="max-md:border-[1.5px] max-md:border-dark-chocolate max-md:text-dark-chocolate" onClick={() => setCreating(false)}>Go back</Button>
            <Button type="submit" form="material-form" disabled={saving}>{saving ? 'Saving…' : 'Add ingredient'}</Button>
          </ModalActions>
        }
      >
        <form id="material-form" onSubmit={create} className="space-y-4">
          <MaterialFields value={form} onChange={(changes) => setForm((f) => ({ ...f, ...changes }))} />
          {formError && <Notice>{formError}</Notice>}
        </form>
      </Modal>
    </PageTransition>
  );
};

export default AdminInventory;
