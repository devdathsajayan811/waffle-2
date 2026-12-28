import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { api } from '@/services/api';
import { HqBranch } from '@/types';
import { useRealtime } from '@/hooks/useRealtime';
import { BrandIllustration } from '@/components/BrandIllustration';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/Modal';
import { LoadError, Notice, PageHeader, useFeedback } from '@/components/shared';
import { PageTransition, SkeletonCard } from '@/components/MotionPrimitives';
import { dateInText, shortBranch } from '@/lib/format';

const EMPTY = { name: '', branch_code: '', location: '', contact_person: '', phone: '', username: '', email: '', password: '' };

export const AdminBranches: React.FC = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { toast } = useFeedback();
  const [branches, setBranches] = useState<HqBranch[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);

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
  useEffect(() => {
    if (params.get('action') !== 'new') return;
    setCreateOpen(true);
    setParams({}, { replace: true });
  }, [params]);
  useRealtime((evt) => {
    if (['branch:updated', 'order:updated', 'focus:revalidate'].includes(evt)) load();
  });

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr(null);
    setSaving(true);
    try {
      const branch = await api.hqCreateBranch(form);
      toast(`${shortBranch(branch.name)} is ready. They can sign in as ${branch.branch_code}.`);
      setCreateOpen(false);
      setForm(EMPTY);
      navigate(`/admin/branches/${branch.id}`);
    } catch (err: any) {
      setFormErr(err.message);
    } finally {
      setSaving(false);
    }
  };

  const field = (key: keyof typeof EMPTY, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label htmlFor={`b-${key}`} className="label">{label}</label>
      <input id={`b-${key}`} value={form[key]} onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))} className="field" {...props} />
    </div>
  );

  return (
    <PageTransition className="space-y-5">
      <PageHeader title="Branches" description="Each cart has its own sign-in and sees only its own orders.">
        <Button onClick={() => setCreateOpen(true)}><Plus className="w-4 h-4" /> New branch</Button>
      </PageHeader>

      {error && <LoadError message={error} onRetry={load} />}
      {!branches ? (
        !error && <SkeletonCard className="h-64" />
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {branches.map((b) => (
            <li key={b.id}>
              <Link to={`/admin/branches/${b.id}`} className="panel h-full p-5 flex gap-4 hover:border-waffle-600 transition-colors">
                <BrandIllustration name="food-cart" alt="" className="w-20 h-20 rounded-xl shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="section-title">{shortBranch(b.name)}</h2>
                    {b.status !== 'Active' && <Badge tone="red">Inactive</Badge>}
                  </div>
                  <p className="text-sm text-chocolate-600">{b.branch_code}, {b.location}</p>
                  <p className="text-sm text-chocolate-600">{b.contact_person}{b.phone && `, ${b.phone}`}</p>
                  <p className="text-sm mt-3">
                    <b className="tabular-nums">{b.pending_orders || 0}</b> open of <b className="tabular-nums">{b.total_orders || 0}</b>{' '}
                    {b.total_orders === 1 ? 'order' : 'orders'}
                    {b.last_order_date && <span className="text-chocolate-600">, last {dateInText(b.last_order_date)}</span>}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="New branch" maxWidth="xl">
        <form onSubmit={create} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {field('name', 'Branch name', { required: true, placeholder: 'Waffle & Whisk — Cart 05' })}
            {field('branch_code', 'Branch ID', { placeholder: 'Automatic, e.g. WW-005' })}
          </div>
          {field('location', 'Location', { required: true, placeholder: 'Beachfront Walk, Bay 2' })}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {field('contact_person', 'Contact person', { required: true })}
            {field('phone', 'Phone (optional)', { type: 'tel' })}
            {field('username', 'Username for signing in', { required: true, placeholder: 'ww005', autoComplete: 'off' })}
            {field('password', 'Starting password', { required: true, minLength: 6, type: 'password', placeholder: 'At least 6 characters', autoComplete: 'new-password' })}
          </div>
          {field('email', 'Email (optional)', { type: 'email' })}
          {formErr && <Notice>{formErr}</Notice>}
          <div className="pt-2 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>Go back</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Creating…' : 'Create branch'}</Button>
          </div>
        </form>
      </Modal>
    </PageTransition>
  );
};

export default AdminBranches;
