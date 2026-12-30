import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { api, setAuthToken } from '@/services/api';
import { Button } from './ui/button';
import { PasswordField } from './ui/field';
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
      // Every older session has just been ended; the new token keeps this one going
      setAuthToken((await api.changePassword(form)).token);
      toast('Password changed. Other devices are signed out.');
      setForm(EMPTY);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const field = (key: keyof typeof EMPTY, label: string, autoComplete: string) => (
    <PasswordField
      id={key}
      label={label}
      required
      minLength={key === 'currentPassword' ? undefined : 6}
      autoComplete={autoComplete}
      value={form[key]}
      onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
    />
  );

  // "Choose your own password" on the home page links straight here
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === '#change-password') document.getElementById('currentPassword')?.focus();
  }, [hash]);

  return (
    <form onSubmit={submit} id="change-password" className="panel p-4 md:p-7 space-y-4 scroll-mt-28">
      <h2 className="section-title">Change password</h2>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 md:gap-4">
        {field('currentPassword', 'Current password', 'current-password')}
        {field('newPassword', 'New password', 'new-password')}
        {field('confirmPassword', 'Repeat new password', 'new-password')}
      </div>
      {error && <Notice>{error}</Notice>}
      <Button type="submit" className="max-md:w-full" disabled={saving}>{saving ? 'Changing…' : 'Change password'}</Button>
    </form>
  );
};
