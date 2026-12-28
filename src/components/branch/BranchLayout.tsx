import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { Home, ShoppingBag, ClipboardList, User, ShoppingBasket } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useBasket } from '@/context/BasketContext';
import { BrandLogo } from '@/components/BrandIllustration';
import { LiveDot, NotificationBell } from '@/components/NotificationBell';
import { shortBranch } from '@/lib/format';
import { BranchBasketDrawer } from './BranchBasketDrawer';

const NAV = [
  { name: 'Home', path: '/branch/home', icon: Home },
  { name: 'Order', path: '/branch/order-materials', icon: ShoppingBag },
  { name: 'My orders', path: '/branch/orders', icon: ClipboardList },
  { name: 'Profile', path: '/branch/profile', icon: User },
];

export const BranchLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, settings } = useAuth();
  const { totalDistinctCount, setDrawerOpen, isConnected } = useBasket();
  const navigate = useNavigate();

  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-30 bg-dark-chocolate text-vanilla-100">
        <div className="h-[68px] max-w-[1240px] mx-auto px-4 sm:px-6 flex items-center gap-4">
          <NavLink to="/branch/home" className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-vanilla-100 p-1 shrink-0">
              <BrandLogo logoUrl={settings?.logo_url} className="w-full h-full" />
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block font-display font-bold text-lg text-white truncate">{shortBranch(user?.branch_name)}</span>
              <span className="block text-xs text-vanilla-400">{user?.branch_code}</span>
            </span>
          </NavLink>

          <nav aria-label="Main" className="hidden md:flex gap-1 mx-auto">
            {NAV.map(({ name, path }) => (
              <NavLink
                key={path}
                to={path}
                className={({ isActive }) =>
                  `h-10 px-4 rounded-full flex items-center text-sm font-semibold transition-colors ${
                    isActive ? 'bg-waffle-yellow text-dark-chocolate' : 'text-vanilla-200 hover:bg-white/10'
                  }`
                }
              >
                {name}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto md:ml-0 flex items-center gap-1.5 shrink-0">
            <div className="hidden lg:block mr-2"><LiveDot connected={isConnected} onDark /></div>
            <div className="text-dark-chocolate">
              <NotificationBell onDark onOpen={(n) => n.related_order_id && navigate(`/branch/orders/${n.related_order_id}`)} />
            </div>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label={`Basket, ${totalDistinctCount} ${totalDistinctCount === 1 ? 'item' : 'items'}`}
              className="h-11 px-3.5 rounded-btn bg-waffle-yellow hover:bg-honey-orange text-dark-chocolate font-bold text-sm flex items-center gap-2 transition-colors"
            >
              <ShoppingBasket className="w-5 h-5" />
              <span className="hidden sm:inline">Basket</span>
              {totalDistinctCount > 0 && (
                <span className="min-w-[22px] h-[22px] px-1.5 rounded-full bg-dark-chocolate text-waffle-yellow text-xs flex items-center justify-center tabular-nums">
                  {totalDistinctCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {!isConnected && (
        <div role="status" className="bg-strawberry-pink text-rose-950 text-sm font-semibold text-center py-2 px-4">
          Connection lost. You can place orders again once it&apos;s back.
        </div>
      )}

      <main className="flex-1 w-full max-w-[1240px] mx-auto px-4 sm:px-6 py-6 sm:py-8 pb-28 md:pb-12">{children}</main>

      <nav aria-label="Main" className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-milk-white border-t border-vanilla-300 grid grid-cols-4 pb-[env(safe-area-inset-bottom)]">
        {NAV.map(({ name, path, icon: Icon }) => (
          <NavLink
            key={path}
            to={path}
            className={({ isActive }) =>
              `h-16 flex flex-col items-center justify-center gap-1 text-xs font-semibold border-t-[3px] ${
                isActive ? 'border-waffle-600 text-dark-chocolate' : 'border-transparent text-chocolate-500'
              }`
            }
          >
            <Icon className="w-5 h-5" />
            {name}
          </NavLink>
        ))}
      </nav>

      <BranchBasketDrawer />
    </div>
  );
};
