import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Home, ShoppingBag, ClipboardList, User, ShoppingBasket, Bell, Wifi, WifiOff } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useBasket } from '@/context/BasketContext';
import { BrandLogo } from '@/components/BrandIllustration';
import { api } from '@/services/api';
import { HqNotification } from '@/types';
import { useRealtime } from '@/hooks/useRealtime';
import { BranchBasketDrawer } from './BranchBasketDrawer';

export const BranchLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, settings } = useAuth();
  const { totalDistinctCount, setDrawerOpen, isConnected } = useBasket();
  const navigate = useNavigate();
  const location = useLocation();

  const [notifications, setNotifications] = useState<HqNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  const loadNotifications = () => {
    api
      .hqGetNotifications()
      .then((res) => {
        setNotifications(res.notifications || []);
        setUnreadCount(res.unreadCount || 0);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadNotifications();
  }, [location.pathname]);

  useRealtime((evt) => {
    if (evt === 'notification:created' || evt === 'order:updated' || evt === 'focus:revalidate') {
      loadNotifications();
    }
  });

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const navItems = [
    { name: 'Home', path: '/branch/home', icon: Home },
    { name: 'Order Materials', path: '/branch/order-materials', icon: ShoppingBag },
    { name: 'My Orders', path: '/branch/orders', icon: ClipboardList },
    { name: 'Profile', path: '/branch/profile', icon: User },
  ];

  return (
    <div className="min-h-screen bg-vanilla-100 text-dark-chocolate flex flex-col">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 h-[68px] bg-milk-white/95 backdrop-blur-md border-b border-vanilla-300/80 px-4 lg:px-8 flex items-center justify-between gap-3">
        <div className="flex items-center space-x-3 min-w-0">
          <NavLink to="/branch/home" className="flex items-center space-x-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-vanilla-100 border border-vanilla-200 p-0.5 shrink-0">
              <BrandLogo logoUrl={settings?.logo_url} className="w-full h-full" />
            </div>
            <div className="min-w-0">
              <span className="font-display font-bold text-base text-dark-chocolate block leading-tight truncate">
                Waffle HQ
              </span>
              <span className="text-[11px] font-bold text-caramel-brown block truncate">
                {user?.branch_code} • {user?.branch_name}
              </span>
            </div>
          </NavLink>
        </div>

        {/* Desktop 4-item Navigation */}
        <nav className="hidden md:flex items-center space-x-1 bg-vanilla-100 p-1 rounded-[14px] border border-vanilla-300/70">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                className={({ isActive }) =>
                  `px-3.5 py-2 rounded-[10px] text-xs font-bold flex items-center space-x-1.5 transition-colors ${
                    isActive ? 'bg-waffle-yellow text-dark-chocolate shadow-sm' : 'text-chocolate-600 hover:text-dark-chocolate'
                  }`
                }
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.name}</span>
              </NavLink>
            );
          })}
        </nav>

        {/* Right Controls: Connection, Notifications, Persistent Basket */}
        <div className="flex items-center space-x-2 shrink-0" ref={notifRef}>
          <span
            className={`hidden sm:inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold ${
              isConnected ? 'bg-pistachio-green text-emerald-950' : 'bg-strawberry-pink text-rose-900'
            }`}
          >
            {isConnected ? <Wifi className="w-3 h-3 mr-1" /> : <WifiOff className="w-3 h-3 mr-1" />}
            {isConnected ? 'Live' : 'Offline'}
          </span>

          <div className="relative">
            <button
              onClick={() => setNotifOpen(!notifOpen)}
              aria-label="Branch notifications"
              className="relative w-10 h-10 rounded-[12px] bg-vanilla-100 hover:bg-vanilla-200 border border-vanilla-300 flex items-center justify-center text-chocolate-700"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-12 w-80 bg-milk-white rounded-2xl border border-vanilla-300 shadow-soft-lg p-3 z-50 space-y-2">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-bold text-dark-chocolate">Updates for {user?.branch_code}</span>
                  {unreadCount > 0 && (
                    <button
                      onClick={async () => {
                        await api.hqMarkAllNotificationsRead();
                        loadNotifications();
                      }}
                      className="text-[11px] font-bold text-caramel-brown hover:underline"
                    >
                      Mark all read
                    </button>
                  )}
                </div>
                <div className="max-h-72 overflow-y-auto space-y-1.5">
                  {notifications.length === 0 ? (
                    <p className="text-xs text-chocolate-400 text-center py-6">No updates yet.</p>
                  ) : (
                    notifications.map((n) => (
                      <button
                        key={n.id}
                        onClick={async () => {
                          await api.hqMarkNotificationRead(n.id);
                          setNotifOpen(false);
                          loadNotifications();
                          if (n.related_order_id) navigate(`/branch/orders/${n.related_order_id}`);
                        }}
                        className={`w-full text-left p-2.5 rounded-xl transition-colors ${
                          n.is_read ? 'bg-vanilla-100/50 text-chocolate-500' : 'bg-waffle-50 border border-waffle-200 text-dark-chocolate'
                        }`}
                      >
                        <p className="text-xs font-bold">{n.title}</p>
                        <p className="text-[11px] text-chocolate-500 mt-0.5">{n.message}</p>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Persistent Shopping Basket Button */}
          <button
            onClick={() => setDrawerOpen(true)}
            aria-label="Open order basket"
            className="relative px-3.5 py-2.5 rounded-[12px] bg-waffle-yellow hover:bg-honey-orange text-dark-chocolate font-extrabold text-xs flex items-center space-x-2 transition-colors shadow-sm"
          >
            <ShoppingBasket className="w-4 h-4" />
            <span className="hidden sm:inline">Basket</span>
            <span className="px-1.5 py-0.5 rounded-full bg-dark-chocolate text-waffle-yellow text-[10px] font-extrabold tabular-nums">
              {totalDistinctCount}
            </span>
          </button>
        </div>
      </header>

      {!isConnected && (
        <div className="bg-strawberry-pink text-rose-950 text-xs font-bold text-center py-2 px-4 border-b border-rose-200">
          Connection paused — reconnecting to live warehouse stock. Order confirmation is temporarily disabled.
        </div>
      )}

      <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 md:pb-8">{children}</main>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-milk-white/95 backdrop-blur-md border-t border-vanilla-300 px-2 py-1.5 flex items-center justify-around">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center px-3 py-1.5 rounded-xl text-[10px] font-bold min-w-[64px] ${
                  isActive ? 'bg-waffle-100 text-caramel-brown' : 'text-chocolate-500'
                }`
              }
            >
              <Icon className="w-4 h-4 mb-0.5" />
              <span>{item.name}</span>
            </NavLink>
          );
        })}
      </nav>

      <BranchBasketDrawer />
    </div>
  );
};
