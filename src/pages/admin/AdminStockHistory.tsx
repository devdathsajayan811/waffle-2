import React, { useEffect, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { api } from '@/services/api';
import { HqStockMovement } from '@/types';
import { useRealtime } from '@/hooks/useRealtime';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PageTransition, SkeletonCard } from '@/components/MotionPrimitives';

const TX_TYPES = [
  'all',
  'Stock added',
  'Stock adjusted',
  'Stock reserved',
  'Reservation released',
  'Stock dispatched',
  'Stock returned',
];

function txTone(t: string): 'green' | 'orange' | 'red' | 'blue' | 'neutral' {
  if (t === 'Stock added' || t === 'Reservation released') return 'green';
  if (t === 'Stock reserved') return 'orange';
  if (t === 'Stock dispatched') return 'blue';
  if (t === 'Stock adjusted') return 'red';
  return 'neutral';
}

export const AdminStockHistory: React.FC = () => {
  const [movements, setMovements] = useState<HqStockMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [type, setType] = useState('all');
  const [search, setSearch] = useState('');

  const loadHistory = async () => {
    try {
      setMovements(await api.hqGetMovements({ type, search }));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, [type, search]);

  useRealtime((evt) => {
    if (evt === 'inventory:updated' || evt === 'focus:revalidate') loadHistory();
  });

  const exportCsv = () => {
    if (!movements.length) return;
    const headers = ['Date', 'Ingredient', 'Type', 'Physical Delta', 'Reserved Delta', 'Updated Physical', 'Updated Reserved', 'Branch', 'Order', 'Account', 'Reason'];
    const lines = [
      headers.join(','),
      ...movements.map((m) =>
        [
          m.created_at,
          `"${m.material_name}"`,
          m.transaction_type,
          m.physical_delta,
          m.reserved_delta,
          m.updated_physical,
          m.updated_reserved,
          m.branch_code || '',
          m.order_number || '',
          `"${m.responsible_account}"`,
          `"${m.reason || ''}"`,
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `waffle_hq_stock_history_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <PageTransition className="space-y-5 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display font-bold text-2xl text-dark-chocolate">Stock History</h2>
          <p className="text-xs text-chocolate-500 mt-0.5">
            Append-only central inventory audit ledger tracking physical and reserved quantities.
          </p>
        </div>
        <Button variant="outline" onClick={exportCsv} disabled={movements.length === 0}>
          <Download className="w-4 h-4" />
          <span>Export CSV</span>
        </Button>
      </div>

      <div className="bg-milk-white rounded-[18px] border border-vanilla-300/80 p-3.5 shadow-soft flex flex-wrap gap-2.5 items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-chocolate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by ingredient, order ID, or branch..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-[12px] border border-vanilla-300 bg-vanilla-100/40"
          />
        </div>
        <select
          value={type}
          onChange={(e) => setType(e.target.value)}
          className="px-3 py-2 text-xs font-semibold rounded-[12px] border border-vanilla-300 bg-milk-white"
        >
          {TX_TYPES.map((t) => (
            <option key={t} value={t}>{t === 'all' ? 'All Transaction Types' : t}</option>
          ))}
        </select>
      </div>

      {loading ? (
        <SkeletonCard className="h-64" />
      ) : (
        <div className="bg-milk-white rounded-[20px] border border-vanilla-300/80 shadow-soft overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-vanilla-100 text-chocolate-600 font-bold">
                <tr>
                  <th className="px-4 py-3">Date &amp; Time</th>
                  <th className="px-4 py-3">Ingredient</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3 text-right">Physical Δ</th>
                  <th className="px-4 py-3 text-right">Reserved Δ</th>
                  <th className="px-4 py-3 text-right">Balance (Phys / Res)</th>
                  <th className="px-4 py-3">Branch / Order</th>
                  <th className="px-4 py-3">By</th>
                  <th className="px-4 py-3">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-vanilla-200">
                {movements.map((m) => (
                  <tr key={m.id} className="hover:bg-vanilla-100/40">
                    <td className="px-4 py-3 text-chocolate-500 whitespace-nowrap">{new Date(m.created_at).toLocaleString()}</td>
                    <td className="px-4 py-3 font-bold text-dark-chocolate">{m.material_name}</td>
                    <td className="px-4 py-3"><Badge tone={txTone(m.transaction_type)}>{m.transaction_type}</Badge></td>
                    <td className="px-4 py-3 text-right font-bold tabular-nums">
                      {m.physical_delta > 0 ? `+${m.physical_delta}` : m.physical_delta === 0 ? '—' : m.physical_delta}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-caramel-brown tabular-nums">
                      {m.reserved_delta > 0 ? `+${m.reserved_delta}` : m.reserved_delta === 0 ? '—' : m.reserved_delta}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-chocolate-700">
                      {m.updated_physical} / {m.updated_reserved} {m.unit}
                    </td>
                    <td className="px-4 py-3 text-chocolate-600">
                      {m.branch_code || 'HQ'} {m.order_number ? `• ${m.order_number}` : ''}
                    </td>
                    <td className="px-4 py-3 text-chocolate-600">{m.responsible_account}</td>
                    <td className="px-4 py-3 text-chocolate-500">{m.reason || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </PageTransition>
  );
};

export default AdminStockHistory;
