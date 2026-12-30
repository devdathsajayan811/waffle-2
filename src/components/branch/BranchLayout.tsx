import React, { useEffect } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useBasket } from '@/context/BasketContext';
import { cn } from '@/lib/utils';
import { BrandLogo } from '@/components/BrandIllustration';
import { Icon, IconName } from '@/components/Icon';
import { LiveDot, NotificationBell, NotificationProvider } from '@/components/NotificationBell';
import { shortBranch } from '@/lib/format';
import { BranchBasketDrawer } from './BranchBasketDrawer';

const NAV: Array<{ name: string; path: string; icon: IconName }> = [
  { name: 'Home', path: '/branch/home', icon: 'home' },
  { name: 'Order', path: '/branch/order-materials', icon: 'bag' },
  { name: 'My orders', path: '/branch/orders', icon: 'orders' },
  { name: 'Profile', path: '/branch/profile', icon: 'user' },
];

export const BranchLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, settings } = useAuth();
  const { totalDistinctCount, setDrawerOpen, isConnected } = useBasket();
  const { pathname } = useLocation();
  // On phones, a screen opened from a tab has a back arrow in place of the app bar
  const tabScreen = NAV.some((n) => n.path === pathname);
  const orderScreen = /^\/branch\/orders\/./.test(pathname);

  useEffect(() => setDrawerOpen(false), [pathname]);

  return (
    <NotificationProvider>
      <div className="min-h-screen flex flex-col">
        <header className={cn('sticky top-0 z-30 md:pt-4 md:px-6', !tabScreen && 'max-md:hidden')}>
          <div className="bg-dark-chocolate text-vanilla-100 rounded-b-[24px] md:rounded-full max-w-[1264px] mx-auto md:h-[72px] px-4 md:pl-3.5 md:pr-3 pt-[calc(12px+env(safe-area-inset-top))] md:pt-0 pb-3.5 md:pb-0 flex items-center gap-3 md:gap-4">
            <NavLink to="/branch/home" className="flex items-center gap-3 min-w-0 md:w-[200px]">
              <BrandLogo logoUrl={settings?.logo_url} className="w-10 h-10 md:w-11 md:h-11 rounded-full bg-milk-white shrink-0" />
              <span className="min-w-0 leading-tight">
                <span className="block font-display font-bold text-lg truncate">{shortBranch(user?.branch_name)}</span>
                <span className="block text-xs text-vanilla-300 mt-0.5">
                  {user?.branch_code}
                  <span className="md:hidden">, {isConnected ? 'live stock' : 'offline'}</span>
                </span>
              </span>
            </NavLink>

            <nav aria-label="Main" className="hidden md:flex gap-1 mx-auto">
              {NAV.map(({ name, path, icon }) => (
                <NavLink
                  key={path}
                  to={path}
                  title={name}
                  className={({ isActive }) =>
                    cn(
                      'h-[46px] px-4 rounded-full flex items-center gap-2 text-sm font-semibold transition-colors',
                      isActive ? 'bg-waffle-yellow text-dark-chocolate' : 'text-vanilla-100 hover:bg-white/10'
                    )
                  }
                >
                  <Icon name={icon} />
                  <span className="max-lg:sr-only">{name}</span>
                </NavLink>
              ))}
            </nav>

            <div className="ml-auto md:ml-0 md:w-[290px] md:max-lg:w-auto flex items-center justify-end gap-2.5 shrink-0">
              <div className="hidden lg:block mr-1.5"><LiveDot connected={isConnected} onDark /></div>
              <NotificationBell onDark page="/branch/notifications" />
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label={`Basket, ${totalDistinctCount} ${totalDistinctCount === 1 ? 'item' : 'items'}`}
                className="relative w-11 h-11 md:w-auto md:h-12 md:pl-4 md:pr-3 rounded-full bg-waffle-yellow hover:bg-honey-orange text-dark-chocolate font-bold text-sm flex items-center justify-center gap-2.5 transition-colors"
              >
                <Icon name="basket" />
                <span className="hidden md:inline">Basket</span>
                <span className="max-md:absolute max-md:-top-1.5 max-md:-right-1.5 min-w-[22px] md:min-w-[26px] h-[22px] md:h-[26px] px-1.5 rounded-full bg-milk-white md:bg-dark-chocolate md:text-waffle-yellow text-xs flex items-center justify-center tabular-nums">
                  {totalDistinctCount}
                </span>
              </button>
            </div>
          </div>
        </header>

        {!isConnected && (
          <div role="status" className="w-full max-w-[1240px] mx-auto px-4 md:px-6 mt-3">
            <p className="bg-strawberry-pink text-rose-950 text-sm font-semibold text-center py-2.5 px-4 rounded-[14px]">
              Connection lost. You can place orders again once it&apos;s back.
            </p>
          </div>
        )}

        <main className={cn('flex-1 w-full max-w-[1288px] mx-auto px-4 md:px-6 pb-28 md:pb-16', tabScreen ? 'pt-5 md:pt-9' : 'pt-4 md:pt-9')}>{children}</main>

        {!orderScreen && (
          <nav aria-label="Main" className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-milk-white border-t border-vanilla-300 grid grid-cols-4 px-1 pt-2 pb-[calc(8px+env(safe-area-inset-bottom))]">
            {NAV.map(({ name, path, icon }) => (
              <NavLink key={path} to={path} className="h-[52px] flex flex-col items-center justify-center gap-1 text-xs font-semibold">
                {({ isActive }) => (
                  <>
                    <span className={cn('h-8 w-[60px] rounded-full flex items-center justify-center', isActive && 'bg-waffle-yellow')}><Icon name={icon} /></span>
                    <span className={isActive ? 'font-bold' : 'text-chocolate-600'}>{name}</span>
                  </>
                )}
              </NavLink>
            ))}
          </nav>
        )}

        <BranchBasketDrawer />
      </div>
    </NotificationProvider>
  );
};
