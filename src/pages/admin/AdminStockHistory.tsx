import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Download } from 'lucide-react';
import { api } from '@/services/api';
import { HqStockMovement } from '@/types';
import { useRealtime } from '@/hooks/useRealtime';
import { Button } from '@/components/ui/button';
import { EmptyState, LoadError, PageHeader, SearchInput } from '@/components/shared';
import { PageTransition, SkeletonCard } from '@/components/MotionPrimitives';
import { downloadCsv, formatDateTime, shortBranch } from '@/lib/format';

const TYPES: Array<[string, string]> = [
  ['Stock added', 'Added'],
  ['Stock adjusted', 'Count corrected'],
  ['Stock reserved', 'Reserved'],
  ['Reservation released', 'Released'],
  ['Stock dispatched', 'Dispatched'],
];
const typeLabel = (t: string) => TYPES.find(([k]) => k === t)?.[1] || t;
const LIMIT = 500;

const Delta: React.FC<{ value: number }> = ({ value }) => (
  <span className={value > 0 ? 'text-emerald-800' : value < 0 ? 'text-rose-800' : 'text-chocolate-400 font-normal'}>
    {value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : '0'}
  </span>
);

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

  return (
    <PageTransition className="space-y-5">
      <PageHeader title="Stock history" description="Every change to warehouse stock, newest first. Entries can't be edited.">
        <Button variant="outline" onClick={exportCsv} disabled={!rows?.length}><Download className="w-4 h-4" /> Export CSV</Button>
      </PageHeader>

      <div className="flex flex-col sm:flex-row gap-2.5">
        <SearchInput value={search} onChange={setSearch} placeholder="Ingredient, order or branch" className="flex-1" />
        <select value={type} onChange={(e) => setType(e.target.value)} aria-label="What happened" className="field sm:w-56">
          <option value="all">All changes</option>
          {TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>

      {error && <LoadError message={error} onRetry={load} />}
      {!rows ? (
        !error && <SkeletonCard className="h-64" />
      ) : rows.length === 0 ? (
        <div className="panel"><EmptyState title="No changes match" hint="Try another ingredient or type of change." /></div>
      ) : (
        <div className="panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px]">
              <thead className="border-b border-vanilla-300">
                <tr>
                  <th className="th pl-5">When</th>
                  <th className="th">Ingredient</th>
                  <th className="th">What happened</th>
                  <th className="th !text-right">Shelf</th>
                  <th className="th !text-right">Reserved</th>
                  <th className="th !text-right">After (shelf / reserved)</th>
                  <th className="th pr-5">By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-vanilla-300">
                {rows.map((m) => (
                  <tr key={m.id}>
                    <td className="td pl-5 text-chocolate-600 whitespace-nowrap">{formatDateTime(m.created_at)}</td>
                    <td className="td font-semibold">{m.material_name}</td>
                    <td className="td">
                      {typeLabel(m.transaction_type)}
                      <span className="block text-chocolate-600">
                        {m.order_id ? <Link to={`/admin/orders?orderId=${m.order_id}`} className="hover:underline">{m.order_number}</Link> : m.reason}
                      </span>
                    </td>
                    <td className="td text-right font-bold tabular-nums"><Delta value={m.physical_delta} /></td>
                    <td className="td text-right font-bold tabular-nums"><Delta value={m.reserved_delta} /></td>
                    <td className="td text-right tabular-nums whitespace-nowrap">{m.updated_physical} / {m.updated_reserved} {m.unit.toLowerCase()}</td>
                    <td className="td pr-5 text-chocolate-600">{shortBranch(m.responsible_account)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length >= LIMIT && (
            <p className="px-5 py-3 text-sm text-chocolate-600 border-t border-vanilla-300">Showing the latest {LIMIT} changes. Search to find older ones.</p>
          )}
        </div>
      )}
    </PageTransition>
  );
};

export default AdminStockHistory;
