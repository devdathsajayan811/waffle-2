import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/services/api';
import { HqBranch, HqOrder } from '@/types';
import { useRealtime } from '@/hooks/useRealtime';
import { BrandIllustration } from '@/components/BrandIllustration';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EMPTY_OWNER, OwnerFields, ownerFormOf } from '@/components/admin/OwnerFields';
import { Icon } from '@/components/Icon';
import { PasswordField, TextField } from '@/components/ui/field';
import { Modal, ModalActions } from '@/components/Modal';
import { DetailRows, EmptyState, FilterTabs, LoadError, Notice, StatusBadge, SubPageHeader, summarizeItems, useFeedback } from '@/components/shared';
import { PageTransition, SkeletonCard } from '@/components/MotionPrimitives';
import { dateInText, formatDateTime, formatQty, shortBranch } from '@/lib/format';
import { STATES } from '../../../shared/gst';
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
  const [form, setForm] = useState({ name: '', location: '', contact_person: '', phone: '', ...EMPTY_OWNER });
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
    <Link to="/admin/branches" className="hidden md:inline-flex items-center gap-2 text-sm font-semibold text-chocolate-700 hover:text-dark-chocolate">
      <Icon name="arrow-left" className="w-4 h-4" /> Branches
    </Link>
  );
  const phoneHeader = (title: string) => (
    <div className="md:hidden"><SubPageHeader title={title} parent={{ to: '/admin/branches', label: 'Branches' }} /></div>
  );
  if (!detail) return <div className="space-y-5">{back}{phoneHeader('Branch')}{error ? <LoadError message={error} onRetry={load} /> : <SkeletonCard className="h-64" />}</div>;

  const { branch, orders, ingredientTotals } = detail;
  const name = shortBranch(branch.name);
  const customer = branch.ownership === 'CUSTOMER';
  const groups: Record<Tab, HqOrder[]> = {
    open: orders.filter((o) => OPEN_STATUSES.includes(o.status)),
    completed: orders.filter((o) => o.status === 'Delivered'),
    cancelled: orders.filter((o) => o.status === 'Cancelled' || o.status === 'Rejected'),
  };

  const openDialog = (which: 'edit' | 'password') => {
    setFormErr(null);
    setPassword('');
    setForm({ name: branch.name, location: branch.location, contact_person: branch.contact_person, phone: branch.phone || '', ...ownerFormOf(branch) });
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

  const input = (key: 'name' | 'location' | 'contact_person' | 'phone', label: string, required = true) => (
    <TextField label={label} required={required} value={form[key]} onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))} />
  );

  return (
    <PageTransition className="space-y-4 md:space-y-6">
      {back}
      {phoneHeader(name)}
      <section className="md:hidden panel p-4">
        <div className="flex items-start gap-3.5 mb-2">
          <BrandIllustration name="food-cart" alt="" className="w-16 h-16 picture shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="font-bold">{branch.branch_code}</p>
            <p className="text-sm text-chocolate-600">{branch.location}</p>
          </div>
          <Badge tone={branch.status === 'Active' ? 'green' : 'red'}>{branch.status}</Badge>
        </div>
        <DetailRows
          rows={([
            ['Contact', branch.contact_person],
            ['Phone', branch.phone && <a href={`tel:${branch.phone.replace(/\s/g, '')}`} className="text-caramel-brown inline-block py-3 -my-3">{branch.phone}</a>],
            ['Signs in as', branch.login_username || branch.branch_code],
            ['Last sign-in', branch.last_login ? formatDateTime(branch.last_login) : 'Not signed in yet'],
            ['Owner', customer ? 'Separate business' : 'My own cart, not charged'],
            ['Bills to', customer && [branch.legal_name, STATES[branch.state_code]].filter(Boolean).join(', ')],
            ['GSTIN', customer && branch.gstin],
            ['WhatsApp', customer && branch.whatsapp],
          ] as Array<[string, React.ReactNode]>).filter(([, v]) => v)}
        />
      </section>
      <div className="md:hidden grid grid-cols-2 gap-2.5">
        <Button variant="outline" onClick={() => openDialog('edit')}>Edit details</Button>
        <Button variant="outline" onClick={() => openDialog('password')}>Reset password</Button>
      </div>

      <header className="hidden md:flex items-center gap-6">
        <BrandIllustration name="food-cart" alt="" className="w-[120px] h-[120px] rounded-[20px]" />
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
          <p className="text-sm text-chocolate-600">
            {customer
              ? ['Separate business', branch.legal_name, STATES[branch.state_code], branch.gstin && `GSTIN ${branch.gstin}`, `WhatsApp ${branch.whatsapp}`].filter(Boolean).join(', ')
              : 'My own cart, not charged'}
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="outline" onClick={() => openDialog('edit')}>Edit details</Button>
          <Button variant="outline" onClick={() => openDialog('password')}>Reset password</Button>
          <Button variant={branch.status === 'Active' ? 'danger' : 'success'} onClick={toggleActive}>
            {branch.status === 'Active' ? 'Deactivate' : 'Activate'}
          </Button>
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_372px] gap-5 md:gap-6 items-start">
        <section className="space-y-3.5 min-w-0">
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
          <div className={groups[tab].length ? 'md:bg-milk-white md:border md:border-vanilla-300 md:rounded-[20px] md:overflow-hidden' : 'panel'}>
            {groups[tab].length === 0 ? (
              <EmptyState title={`No ${tab} orders`} hint={orders.length ? undefined : 'The first order will appear here.'} />
            ) : (
              <ul className="max-md:space-y-2.5 md:divide-y md:divide-vanilla-300">
                {groups[tab].map((o) => (
                  <li key={o.id} className="max-md:bg-milk-white max-md:border max-md:border-vanilla-300 max-md:rounded-[20px] max-md:overflow-hidden">
                    <Link to={`/admin/orders?orderId=${o.id}`} className="px-4 md:px-5 py-4 flex items-start justify-between gap-4 hover:bg-vanilla-100">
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

        <section className="panel p-4 md:p-6">
          <h2 className="section-title">Ordered so far</h2>
          <p className="text-sm text-chocolate-600">{ingredientTotals.length ? 'Leaves out cancelled and rejected orders.' : 'Nothing yet.'}</p>
          {ingredientTotals.length > 0 && (
            <ul className="mt-2 divide-y divide-vanilla-300">
              {ingredientTotals.map((it) => (
                <li key={`${it.material_name}-${it.unit}`} className="py-2.5 flex items-center gap-3 text-sm">
                  <BrandIllustration name={it.image_path} alt="" className="w-11 h-11 picture" />
                  <span className="flex-1 min-w-0 font-semibold">{it.material_name}</span>
                  <span className="font-bold tabular-nums whitespace-nowrap">{formatQty(it.total_quantity, it.unit)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <Button className="md:hidden w-full" size="lg" variant={branch.status === 'Active' ? 'danger' : 'success'} onClick={toggleActive}>
        {branch.status === 'Active' ? `Deactivate ${name}` : `Activate ${name}`}
      </Button>

      <Modal
        isOpen={dialog === 'edit'}
        onClose={() => setDialog(null)}
        title="Edit branch"
        description={`${branch.branch_code}. The branch ID can't be changed.`}
        maxWidth="xl"
        phone="page"
        footer={
          <ModalActions phone="page">
            <Button variant="ghost" className="max-md:border-[1.5px] max-md:border-dark-chocolate max-md:text-dark-chocolate" onClick={() => setDialog(null)}>Go back</Button>
            <Button type="submit" form="branch-form" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</Button>
          </ModalActions>
        }
      >
        <form id="branch-form" onSubmit={save} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {input('name', 'Branch name')}
            {input('location', 'Location')}
            {input('contact_person', 'Contact person')}
            {input('phone', 'Phone (optional)', false)}
          </div>
          <OwnerFields value={form} onChange={(changes) => setForm((f) => ({ ...f, ...changes }))} />
          {formErr && <Notice>{formErr}</Notice>}
        </form>
      </Modal>

      <Modal isOpen={dialog === 'password'} onClose={() => setDialog(null)} title={`New password for ${name}`} description="They'll be signed out everywhere and need this one to get back in." maxWidth="sm">
        <form onSubmit={save} className="space-y-4">
          <PasswordField label="New password" autoComplete="new-password" required minLength={6} hint="At least 6 characters. Share it with them yourself." value={password} onChange={(e) => setPassword(e.target.value)} />
          {formErr && <Notice>{formErr}</Notice>}
          <ModalActions>
            <Button variant="ghost" onClick={() => setDialog(null)}>Go back</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Set password'}</Button>
          </ModalActions>
        </form>
      </Modal>
    </PageTransition>
  );
};

export default AdminBranchDetail;
