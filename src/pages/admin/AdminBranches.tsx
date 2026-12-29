import React, { useEffect, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '@/services/api';
import { HqBranch } from '@/types';
import { useRealtime } from '@/hooks/useRealtime';
import { BrandIllustration } from '@/components/BrandIllustration';
import { Icon } from '@/components/Icon';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState, FilterTabs, LoadError, PageHeader, SearchInput } from '@/components/shared';
import { PageTransition, SkeletonCard } from '@/components/MotionPrimitives';
import { formatDateTime, shortBranch } from '@/lib/format';

type Tab = 'all' | 'Active' | 'Inactive';

const BranchCard: React.FC<{ branch: HqBranch }> = ({ branch: b }) => {
  const navigate = useNavigate();
  const name = shortBranch(b.name);
  const [day, time] = b.last_order_date ? formatDateTime(b.last_order_date).split(', ') : ['', ''];
  const last = !b.last_order_date ? ['None', 'Last order'] : day === 'Today' ? [time, 'Last today'] : [day, 'Last order'];
  const code = `${b.branch_code}, ${b.ownership === 'CUSTOMER' ? 'separate business' : 'my own cart'}`;
  return (
    <li className="panel p-3.5 md:p-5 flex flex-col gap-3 md:gap-4">
      <div className="flex items-start gap-3 md:gap-4">
        <BrandIllustration name="food-cart" alt="" className="w-[60px] h-[60px] md:w-20 md:h-20 picture shrink-0" />
        <div className="flex-1 min-w-0">
          <h2 className="font-display font-bold text-lg md:text-xl leading-tight">{name}</h2>
          <p className="text-xs md:text-sm text-chocolate-600 mt-0.5">{code}</p>
          <p className="md:hidden text-xs text-chocolate-600">{b.location}</p>
        </div>
        <Badge tone={b.status === 'Active' ? 'green' : 'red'}>{b.status}</Badge>
      </div>
      <dl className="hidden md:grid grid-cols-2 gap-4 text-sm">
        <div><dt className="text-xs text-chocolate-600">Location</dt><dd className="font-semibold mt-0.5">{b.location}</dd></div>
        <div><dt className="text-xs text-chocolate-600">Contact</dt><dd className="font-semibold mt-0.5">{b.contact_person}{b.phone && <span className="block font-normal text-chocolate-600">{b.phone}</span>}</dd></div>
      </dl>
      <div className="inset px-3 md:px-4 py-2.5 flex items-center gap-3">
        <dl className="flex-1 grid grid-cols-3 gap-2 tabular-nums">
          {([[b.pending_orders || 0, 'Open orders'], [b.total_orders || 0, 'All orders'], last] as Array<[React.ReactNode, string]>).map(([value, label]) => (
            <div key={label} className="flex flex-col-reverse">
              <dt className="text-xs text-chocolate-600">{label}</dt>
              <dd className="text-sm font-bold whitespace-nowrap">{value}</dd>
            </div>
          ))}
        </dl>
        <Button size="sm" variant="outline" className="max-md:hidden" aria-label={`Open ${name}`} onClick={() => navigate(`/admin/branches/${b.id}`)}>Open</Button>
      </div>
      <div className="md:hidden flex items-center justify-between gap-3">
        <p className="text-sm font-semibold">{b.contact_person}{b.phone && <span className="block text-xs font-normal text-chocolate-600">{b.phone}</span>}</p>
        <Button size="sm" variant="outline" aria-label={`Open ${name}`} onClick={() => navigate(`/admin/branches/${b.id}`)}>Open</Button>
      </div>
    </li>
  );
};

export const AdminBranches: React.FC = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [branches, setBranches] = useState<HqBranch[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('all');
  const [search, setSearch] = useState('');

  const load = async () => {
    try {
      setBranches(await api.hqGetBranches());
      setError(null);
    } catch (err: any) {
      setError(err.message);
    }
  };
  useEffect(() => {
    load();
  }, []);
  useRealtime((evt) => {
    if (['branch:updated', 'order:updated', 'focus:revalidate'].includes(evt)) load();
  });

  if (params.get('action') === 'new') return <Navigate to="/admin/branches/new" replace />;

  const q = search.trim().toLowerCase();
  const inTab = (t: Tab) => (branches || []).filter((b) => t === 'all' || b.status === t);
  const shown = inTab(tab).filter((b) => !q || `${b.name} ${b.branch_code} ${b.location} ${b.contact_person} ${b.phone || ''}`.toLowerCase().includes(q));

  return (
    <PageTransition className="space-y-4 md:space-y-5">
      <PageHeader title="Branches" description="Each cart has its own sign-in and sees only its own orders.">
        <Button onClick={() => navigate('/admin/branches/new')}><Icon name="plus" className="max-md:hidden" /> New branch</Button>
      </PageHeader>
      <div className="flex flex-col lg:flex-row lg:items-center gap-3.5 lg:gap-6">
        <SearchInput value={search} onChange={setSearch} placeholder="Name, ID or contact" className="lg:w-72 lg:order-last" />
        <FilterTabs
          className="lg:flex-1"
          label="Filter branches"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'all', label: 'All', count: inTab('all').length },
            { value: 'Active', label: 'Active', count: inTab('Active').length },
            { value: 'Inactive', label: 'Inactive', count: inTab('Inactive').length },
          ]}
        />
      </div>

      {error && <LoadError message={error} onRetry={load} />}
      {!branches ? (
        !error && <SkeletonCard className="h-64" />
      ) : shown.length === 0 ? (
        <div className="panel"><EmptyState title={q ? 'No branches match' : tab === 'Inactive' ? 'No inactive branches' : 'No branches yet'} /></div>
      ) : (
        <ul className="grid grid-cols-1 lg:grid-cols-2 gap-3 md:gap-4">{shown.map((b) => <BranchCard key={b.id} branch={b} />)}</ul>
      )}
    </PageTransition>
  );
};

export default AdminBranches;
