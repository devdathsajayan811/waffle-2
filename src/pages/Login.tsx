import React, { useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/services/api';
import { BrandIllustration, BrandLogo } from '@/components/BrandIllustration';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/shared';

const DEMO = [
  { label: 'Admin', id: 'admin', password: 'admin123' },
  { label: 'Cart 01', id: 'WW-001', password: 'cart123' },
  { label: 'Cart 02', id: 'WW-002', password: 'cart123' },
];

export const Login: React.FC = () => {
  const { login, user, token } = useAuth();
  const from = (useLocation().state as { from?: string } | null)?.from;
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Back to the page they were trying to open; the route guards send each role to its own side
  if (user && token) return <Navigate to={from || '/'} replace />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const data = await api.login(identifier.trim(), password);
      login(data.token, data.user, data.settings);
    } catch (err: any) {
      setError(err.message);
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2">
      <div className="waffle-grid px-6 py-8 lg:p-12 flex lg:flex-col items-center lg:justify-center gap-5 lg:gap-8">
        <BrandIllustration name="golden-waffle" alt="" className="w-20 h-20 lg:w-72 lg:h-72 rounded-2xl lg:rounded-[32px] shrink-0" />
        <div className="rounded-xl bg-milk-white px-5 py-3 lg:px-7 lg:py-5 lg:text-center">
          <p className="font-display font-bold text-xl lg:text-4xl leading-tight">Fresh stock. Happy carts.</p>
        </div>
      </div>

      <main className="flex items-start lg:items-center justify-center px-6 py-8">
        <div className="w-full max-w-sm">
          <BrandLogo className="w-14 h-14 mb-5 hidden lg:block" />
          <h1 className="page-title">Sign in to Waffle HQ</h1>
          <p className="text-sm text-chocolate-600 mt-1">Stock and ordering for Waffle &amp; Whisk carts.</p>

          <form onSubmit={submit} className="mt-6 space-y-4">
            {error && <Notice>{error}</Notice>}
            <div>
              <label htmlFor="identifier" className="label">Branch ID, username or email</label>
              <input id="identifier" required autoComplete="username" autoCapitalize="none" value={identifier} onChange={(e) => setIdentifier(e.target.value)} className="field" />
            </div>
            <div>
              <label htmlFor="password" className="label">Password</label>
              <div className="relative">
                <input id="password" type={showPassword ? 'text' : 'password'} required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="field pr-12" />
                <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Hide password' : 'Show password'} className="absolute right-0 top-0 w-11 h-11 flex items-center justify-center text-chocolate-500 hover:text-dark-chocolate">
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>
            <Button type="submit" size="lg" disabled={loading} className="w-full">{loading ? 'Signing in…' : 'Sign in'}</Button>
          </form>

          <div className="mt-8 pt-5 border-t border-vanilla-300">
            <p className="text-sm text-chocolate-600 mb-2">Demo accounts (fills in the form)</p>
            <div className="flex gap-2">
              {DEMO.map((d) => (
                <Button key={d.id} size="sm" variant="outline" onClick={() => { setIdentifier(d.id); setPassword(d.password); setError(null); }}>{d.label}</Button>
              ))}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};

export default Login;
