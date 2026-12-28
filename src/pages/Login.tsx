import React, { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { api, clearSessionEnded, readSessionEnded } from '@/services/api';
import { BrandLogo } from '@/components/BrandIllustration';
import { DeliveryScene, NetworkScene } from '@/components/DeliveryScene';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/shared';
import { cn } from '@/lib/utils';

interface LoginContent {
  headline: [string, string];
  intro: string;
  scene: React.ReactNode;
  title: string;
  idLabel: string;
  idHint: string;
  forgot: string;
  other: { text: string; link: string; to: string };
  dark?: boolean;
  demo: Array<{ label: string; id: string; password: string }>;
}

// Seeded accounts, for local development only: production builds leave these out entirely

const BRANCH: LoginContent = {
  headline: ['Fresh stock.', 'Happy carts.'],
  intro: 'See what the warehouse has right now, order what your cart needs, and follow it to your door.',
  scene: <DeliveryScene />,
  title: 'Branch sign in',
  idLabel: 'Branch ID, username or email',
  idHint: 'Your branch ID looks like WW-001.',
  forgot: 'Management can set a new one for your branch.',
  other: { text: 'Run the warehouse?', link: 'Management sign in', to: '/admin/login' },
  demo: import.meta.env.DEV
    ? ['01', '02', '03', '04'].map((n) => ({ label: `Cart ${n}`, id: `WW-0${n}`, password: 'cart123' }))
    : [],
};

const MANAGEMENT: LoginContent = {
  headline: ['One warehouse.', 'Every cart.'],
  intro: 'Approve and dispatch orders, keep stock counts right, and look after every branch.',
  scene: <NetworkScene />,
  title: 'Management sign in',
  idLabel: 'Username or email',
  idHint: 'Use your management account, not a branch ID.',
  forgot: "It can't be reset here. Ask whoever looks after your Waffle HQ server.",
  other: { text: 'Ordering for a cart?', link: 'Branch sign in', to: '/login' },
  dark: true,
  demo: import.meta.env.DEV ? [{ label: 'Main admin', id: 'admin', password: 'admin123' }] : [],
};

const LoginPage: React.FC<{ content: LoginContent }> = ({ content: c }) => {
  const { login, user, token, loading: checkingSession } = useAuth();
  const linkedFrom = (useLocation().state as { from?: string } | null)?.from;
  const passwordRef = useRef<HTMLInputElement>(null);

  const [ended] = useState(readSessionEnded);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(clearSessionEnded, []);

  // Back to the page they were on or trying to open; the route guards send each role to its own side
  if (user && token) return <Navigate to={linkedFrom || ended?.from || '/'} replace />;
  if (token && checkingSession) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const data = await api.login(identifier.trim(), password);
      login(data.token, data.user, data.settings);
    } catch (err: any) {
      setError(err.message);
      setSubmitting(false);
      if (err.status === 401) passwordRef.current?.select();
    }
  };

  const checkCapsLock = (e: React.KeyboardEvent) => setCapsLock(e.getModifierState('CapsLock'));

  return (
    <div className="min-h-screen flex flex-col overflow-x-hidden">
      <div aria-hidden className={cn('awning h-12 lg:h-[88px] shrink-0', c.dark && 'awning-dark')} />

      <main className="flex-1 w-full max-w-[1240px] mx-auto px-5 sm:px-8 pt-4 pb-10 lg:py-8 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_420px] gap-5 lg:gap-14 xl:gap-20 items-center content-start lg:content-center">
        <section className="w-full max-w-xl lg:max-w-none mx-auto">
          <div className="flex items-center gap-2">
            <BrandLogo className="w-12 h-12 -ml-2.5 mix-blend-multiply" />
            <p className="font-display font-bold text-lg">Waffle HQ</p>
          </div>
          <p className="font-display font-bold text-[34px] sm:text-5xl xl:text-[68px] leading-none tracking-tight mt-1 lg:mt-3">
            {c.headline[0]}
            <br />
            {c.headline[1]}
          </p>
          <p className="hidden sm:block text-base lg:text-lg text-chocolate-600 leading-relaxed mt-4 max-w-[46ch]">{c.intro}</p>
          <div className="mt-3 lg:mt-5 lg:-ml-8 max-sm:-mx-2">{c.scene}</div>
        </section>

        <div className="w-full max-w-[420px] mx-auto">
          <div className="panel shadow-soft-lg overflow-hidden">
            <form onSubmit={submit} className="p-6 sm:p-8 space-y-5">
              <h1 className="page-title">{c.title}</h1>
              {error ? <Notice>{error}</Notice> : ended && <Notice tone="warning">{ended.reason}</Notice>}
              <div>
                <label htmlFor="identifier" className="label">{c.idLabel}</label>
                <input
                  id="identifier"
                  required
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  aria-describedby="identifier-hint"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="field h-[52px] text-base"
                />
                <p id="identifier-hint" className="text-sm text-chocolate-600 mt-1.5">{c.idHint}</p>
              </div>
              <div>
                <label htmlFor="password" className="label">Password</label>
                <div className="relative">
                  <input
                    id="password"
                    ref={passwordRef}
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    aria-describedby={capsLock ? 'caps-hint' : undefined}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyDown={checkCapsLock}
                    onKeyUp={checkCapsLock}
                    onBlur={() => setCapsLock(false)}
                    className="field h-[52px] text-base pr-14"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-0 top-0 w-[52px] h-[52px] rounded-btn flex items-center justify-center text-chocolate-500 hover:text-dark-chocolate focus-visible:outline focus-visible:outline-2 focus-visible:outline-waffle-700"
                  >
                    {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
                {capsLock && <p id="caps-hint" className="text-sm font-semibold text-waffle-800 mt-1.5">Caps Lock is on.</p>}
              </div>
              <Button type="submit" size="lg" variant={c.dark ? 'dark' : 'primary'} disabled={submitting} className="w-full h-[52px]">
                {submitting ? 'Signing in…' : 'Sign in'}
              </Button>
            </form>
            <div className="px-6 sm:px-8 py-4 bg-vanilla-100 border-t border-vanilla-300 text-sm">
              <p className="font-semibold">Forgot your password?</p>
              <p className="text-chocolate-600">{c.forgot}</p>
            </div>
          </div>

          <p className="text-sm text-chocolate-600 mt-5 text-center">
            {c.other.text}{' '}
            <Link to={c.other.to} className="font-bold text-caramel-brown underline underline-offset-2 hover:text-dark-chocolate">{c.other.link}</Link>
          </p>

          {c.demo.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-sm text-chocolate-500">
              Demo:
              {c.demo.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  className="py-1 underline underline-offset-2 hover:text-dark-chocolate"
                  onClick={() => {
                    setIdentifier(d.id);
                    setPassword(d.password);
                    setError(null);
                  }}
                >
                  {d.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};

// Separate keys, so nothing typed on one page carries over to the other
export const BranchLogin: React.FC = () => <LoginPage key="branch" content={BRANCH} />;
export const ManagementLogin: React.FC = () => <LoginPage key="management" content={MANAGEMENT} />;
