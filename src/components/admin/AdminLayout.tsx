import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  LayoutDashboard,
  Boxes,
  ClipboardList,
  Store,
  History,
  Settings,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
  Bell,
  Plus,
  Search,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { BrandLogo } from '@/components/BrandIllustration';
import { api } from '@/services/api';
import { HqNotification } from '@/types';
import { useRealtime } from '@/hooks/useRealtime';

interface AdminLayoutProps {
  children: React.ReactNode;
  onQuickAddStock?: () => void;
}

export const AdminLayout: React.FC<AdminLayoutProps> = ({ children, onQuickAddStock }) => {
  const { user, logout, settings } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifications, setNotifications] = useState<HqNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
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

  const { connected } = useRealtime((evt) => {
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
    { name: 'Overview', path: '/admin/overview', icon: LayoutDashboard },
    { name: 'Inventory', path: '/admin/inventory', icon: Boxes },
    { name: 'Orders', path: '/admin/orders', icon: ClipboardList },
    { name: 'Branches', path: '/admin/branches', icon: Store },
    { name: 'Stock History', path: '/admin/history', icon: History },
    { name: 'Settings', path: '/admin/settings', icon: Settings },
  ];

  const todayFormatted = new Date().toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  const handleGlobalSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchTerm.trim()) return;
    if (searchTerm.toUpperCase().includes('ORD')) {
      navigate(`/admin/orders?search=${encodeURIComponent(searchTerm.trim())}`);
    } else {
      navigate(`/admin/inventory?search=${encodeURIComponent(searchTerm.trim())}`);
    }
  };

  return (
    <div className="min-h-screen bg-vanilla-100 text-dark-chocolate flex overflow-hidden">
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-chocolate-900/40 backdrop-blur-[2px] z-40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Minimal Admin Sidebar (Only 6 items) */}
      <aside
        className={`fixed top-0 left-0 bottom-0 z-50 bg-milk-white border-r border-vanilla-300/80 flex flex-col justify-between transition-all duration-200 lg:static lg:z-auto ${
          collapsed ? 'lg:w-[78px]' : 'lg:w-[248px]'
        } w-[256px] ${mobileOpen ? 'translate-x-0 shadow-soft-lg' : '-translate-x-full lg:translate-x-0'}`}
      >
        <div>
          <div className="h-[70px] px-4 flex items-center justify-between border-b border-vanilla-200">
            <NavLink to="/admin/overview" className="flex items-center space-x-2.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-vanilla-100 border border-vanilla-200 p-0.5 shrink-0">
                <BrandLogo logoUrl={settings?.logo_url} className="w-full h-full" />
              </div>
              {!collapsed && (
                <div className="min-w-0">
                  <span className="font-display font-bold text-base text-dark-chocolate block leading-tight truncate">
                    Waffle HQ
                  </span>
                  <span className="text-[11px] font-semibold text-caramel-brown block truncate">
                    Main Admin
                  </span>
                </div>
              )}
            </NavLink>

            <button
              onClick={() => setCollapsed(!collapsed)}
              className="hidden lg:flex w-7 h-7 rounded-lg items-center justify-center text-chocolate-400 hover:bg-vanilla-100"
              aria-label="Toggle sidebar"
            >
              {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>

            <button
              onClick={() => setMobileOpen(false)}
              className="lg:hidden p-1.5 rounded-lg text-chocolate-500 hover:bg-vanilla-100"
              aria-label="Close sidebar"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="p-3 space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  title={collapsed ? item.name : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `relative flex items-center ${
                      collapsed ? 'justify-center px-2' : 'px-3.5'
                    } py-2.5 rounded-[12px] text-[13.5px] font-bold transition-colors ${
                      isActive ? 'text-dark-chocolate' : 'text-chocolate-500 hover:text-dark-chocolate hover:bg-vanilla-100/80'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <motion.div
                          layoutId="adminActivePill"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-[12px] bg-waffle-yellow/90"
                        />
                      )}
                      <span className="relative z-10 flex items-center">
                        <Icon className={`w-[18px] h-[18px] shrink-0 ${collapsed ? '' : 'mr-3'}`} />
                        {!collapsed && <span>{item.name}</span>}
                      </span>
                    </>
                  )}
                </NavLink>
              );
            })}
          </nav>
        </div>

        <div className="p-3 border-t border-vanilla-200">
          <button
            onClick={logout}
            className={`w-full flex items-center ${
              collapsed ? 'justify-center px-2' : 'justify-between px-3'
            } py-2.5 rounded-[12px] text-xs font-bold text-chocolate-600 hover:bg-strawberry-pink/50 hover:text-rose-900 transition-colors`}
          >
            {!collapsed && (
              <span className="text-left truncate">
                <span className="block text-dark-chocolate">{user?.name || 'Main Admin'}</span>
                <span className="text-[10px] text-chocolate-400 font-normal">Logout</span>
              </span>
            )}
            <LogOut className="w-4 h-4 shrink-0" />
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden">
        <header className="h-[70px] bg-milk-white/95 backdrop-blur-md border-b border-vanilla-300/80 px-4 lg:px-7 flex items-center justify-between gap-3 shrink-0 z-30">
          <div className="flex items-center space-x-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-btn text-chocolate-700 hover:bg-vanilla-100"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center space-x-2">
                <h1 className="font-display font-bold text-lg sm:text-xl text-dark-chocolate truncate">
                  Hey, Admin!
                </h1>
                <span className="hidden md:inline-block px-2.5 py-0.5 rounded-full bg-vanilla-100 border border-vanilla-300 text-[11px] font-semibold text-chocolate-500">
                  {todayFormatted}
                </span>
              </div>
              <p className="text-xs text-chocolate-500 hidden sm:block truncate">
                Let&apos;s keep every cart stocked and ready.
              </p>
            </div>
          </div>

          <form onSubmit={handleGlobalSearch} className="hidden md:block flex-1 max-w-xs">
            <div className="relative">
              <Search className="w-4 h-4 text-chocolate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search ingredients or WW-ORD..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-[12px] bg-vanilla-100/70 border border-vanilla-300 focus:bg-milk-white focus:outline-none focus:ring-2 focus:ring-waffle-yellow"
              />
            </div>
          </form>

          <div className="flex items-center space-x-2 shrink-0" ref={notifRef}>
            <span
              className={`hidden sm:inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold ${
                connected ? 'bg-pistachio-green text-emerald-950' : 'bg-strawberry-pink text-rose-900'
              }`}
            >
              {connected ? <Wifi className="w-3 h-3 mr-1" /> : <WifiOff className="w-3 h-3 mr-1" />}
              {connected ? 'Live' : 'Reconnecting'}
            </span>

            <button
              onClick={() => (onQuickAddStock ? onQuickAddStock() : navigate('/admin/inventory'))}
              className="px-3.5 py-2 rounded-[12px] bg-waffle-yellow hover:bg-honey-orange text-dark-chocolate text-xs font-extrabold flex items-center space-x-1.5 transition-colors"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span className="hidden sm:inline">Add Stock</span>
            </button>

            <div className="relative">
              <button
                onClick={() => setNotifOpen(!notifOpen)}
                aria-label="Notifications"
                className="relative w-9 h-9 rounded-[12px] bg-vanilla-100 hover:bg-vanilla-200 border border-vanilla-300 flex items-center justify-center text-chocolate-700"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 top-11 w-80 bg-milk-white rounded-2xl border border-vanilla-300 shadow-soft-lg p-3 z-50 space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-xs font-bold text-dark-chocolate">Admin Notifications</span>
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
                      <p className="text-xs text-chocolate-400 text-center py-6">No notifications yet.</p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          onClick={async () => {
                            await api.hqMarkNotificationRead(n.id);
                            setNotifOpen(false);
                            loadNotifications();
                            if (n.related_order_id) navigate(`/admin/orders?orderId=${n.related_order_id}`);
                            else if (n.related_material_id) navigate('/admin/inventory');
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

            <div className="w-9 h-9 rounded-full bg-dark-chocolate text-waffle-yellow flex items-center justify-center font-bold text-xs">
              A
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-7">{children}</main>
      </div>
    </div>
  );
};
