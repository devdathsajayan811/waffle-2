import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/services/api';
import { BrandLogo } from '@/components/BrandIllustration';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/field';
import { GstForm, GstSettings, STATUS } from '@/components/admin/GstSettings';
import { PasswordForm } from '@/components/PasswordForm';
import { ChangeBar, Notice, SubPageHeader, useFeedback } from '@/components/shared';
import { PageTransition } from '@/components/MotionPrimitives';
import { dateInText } from '@/lib/format';
import { BusinessSettings } from '@/types';
import { STATES } from '../../../shared/gst';

interface Form extends GstForm {
  business_name: string;
  logo_url: string;
  address: string;
  phone: string;
  email: string;
}

const formOf = (s: BusinessSettings | null): Form => ({
  address: s?.address || '',
  phone: s?.phone || '',
  email: s?.email || '',
  business_name: s?.business_name || '',
  logo_url: s?.logo_url || '',
  gst_status: s?.gst_status || 'UNCONFIRMED',
  gstin: s?.gstin || '',
  state_code: s?.state_code || '',
  price_includes_gst: !!s?.price_includes_gst,
});

const LABELS: Record<keyof Form, string> = {
  address: 'Address',
  phone: 'Phone',
  email: 'Email',
  business_name: 'Brand name',
  logo_url: 'Logo',
  gst_status: 'GST status',
  gstin: 'GSTIN',
  state_code: 'State',
  price_includes_gst: 'Selling prices',
};

const describe = (key: keyof Form, value: Form[keyof Form]) => {
  if (key === 'gst_status') return STATUS.find(([id]) => id === value)?.[1];
  if (key === 'state_code') return STATES[value as string] || 'empty';
  if (key === 'price_includes_gst') return value ? 'GST included' : 'GST added on top';
  return value || 'empty';
};

export const AdminSettings: React.FC = () => {
  const { settings, updateSettingsState } = useAuth();
  const { toast } = useFeedback();
  const saved = useMemo(() => formOf(settings), [settings]);
  const [form, setForm] = useState<Form>(saved);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [backups, setBackups] = useState<{ online: boolean; count: number; last: string | null } | null>(null);
  useEffect(() => {
    api.getBackups().then(setBackups, () => {});
  }, []);
  useEffect(() => setForm(saved), [saved]);

  const changed = (Object.keys(LABELS) as Array<keyof Form>).filter((k) => form[k] !== saved[k]);
  const dirty = changed.length > 0;
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const change = (changes: Partial<Form>) => setForm((f) => ({ ...f, ...changes }));
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dirty) return;
    setSaving(true);
    setError(null);
    try {
      updateSettingsState(await api.updateSettings(Object.fromEntries(changed.map((k) => [k, form[k]]))));
      toast('Settings saved.');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const field = (key: 'address' | 'phone' | 'email' | 'business_name' | 'logo_url', props: { type?: string; required?: boolean; className?: string } = {}) => (
    <TextField label={LABELS[key]} value={form[key]} onChange={(e) => change({ [key]: e.target.value })} {...props} />
  );

  return (
    <>
      <PageTransition className="space-y-4 md:space-y-5 max-md:pb-6">
        <SubPageHeader title="Settings" description="Branches see the warehouse contact details on their profile page." parent={{ to: '/admin/more', label: 'More' }} hideParent />
        <form id="settings-form" onSubmit={save} className="grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-5 items-start">
          <section className="panel p-4 md:p-7 space-y-3 md:space-y-4">
            <h2 className="section-title">Central warehouse</h2>
            {field('address')}
            {field('phone', { type: 'tel' })}
            {field('email', { type: 'email' })}
            {field('business_name', { required: true })}
            <div className="flex items-center gap-4">
              {field('logo_url', { className: 'flex-1' })}
              <BrandLogo key={form.logo_url} logoUrl={form.logo_url} className="w-12 h-12 rounded-full" />
            </div>
          </section>
          <GstSettings value={form} onChange={change} />
        </form>
        <PasswordForm />
        {backups && (
          <section className="panel p-4 md:p-7">
            <h2 className="section-title">Backups</h2>
            <p className="text-sm text-chocolate-700 mt-1">
              {backups.online
                ? 'Your data is kept in Turso, the online database, which makes its own backups. To go back to an earlier time, use the Turso dashboard. How far back you can go depends on your Turso plan.'
                : backups.last
                ? `Last backup: ${dateInText(backups.last)}. The server makes one every day and keeps the newest 14 (${backups.count} so far).`
                : 'There is no backup yet. Check the server log if this stays here.'}
            </p>
          </section>
        )}
        {error && <Notice>{error}</Notice>}
      </PageTransition>
      {dirty && (
        <ChangeBar
          title={`${changed.length} ${changed.length === 1 ? 'change' : 'changes'} not saved`}
          hint={changed.length === 1 ? `${LABELS[changed[0]]} was ${describe(changed[0], saved[changed[0]])}` : changed.map((k) => LABELS[k]).join(', ')}
        >
          <Button variant="outline" className="md:bg-transparent md:text-vanilla-100 md:border-transparent md:hover:bg-white/10" onClick={() => { setForm(saved); setError(null); }}>Discard</Button>
          <Button type="submit" form="settings-form" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</Button>
        </ChangeBar>
      )}
    </>
  );
};

export default AdminSettings;
