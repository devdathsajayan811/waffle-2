import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { api } from '@/services/api';
import { HqBranch, HqOrder } from '@/types';
import { useRealtime } from '@/hooks/useRealtime';
import { BrandIllustration } from '@/components/BrandIllustration';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/Modal';
import { EmptyState, FilterTabs, LoadError, Notice, StatusBadge, summarizeItems, useFeedback } from '@/components/shared';
import { PageTransition, SkeletonCard } from '@/components/MotionPrimitives';
import { dateInText, formatDateTime, formatQty, shortBranch } from '@/lib/format';
import { OPEN_STATUSES } from '../../../shared/rules';

type Tab = 'open' | 'completed' | 'cancelled';
interface Detail {
  branch: HqBranch;
  orders: HqOrder[];
  ingredientTotals: Array<{ material_name: string; unit: string; image_path: string; total_quantity: number }>;
}

export const AdminBranchDetail: React.FC = () => {
  const { id } = useParams();
  const { toast, confirm } = useFeedback();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('open');
  const [dialog, setDialog] = useState<'edit' | 'password' | null>(null);
  const [form, setForm] = useState({ name: '', location: '', contact_person: '', phone: '' });
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);

  const load = async () => {
    try {
      setDetail(await api.hqGetBranch(Number(id)));
      setError(null);
    } catch (err: any) {
      setError(err.message);
    }
  };
  useEffect(() => {
    setDetail(null);
    load();
  }, [id]);
  useRealtime((evt) => {
    if (['branch:updated', 'order:updated', 'focus:revalidate'].includes(evt)) load();
  });

  const back = (
    <Link to="/admin/branches" className="inline-flex items-center gap-1.5 text-sm font-semibold text-chocolate-600 hover:text-dark-chocolate">
      <ArrowLeft className="w-4 h-4" /> Branches
    </Link>
  );
  if (!detail) return <div className="space-y-5">{back}{error ? <LoadError message={error} onRetry={load} /> : <SkeletonCard className="h-64" />}</div>;

  const { branch, orders, ingredientTotals } = detail;
  const name = shortBranch(branch.name);
  const groups: Record<Tab, HqOrder[]> = {
    open: orders.filter((o) => OPEN_STATUSES.includes(o.status)),
    completed: orders.filter((o) => o.status === 'Delivered'),
    cancelled: orders.filter((o) => o.status === 'Cancelled' || o.status === 'Rejected'),
  };

  const openDialog = (which: 'edit' | 'password') => {
    setFormErr(null);
    setPassword('');
    setForm({ name: branch.name, location: branch.location, contact_person: branch.contact_person, phone: branch.phone || '' });
    setDialog(which);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormErr(null);
    try {
      if (dialog === 'edit') await api.hqUpdateBranch(branch.id, form);
      else await api.hqResetBranchPassword(branch.id, password);
      toast(dialog === 'edit' ? 'Branch details saved.' : `New password set for ${name}. Remember to share it with them.`);
      setDialog(null);
      load();
    } catch (err: any) {
      setFormErr(err.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async () => {
    const deactivating = branch.status === 'Active';
    if (deactivating) {
      const open = groups.open.length;
      const ok = await confirm({
        title: `Deactivate ${name}?`,
        message: `They'll be signed out and can't order until you activate them again.${open ? ` Their ${open} open ${open === 1 ? 'order stays' : 'orders stay'} active, so reject anything you don't want to send.` : ''}`,
        confirmLabel: 'Deactivate',
        danger: true,
      });
      if (ok === null) return;
    }
    try {
      await api.hqUpdateBranch(branch.id, { status: deactivating ? 'Inactive' : 'Active' });
      toast(`${name} is ${deactivating ? 'deactivated' : 'active again'}.`);
      load();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const input = (key: keyof typeof form, label: string, required = true) => (
    <div>
      <label htmlFor={`d-${key}`} className="label">{label}</label>
      <input id={`d-${key}`} required={required} value={form[key]} onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))} className="field" />
    </div>
  );

  return (
    <PageTransition className="space-y-6">
      {back}
      <header className="flex flex-col md:flex-row md:items-center gap-5">
        <BrandIllustration name="food-cart" alt="" className="w-24 h-24 rounded-2xl" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3">
            <h1 className="page-title">{name}</h1>
            <Badge tone={branch.status === 'Active' ? 'green' : 'red'}>{branch.status}</Badge>
          </div>
          <p className="text-sm text-chocolate-600 mt-1">{branch.branch_code}, {branch.location}</p>
          <p className="text-sm text-chocolate-600">
            {branch.contact_person}{branch.phone && `, ${branch.phone}`}. Signs in as {branch.login_username || branch.branch_code}
            {branch.last_login ? `, last ${dateInText(branch.last_login)}` : ', not signed in yet'}.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => openDialog('edit')}>Edit details</Button>
          <Button variant="outline" onClick={() => openDialog('password')}>Reset password</Button>
          <Button variant={branch.status === 'Active' ? 'danger' : 'success'} onClick={toggleActive}>
            {branch.status === 'Active' ? 'Deactivate' : 'Activate'}
          </Button>
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-6 items-start">
        <section className="space-y-3">
          <FilterTabs
            label="Filter orders"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'open', label: 'Open', count: groups.open.length },
              { value: 'completed', label: 'Completed', count: groups.completed.length },
              { value: 'cancelled', label: 'Cancelled', count: groups.cancelled.length },
            ]}
          />
          <div className="panel overflow-hidden">
            {groups[tab].length === 0 ? (
              <EmptyState title={`No ${tab} orders`} />
            ) : (
              <ul className="divide-y divide-vanilla-300">
                {groups[tab].map((o) => (
                  <li key={o.id}>
                    <Link to={`/admin/orders?orderId=${o.id}`} className="px-5 py-4 flex items-start justify-between gap-4 hover:bg-vanilla-100">
                      <span className="min-w-0">
                        <span className="block text-sm font-bold">{o.order_number}</span>
                        <span className="block text-sm text-chocolate-700 mt-0.5">{summarizeItems(o.items)}</span>
                        <span className="block text-xs text-chocolate-500 mt-1">{formatDateTime(o.created_at)}</span>
                      </span>
                      <StatusBadge status={o.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="panel p-5">
          <h2 className="section-title">Ordered so far</h2>
          <p className="text-sm text-chocolate-600">Leaves out cancelled and rejected orders.</p>
          {ingredientTotals.length === 0 ? (
            <p className="text-sm text-chocolate-600 mt-4">Nothing yet.</p>
          ) : (
            <ul className="mt-2 divide-y divide-vanilla-300">
              {ingredientTotals.map((it) => (
                <li key={`${it.material_name}-${it.unit}`} className="py-2.5 flex items-center gap-3 text-sm">
                  <BrandIllustration name={it.image_path} alt="" className="w-9 h-9 rounded-lg" />
                  <span className="flex-1 min-w-0 font-semibold">{it.material_name}</span>
                  <span className="font-bold tabular-nums whitespace-nowrap">{formatQty(it.total_quantity, it.unit)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <Modal isOpen={!!dialog} onClose={() => setDialog(null)} title={dialog === 'password' ? `New password for ${name}` : 'Edit branch'} maxWidth="md">
        <form onSubmit={save} className="space-y-4">
          {dialog === 'password' ? (
            <div>
              <label htmlFor="d-password" className="label">New password</label>
              <input id="d-password" type="password" autoComplete="new-password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 6 characters" className="field" />
            </div>
          ) : (
            <>
              {input('name', 'Branch name')}
              {input('location', 'Location')}
              {input('contact_person', 'Contact person')}
              {input('phone', 'Phone (optional)', false)}
            </>
          )}
          {formErr && <Notice>{formErr}</Notice>}
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={() => setDialog(null)}>Go back</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Saving…' : dialog === 'password' ? 'Set password' : 'Save changes'}</Button>
          </div>
        </form>
      </Modal>
    </PageTransition>
  );
};

export default AdminBranchDetail;
