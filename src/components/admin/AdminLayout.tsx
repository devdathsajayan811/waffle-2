import React, { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/services/api';
import { cn } from '@/lib/utils';
import { BrandLogo } from '@/components/BrandIllustration';
import { Icon, IconName } from '@/components/Icon';
import { LiveDot, NotificationBell, NotificationProvider } from '@/components/NotificationBell';
import { useRealtime } from '@/hooks/useRealtime';

interface NavItem {
  name: string;
  path: string;
  icon: IconName;
  badge?: 'orders' | 'inventory';
}
const DAILY: NavItem[] = [
  { name: 'Overview', path: '/admin/overview', icon: 'overview' },
  { name: 'Orders', path: '/admin/orders', icon: 'orders', badge: 'orders' },
  { name: 'Inventory', path: '/admin/inventory', icon: 'inventory', badge: 'inventory' },
];
const BRANCHES: NavItem = { name: 'Branches', path: '/admin/branches', icon: 'branches' };
const MANAGE: NavItem[] = [
  BRANCHES,
  { name: 'Stock history', path: '/admin/history', icon: 'history' },
  { name: 'Settings', path: '/admin/settings', icon: 'settings' },
];
const PHONE_TABS: NavItem[] = [...DAILY, BRANCHES, { name: 'More', path: '/admin/more', icon: 'settings' }];
/** Reached from More on a phone, so More stays lit */
const UNDER_MORE = ['/admin/more', '/admin/history', '/admin/settings', '/admin/notifications'];
/** On a phone these show the app bar; every other screen has a back arrow instead */
const PHONE_HOMES = ['/admin/overview', '/admin/orders', '/admin/inventory', '/admin/branches', '/admin/more'];
/** On a phone these keep the bottom edge for their own buttons */
const NO_PHONE_TABS = ['/admin/inventory/count', '/admin/branches/new', '/admin/settings'];

export const initials = (name?: string | null) =>
  (name || '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || 'HQ';

export const AdminSearch: React.FC<{ className?: string }> = ({ className }) => {
  const navigate = useNavigate();
  const [term, setTerm] = useState('');
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = term.trim();
    if (!q) return;
    // Order numbers and branch IDs live under Orders; anything else is a material
    const page = /ord|^ww|^\d+$/i.test(q) ? 'orders' : 'inventory';
    navigate(`/admin/${page}?search=${encodeURIComponent(q)}`);
    setTerm('');
  };
  return (
    <form onSubmit={submit} role="search" className={cn('relative', className)}>
      <Icon name="search" className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        type="search"
        value={term}
        onChange={(e) => setTerm(e.target.value)}
        placeholder="Find an order or ingredient"
        aria-label="Find an order or ingredient"
        className="field h-12 pl-12 md:rounded-full md:border-transparent md:bg-vanilla-100"
      />
    </form>
  );
};

export const AdminLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, logout, settings } = useAuth();
  const { pathname } = useLocation();
  const [counts, setCounts] = useState({ orders: 0, inventory: 0 });

  const loadCounts = () =>
    api.hqGetOverview().then(
      (d) => setCounts({ orders: d.queue.length, inventory: d.alerts.length }),
      () => {} // The banner below already says when the connection is lost
    );
  useEffect(() => {
    loadCounts();
  }, []);
  const { connected } = useRealtime((evt) => {
    if (evt === 'order:updated' || evt === 'inventory:updated' || evt === 'focus:revalidate') loadCounts();
  });

  const describe = (item: NavItem) => {
    const n = item.badge ? counts[item.badge] : 0;
    if (!n) return item.name;
    return item.badge === 'orders' ? `${item.name}, ${n} waiting` : `${item.name}, ${n} running low or out`;
  };
  const homeScreen = PHONE_HOMES.includes(pathname);
  const phoneTabs = !NO_PHONE_TABS.includes(pathname);

  const group = (title: string, items: NavItem[]) => (
    <div>
      <p className="hidden lg:block px-3 mb-2 text-xs text-vanilla-300">{title}</p>
      <div className="space-y-1">
        {items.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            aria-label={describe(item)}
            title={item.name}
            className={({ isActive }) =>
              cn(
                'relative h-[46px] px-3.5 rounded-2xl flex items-center gap-3 text-sm font-semibold transition-colors',
                isActive ? 'bg-waffle-yellow text-dark-chocolate' : 'text-vanilla-200 hover:bg-white/10'
              )
            }
          >
            {({ isActive }) => (
              <>
                <Icon name={item.icon} />
                <span className="hidden lg:inline flex-1">{item.name}</span>
                {!!item.badge && counts[item.badge] > 0 && (
                  <span
                    className={cn(
                      'max-lg:absolute max-lg:top-0.5 max-lg:right-0.5 min-w-[22px] h-[22px] px-1.5 rounded-full text-xs font-bold flex items-center justify-center tabular-nums',
                      isActive ? 'bg-dark-chocolate text-waffle-yellow' : 'bg-chocolate-700 text-waffle-yellow'
                    )}
                  >
                    {counts[item.badge]}
                  </span>
                )}
              </>
            )}
          </NavLink>
        ))}
      </div>
    </div>
  );

  return (
    <NotificationProvider>
      <div className="min-h-screen md:pl-[92px] lg:pl-[240px]">
        <aside className="hidden md:flex fixed left-3 inset-y-3 z-40 w-[76px] lg:w-[228px] rounded-3xl bg-dark-chocolate text-vanilla-100 flex-col gap-5 p-3 overflow-y-auto no-scrollbar">
          <NavLink to="/admin/overview" className="flex items-center gap-3 px-1 lg:px-1.5 py-1.5">
            <BrandLogo logoUrl={settings?.logo_url} className="w-11 h-11 rounded-full bg-milk-white shrink-0" />
            <span className="hidden lg:block leading-tight">
              <span className="block font-display font-bold text-xl">Waffle HQ</span>
              <span className="block text-xs text-vanilla-300 mt-0.5">Central warehouse</span>
            </span>
          </NavLink>
          <nav aria-label="Main" className="flex-1 space-y-5">
            {group('Daily work', DAILY)}
            {group('Manage', MANAGE)}
          </nav>
          <div className="flex max-lg:flex-col items-center gap-2.5 p-2.5 rounded-2xl bg-chocolate-700">
            <span aria-hidden className="w-9 h-9 shrink-0 rounded-full bg-waffle-yellow text-dark-chocolate text-xs font-bold flex items-center justify-center">{initials(user?.name)}</span>
            <span className="hidden lg:block flex-1 min-w-0 text-sm font-semibold truncate">{user?.name}</span>
            <button type="button" onClick={logout} aria-label="Sign out" title="Sign out" className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/10">
              <Icon name="logout" />
            </button>
          </div>
        </aside>

        {homeScreen && (
          <header className="md:hidden sticky top-0 z-30 bg-dark-chocolate text-vanilla-100 rounded-b-[24px] px-4 pt-[calc(12px+env(safe-area-inset-top))] pb-3.5 flex items-center gap-3">
            <BrandLogo logoUrl={settings?.logo_url} className="w-10 h-10 rounded-full bg-milk-white shrink-0" />
            <span className="flex-1 min-w-0 leading-tight">
              <span className="block font-display font-bold text-lg">Waffle HQ</span>
              <span className="block text-xs text-vanilla-300 mt-0.5">Central warehouse, {connected ? 'live' : 'offline'}</span>
            </span>
            <NotificationBell onDark page="/admin/notifications" />
          </header>
        )}

        <div className="max-w-[1240px] mx-auto md:px-6 lg:px-10">
          <header className="hidden md:block sticky top-0 z-30 pt-3 pb-2 bg-vanilla-100/95">
            <div className="h-16 pl-2 pr-2.5 rounded-full bg-milk-white border border-vanilla-300 flex items-center gap-3">
              <AdminSearch className="flex-1 max-w-[480px]" />
              <div className="ml-auto flex items-center gap-2.5">
                <LiveDot connected={connected} />
                <NotificationBell page="/admin/notifications" />
              </div>
            </div>
          </header>

          {!connected && (
            <div role="status" className="bg-strawberry-pink text-rose-950 text-sm font-semibold text-center py-2.5 px-4 max-md:mx-4 mt-3 rounded-[14px]">
              Connection lost. Figures may be out of date until it&apos;s back.
            </div>
          )}
          <main className={cn('px-4 md:px-0 pt-4 md:pt-5 md:pb-16', homeScreen && 'pt-5', phoneTabs ? 'pb-28' : 'pb-36')}>{children}</main>
        </div>

        {phoneTabs && (
          <nav aria-label="Main" className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-milk-white border-t border-vanilla-300 grid grid-cols-5 px-1 pt-2 pb-[calc(8px+env(safe-area-inset-bottom))]">
            {PHONE_TABS.map((item) => {
              const active = item.name === 'More' ? UNDER_MORE.includes(pathname) : pathname.startsWith(item.path);
              return (
                <NavLink key={item.path} to={item.path} aria-label={describe(item)} aria-current={active ? 'page' : undefined} className="h-[52px] flex flex-col items-center justify-center gap-1 text-[11px] font-semibold">
                  <span className={cn('relative h-8 w-14 rounded-full flex items-center justify-center', active && 'bg-waffle-yellow')}>
                    <Icon name={item.icon} />
                    {!!item.badge && counts[item.badge] > 0 && (
                      <span className="absolute -top-1 right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-dark-chocolate text-waffle-yellow text-[11px] font-bold flex items-center justify-center tabular-nums">
                        {counts[item.badge]}
                      </span>
                    )}
                  </span>
                  <span className={active ? 'font-bold' : 'text-chocolate-600'}>{item.name}</span>
                </NavLink>
              );
            })}
          </nav>
        )}
      </div>
    </NotificationProvider>
  );
};
