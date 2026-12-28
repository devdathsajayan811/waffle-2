import React, { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/services/api';
import { BrandLogo } from '@/components/BrandIllustration';
import { Button } from '@/components/ui/button';
import { PasswordForm } from '@/components/PasswordForm';
import { Notice, PageHeader, useFeedback } from '@/components/shared';
import { PageTransition } from '@/components/MotionPrimitives';

const KEYS = ['business_name', 'logo_url', 'address', 'phone', 'email'] as const;
type Form = Record<(typeof KEYS)[number], string>;

export const AdminSettings: React.FC = () => {
  const { settings, updateSettingsState } = useAuth();
  const { toast } = useFeedback();
  const [form, setForm] = useState<Form>({ business_name: '', logo_url: '', address: '', phone: '', email: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (settings) setForm(Object.fromEntries(KEYS.map((k) => [k, settings[k] || ''])) as Form);
  }, [settings]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      updateSettingsState(await api.updateSettings(form));
      toast('Settings saved.');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const field = (key: keyof Form, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label htmlFor={key} className="label">{label}</label>
      <input id={key} value={form[key]} onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))} className="field" {...props} />
    </div>
  );

  return (
    <PageTransition className="max-w-3xl space-y-6">
      <PageHeader title="Settings" description="Branches see the warehouse contact details on their profile page." />
      <form onSubmit={save} className="panel p-6 space-y-4">
        <h2 className="section-title">Central warehouse</h2>
        {field('address', 'Address')}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {field('phone', 'Phone', { type: 'tel' })}
          {field('email', 'Email', { type: 'email' })}
          {field('business_name', 'Brand name', { required: true })}
          <div className="flex items-end gap-3">
            <div className="flex-1">{field('logo_url', 'Logo path')}</div>
            <BrandLogo key={form.logo_url} logoUrl={form.logo_url} className="w-11 h-11 rounded-lg" />
          </div>
        </div>
        {error && <Notice>{error}</Notice>}
        <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save settings'}</Button>
      </form>
      <PasswordForm />
    </PageTransition>
  );
};

export default AdminSettings;
