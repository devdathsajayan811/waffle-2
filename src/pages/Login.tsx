import React, { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { api, clearSessionEnded, readSessionEnded } from '@/services/api';
import { BrandIllustration, BrandLogo } from '@/components/BrandIllustration';
import { Button } from '@/components/ui/button';
import { PasswordField, TextField } from '@/components/ui/field';
import { Notice } from '@/components/shared';
import { cn } from '@/lib/utils';

interface LoginContent {
  headline: string;
  intro: string;
  /** What stands on the counter: two to the left of the sign, two to the right. Phones show the outer pair. */
  counter: [string, string, string, string];
  title: string;
  idLabel: string;
  idHint: string;
  forgot: string;
  other: { link: string; to: string };
  dark?: boolean;
  demo: Array<{ label: string; id: string; password: string }>;
}

// Seeded accounts, for local development only: production builds leave these out entirely

const BRANCH: LoginContent = {
  headline: 'Fresh stock. Happy carts.',
  intro: 'See what the warehouse has right now, and order what your cart needs.',
  counter: ['maple-syrup', 'ice-cream', 'waffle-packaging', 'paper-cups'],
  title: 'Branch sign in',
  idLabel: 'Branch ID, username or email',
  idHint: 'Your branch ID looks like WW-001.',
  forgot: 'Management can set a new one for your branch.',
  other: { link: 'Management sign in', to: '/admin/login' },
  demo: import.meta.env.DEV
    ? ['01', '02', '03', '04'].map((n) => ({ label: `Cart ${n}`, id: `WW-0${n}`, password: 'cart123' }))
    : [],
};

const MANAGEMENT: LoginContent = {
  headline: 'One warehouse. Every cart.',
  intro: 'Approve and dispatch orders, keep stock counts right, and look after every branch.',
  counter: ['delivery-boxes', 'sugar-jar', 'eggs', 'delivery-vehicle'],
  title: 'Management sign in',
  idLabel: 'Username or email',
  idHint: 'Use your management account, not a branch ID.',
  forgot: "It can't be reset here. Ask whoever looks after your Waffle HQ server.",
  other: { link: 'Branch sign in', to: '/login' },
  dark: true,
  demo: import.meta.env.DEV ? [{ label: 'Main admin', id: 'admin', password: 'admin123' }] : [],
};

/** A cart's serving window: the form hangs from the awning as a sign, above the counter. */
const LoginPage: React.FC<{ content: LoginContent }> = ({ content: c }) => {
  const { login, user, token, loading: checkingSession } = useAuth();
  const linkedFrom = (useLocation().state as { from?: string } | null)?.from;
  const passwordRef = useRef<HTMLInputElement>(null);

  const [ended] = useState(readSessionEnded);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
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

  const frame = c.dark ? 'border-dark-chocolate' : 'border-chocolate-600';
  const post = cn('absolute inset-y-0 w-3.5 md:w-6', c.dark ? 'bg-dark-chocolate' : 'bg-chocolate-600');
  const item = (name: string, className?: string) => (
    <BrandIllustration key={name} name={name} alt="" className={cn('w-[60px] h-[60px] md:w-32 md:h-32 xl:w-40 xl:h-40 object-bottom soft-edges', className)} />
  );

  return (
    <div className="min-h-screen flex flex-col overflow-x-hidden bg-vanilla-200 md:bg-vanilla-100">
      <main className="relative flex-1 flex flex-col w-full max-w-[1280px] mx-auto bg-vanilla-200">
        <span aria-hidden className={cn(post, 'left-0')} />
        <span aria-hidden className={cn(post, 'right-0')} />

        <div className="relative z-10 w-full max-w-[500px] mx-auto px-[22px] md:px-0 pt-[132px] md:pt-[178px] md:pb-10 my-auto">
          {['left-[30%] md:left-[90px]', 'right-[30%] md:right-[90px]'].map((side) => (
            <span key={side} aria-hidden className={cn('absolute top-0 h-[132px] md:h-[178px] w-[3px] md:w-1 bg-caramel-brown', side)}>
              <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-3 h-3 md:w-[18px] md:h-[18px] rounded-full bg-waffle-yellow border-2 md:border-[3px] border-caramel-brown" />
            </span>
          ))}

          <div className={cn('relative rounded-3xl border-[6px] md:border-[10px] bg-milk-white shadow-soft-lg overflow-hidden', frame)}>
            <div className={cn('waffle-grid h-14 md:h-[76px] flex items-center justify-center gap-2.5', c.dark && 'waffle-grid-dark text-vanilla-100')}>
              <BrandLogo className="w-9 h-9 md:w-12 md:h-12 rounded-full bg-milk-white" />
              <span className="font-display font-bold text-xl md:text-2xl">Waffle HQ</span>
            </div>
            <form onSubmit={submit} className="px-[18px] md:px-9 pt-4 md:pt-7 pb-2 md:pb-4 space-y-3.5 md:space-y-4">
              <h1 className="font-display font-bold text-xl md:text-[32px] leading-tight">{c.title}</h1>
              {error ? <Notice>{error}</Notice> : ended && <Notice tone="warning">{ended.reason}</Notice>}
              <TextField
                id="identifier"
                label={c.idLabel}
                hint={c.idHint}
                required
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
              />
              <PasswordField
                id="password"
                ref={passwordRef}
                label="Password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <Button type="submit" size="lg" variant={c.dark ? 'dark' : 'primary'} disabled={submitting} className="w-full">
                {submitting ? 'Signing in…' : 'Sign in'}
              </Button>
              <div className="bg-vanilla-100 rounded-2xl px-4 py-3 text-sm">
                <p className="font-bold">Forgot your password?</p>
                <p className="text-chocolate-600">{c.forgot}</p>
              </div>
              <Link to={c.other.to} className="h-11 flex items-center justify-center rounded-full text-sm font-bold text-caramel-brown hover:bg-vanilla-200">
                {c.other.link}
              </Link>
            </form>
          </div>
        </div>

        <div aria-hidden className="flex md:absolute md:inset-x-14 md:bottom-0 justify-between items-end px-9 md:px-0 pt-3 -mb-1 pointer-events-none">
          <div className="flex items-end gap-2">{item(c.counter[0])}{item(c.counter[1], 'hidden xl:block')}</div>
          <div className="flex items-end gap-2">{item(c.counter[2], 'hidden xl:block')}{item(c.counter[3])}</div>
        </div>
      </main>

      <div aria-hidden className={cn('awning absolute top-0 inset-x-0 z-20 h-24 md:h-[126px]', c.dark && 'awning-dark')} />

      <footer className="relative">
        <div className={cn('h-4 md:h-[30px] md:rounded-[10px] w-full max-w-[1376px] mx-auto', c.dark ? 'bg-chocolate-500' : 'bg-dark-chocolate')} />
        <div className={cn('waffle-grid w-full max-w-[1280px] mx-auto px-5 pt-5 md:pt-8 pb-7 md:pb-10 text-center', c.dark && 'waffle-grid-dark text-vanilla-100')}>
          <p className="font-display font-bold text-xl md:text-5xl xl:text-[68px] leading-none tracking-tight">{c.headline}</p>
          <p className="text-sm md:text-lg mt-2 md:mt-4 max-w-[34ch] md:max-w-none mx-auto">{c.intro}</p>
          {c.demo.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center justify-center gap-x-3 text-sm">
              Demo:
              {c.demo.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  className="py-1 underline underline-offset-2 font-semibold"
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
      </footer>
    </div>
  );
};

// Separate keys, so nothing typed on one page carries over to the other
export const BranchLogin: React.FC = () => <LoginPage key="branch" content={BRANCH} />;
export const ManagementLogin: React.FC = () => <LoginPage key="management" content={MANAGEMENT} />;
