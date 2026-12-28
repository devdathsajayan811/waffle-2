import React, { useState } from 'react';
import { api } from '@/services/api';
import { Button } from './ui/button';
import { Notice, useFeedback } from './shared';

const EMPTY = { currentPassword: '', newPassword: '', confirmPassword: '' };

export const PasswordForm: React.FC = () => {
  const { toast } = useFeedback();
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.newPassword !== form.confirmPassword) return setError("The two new passwords don't match.");
    setError(null);
    setSaving(true);
    try {
      await api.changePassword(form);
      toast('Password changed.');
      setForm(EMPTY);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const input = (key: keyof typeof EMPTY, label: string, autoComplete: string) => (
    <div>
      <label htmlFor={key} className="label">{label}</label>
      <input
        id={key}
        type="password"
        required
        minLength={key === 'currentPassword' ? undefined : 6}
        autoComplete={autoComplete}
        value={form[key]}
        onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
        className="field"
      />
    </div>
  );

  return (
    <form onSubmit={submit} className="panel p-6 space-y-4">
      <h2 className="section-title">Change password</h2>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {input('currentPassword', 'Current password', 'current-password')}
        {input('newPassword', 'New password', 'new-password')}
        {input('confirmPassword', 'New password again', 'new-password')}
      </div>
      {error && <Notice>{error}</Notice>}
      <Button type="submit" variant="outline" disabled={saving}>{saving ? 'Changing…' : 'Change password'}</Button>
    </form>
  );
};
