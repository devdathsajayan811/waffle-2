import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '@/services/api';
import { HqStockMovement } from '@/types';
import { useRealtime } from '@/hooks/useRealtime';
import { BrandIllustration } from '@/components/BrandIllustration';
import { Icon } from '@/components/Icon';
import { Badge } from '@/components/ui/badge';
import { FilterSelect } from '@/components/ui/field';
import { Button } from '@/components/ui/button';
import { EmptyState, FilterTabs, LoadError, SearchInput, SubPageHeader } from '@/components/shared';
import { PageTransition, SkeletonCard } from '@/components/MotionPrimitives';
import { downloadCsv, formatDateTime, formatQty, shortBranch } from '@/lib/format';

const TYPES: Array<[string, string]> = [
  ['Stock added', 'Stock added'],
  ['Stock adjusted', 'Count corrected'],
  ['Stock reserved', 'Reserved'],
  ['Reservation released', 'Released'],
  ['Stock dispatched', 'Dispatched'],
];
const typeLabel = (t: string) => TYPES.find(([k]) => k === t)?.[1] || t;
const LIMIT = 500;

const TONES: Record<string, 'green' | 'neutral' | 'orange' | 'blue'> = {
  'Stock added': 'green',
  'Stock returned': 'green',
  'Stock adjusted': 'neutral',
  'Stock reserved': 'orange',
  'Reservation released': 'neutral',
  'Stock dispatched': 'blue',
};

const Figure: React.FC<{ label: string; after: string; delta: number }> = ({ label, after, delta }) => (
  <div>
    <p className="text-xs text-chocolate-600">{label}</p>
    <p className="text-sm font-bold tabular-nums mt-0.5">
      {after}{' '}
      {delta === 0 ? (
        <span className="hidden md:inline text-xs font-normal text-chocolate-600">No change</span>
      ) : (
        <span className={delta > 0 ? 'text-emerald-800' : 'text-rose-800'}>{delta > 0 ? `+${delta}` : `−${Math.abs(delta)}`}</span>
      )}
    </p>
  </div>
);

const MovementCard: React.FC<{ movement: HqStockMovement }> = ({ movement: m }) => {
  const who = `${formatDateTime(m.created_at).split(', ').pop()}, ${shortBranch(m.responsible_account)}`;
  return (
    <li className="panel p-3.5 md:p-4 flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <BrandIllustration name={m.image_path} alt="" className="w-11 h-11 picture shrink-0" />
        <div className="flex-1 min-w-0 flex md:block items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-sans font-bold text-sm md:text-base leading-snug">{m.material_name}</h3>
            <p className="md:hidden text-xs text-chocolate-600">{who}</p>
          </div>
          <Badge tone={TONES[m.transaction_type]} className="md:mt-1">{typeLabel(m.transaction_type)}</Badge>
        </div>
      </div>
      <div className="inset px-3 py-2.5 grid grid-cols-2 gap-3">
        <Figure label="On shelf after" after={formatQty(m.updated_physical, m.unit)} delta={m.physical_delta} />
        <Figure label="Reserved after" after={formatQty(m.updated_reserved, m.unit)} delta={m.reserved_delta} />
      </div>
      <div className="mt-auto flex items-baseline justify-between gap-3 text-xs">
        <span className="font-bold min-w-0 break-words">
          {m.order_id ? <Link to={`/admin/orders?orderId=${m.order_id}`} className="hover:underline inline-block py-3.5 -my-3.5">{m.order_number}</Link> : m.reason}
        </span>
        <span className="hidden md:inline text-chocolate-600 whitespace-nowrap">{who}</span>
      </div>
    </li>
  );
};

export const AdminStockHistory: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const [rows, setRows] = useState<HqStockMovement[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [type, setType] = useState('all');
  const [search, setSearch] = useState(params.get('search') || '');

  useEffect(() => {
    if (params.get('search') === null) return;
    setSearch(params.get('search')!);
    setParams({}, { replace: true });
  }, [params]);

  const requestId = useRef(0);
  const load = async () => {
    const id = ++requestId.current;
    try {
      const data = await api.hqGetMovements({ type, search });
      if (id !== requestId.current) return;
      setRows(data);
      setError(null);
    } catch (err: any) {
      if (id === requestId.current) setError(err.message);
    }
  };
  useEffect(() => {
    load();
  }, [type, search]);
  useRealtime((evt) => {
    if (evt === 'inventory:updated' || evt === 'focus:revalidate') load();
  });

  const exportCsv = () =>
    downloadCsv(
      'waffle_hq_stock_history',
      ['When', 'Ingredient', 'Unit', 'What happened', 'Shelf change', 'Reserved change', 'On shelf after', 'Reserved after', 'Branch', 'Order', 'By', 'Reason'],
      (rows || []).map((m) => [
        formatDateTime(m.created_at),
        m.material_name,
        m.unit,
        typeLabel(m.transaction_type),
        m.physical_delta,
        m.reserved_delta,
        m.updated_physical,
        m.updated_reserved,
        m.branch_code,
        m.order_number,
        m.responsible_account,
        m.reason,
      ])
    );

  const days: Array<{ day: string; rows: HqStockMovement[] }> = [];
  for (const m of rows || []) {
    const day = formatDateTime(m.created_at).split(', ')[0];
    if (days[days.length - 1]?.day !== day) days.push({ day, rows: [] });
    days[days.length - 1].rows.push(m);
  }

  return (
    <PageTransition className="space-y-4 md:space-y-5">
      <SubPageHeader title="Stock history" parent={{ to: '/admin/more', label: 'More' }} hideParent>
        <Button variant="outline" onClick={exportCsv} disabled={!rows?.length}><Icon name="download" /> Export CSV</Button>
      </SubPageHeader>
      <p className="text-sm text-chocolate-600 !mt-1">Every change to warehouse stock, newest first. Entries can&apos;t be edited.</p>

      <div className="flex gap-2.5">
        <SearchInput value={search} onChange={setSearch} placeholder="Ingredient, order or branch" className="flex-1" />
        <FilterSelect value={type} onChange={(e) => setType(e.target.value)} aria-label="What happened" className="hidden md:block w-56">
          <option value="all">All changes</option>
          {TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </FilterSelect>
      </div>
      <FilterTabs
        className="md:hidden"
        label="What happened"
        value={type}
        onChange={setType}
        options={[{ value: 'all', label: 'All changes' }, ...TYPES.map(([value, label]) => ({ value, label }))]}
      />

      {error && <LoadError message={error} onRetry={load} />}
      {!rows ? (
        !error && <SkeletonCard className="h-64" />
      ) : rows.length === 0 ? (
        <div className="panel"><EmptyState title="No changes match" hint="Try another ingredient or type of change." /></div>
      ) : (
        <>
          {days.map((d) => (
            <section key={d.day}>
              <div className="flex items-baseline gap-2 mb-3">
                <h2 className="section-title">{d.day}</h2>
                <p className="text-sm text-chocolate-600">{d.rows.length} {d.rows.length === 1 ? 'change' : 'changes'}</p>
              </div>
              <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 md:gap-4">
                {d.rows.map((m) => <MovementCard key={m.id} movement={m} />)}
              </ul>
            </section>
          ))}
          {rows.length >= LIMIT && <p className="text-sm text-chocolate-600">Showing the latest {LIMIT} changes. Search to find older ones.</p>}
        </>
      )}
    </PageTransition>
  );
};

export default AdminStockHistory;
