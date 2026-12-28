import React, { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { LayoutDashboard, Boxes, ClipboardList, Store, History, Settings, LogOut, Menu, X, Search } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { BrandLogo } from '@/components/BrandIllustration';
import { LiveDot, NotificationBell } from '@/components/NotificationBell';
import { useRealtime } from '@/hooks/useRealtime';

const NAV = [
  { name: 'Overview', path: '/admin/overview', icon: LayoutDashboard },
  { name: 'Orders', path: '/admin/orders', icon: ClipboardList },
  { name: 'Inventory', path: '/admin/inventory', icon: Boxes },
  { name: 'Branches', path: '/admin/branches', icon: Store },
  { name: 'Stock history', path: '/admin/history', icon: History },
  { name: 'Settings', path: '/admin/settings', icon: Settings },
];

export const AdminLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, logout, settings } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const { connected } = useRealtime(() => {});

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchTerm.trim();
    if (!q) return;
    // Order numbers and branch IDs live under Orders; anything else is a material
    const page = /ord|^ww|^\d+$/i.test(q) ? 'orders' : 'inventory';
    navigate(`/admin/${page}?search=${encodeURIComponent(q)}`);
    setSearchTerm('');
  };

  return (
    <div className="min-h-screen lg:pl-60">
      {menuOpen && <div className="fixed inset-0 bg-chocolate-900/55 z-40 lg:hidden" onClick={() => setMenuOpen(false)} />}

      <aside
        className={`fixed inset-y-0 left-0 z-50 w-60 bg-dark-chocolate text-vanilla-200 flex flex-col transition-[transform,visibility] duration-200 lg:translate-x-0 lg:visible ${
          menuOpen ? 'translate-x-0 visible' : '-translate-x-full invisible'
        }`}
      >
        <div className="h-[72px] px-5 flex items-center justify-between">
          <NavLink to="/admin/overview" className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-vanilla-100 p-1">
              <BrandLogo logoUrl={settings?.logo_url} className="w-full h-full" />
            </span>
            <span className="font-display font-bold text-lg text-white">Waffle HQ</span>
          </NavLink>
          <button type="button" onClick={() => setMenuOpen(false)} aria-label="Close menu" className="lg:hidden p-2 -mr-2">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav aria-label="Main" className="flex-1 px-3 py-3 space-y-1">
          {NAV.map(({ name, path, icon: Icon }) => (
            <NavLink
              key={path}
              to={path}
              onClick={() => setMenuOpen(false)}
              className={({ isActive }) =>
                `h-11 px-3 rounded-btn flex items-center gap-3 text-sm font-semibold transition-colors ${
                  isActive ? 'bg-waffle-yellow text-dark-chocolate' : 'hover:bg-white/10'
                }`
              }
            >
              <Icon className="w-5 h-5" />
              {name}
            </NavLink>
          ))}
        </nav>

        <div className="p-3 border-t border-white/10 flex items-center justify-between gap-2">
          <span className="px-3 text-sm font-semibold truncate">{user?.name}</span>
          <button type="button" onClick={logout} aria-label="Sign out" title="Sign out" className="w-11 h-11 rounded-btn flex items-center justify-center hover:bg-white/10">
            <LogOut className="w-5 h-5" />
          </button>
        </div>
      </aside>

      <header className="sticky top-0 z-30 h-[72px] bg-vanilla-100 border-b border-vanilla-300 px-4 sm:px-6 lg:px-8 flex items-center gap-3">
        <button type="button" onClick={() => setMenuOpen(true)} aria-label="Open menu" className="lg:hidden w-11 h-11 -ml-2 flex items-center justify-center">
          <Menu className="w-6 h-6" />
        </button>
        <form onSubmit={handleSearch} role="search" className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-chocolate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Find an order or ingredient"
            aria-label="Find an order or ingredient"
            className="field pl-10"
          />
        </form>
        <div className="ml-auto flex items-center gap-3">
          <LiveDot connected={connected} />
          <NotificationBell
            onOpen={(n) => {
              if (n.related_order_id) navigate(`/admin/orders?orderId=${n.related_order_id}`);
              else if (n.related_material_id) navigate(`/admin/inventory?addStockId=${n.related_material_id}`);
            }}
          />
        </div>
      </header>

      {!connected && (
        <div role="status" className="bg-strawberry-pink text-rose-950 text-sm font-semibold text-center py-2 px-4">
          Connection lost. Figures may be out of date until it&apos;s back.
        </div>
      )}
      <main className="px-4 sm:px-6 lg:px-8 py-6 lg:py-8 max-w-[1320px] mx-auto">{children}</main>
    </div>
  );
};
