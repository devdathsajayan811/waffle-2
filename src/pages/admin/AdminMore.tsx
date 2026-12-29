import React from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { initials } from '@/components/admin/AdminLayout';
import { Icon, IconName } from '@/components/Icon';
import { Button } from '@/components/ui/button';
import { PageTransition } from '@/components/MotionPrimitives';

const LINKS: Array<[IconName, string, string, string]> = [
  ['history', 'Stock history', 'Every change to warehouse stock', '/admin/history'],
  ['bell', 'Notifications', 'New orders and low stock', '/admin/notifications'],
  ['settings', 'Settings', 'Contact, GST, password and backups', '/admin/settings'],
];

/** The phone tab for everything that has no tab of its own. */
export const AdminMore: React.FC = () => {
  const { user, logout } = useAuth();
  return (
    <PageTransition className="space-y-4 max-w-lg">
      <h1 className="sr-only">More</h1>
      <section className="!mt-0 panel p-4 flex items-center gap-3.5">
        <span aria-hidden className="w-14 h-14 rounded-full bg-waffle-yellow font-bold text-lg flex items-center justify-center">{initials(user?.name)}</span>
        <div className="min-w-0">
          <p className="font-bold truncate">{user?.name}</p>
          <p className="text-sm text-chocolate-600">Central warehouse</p>
        </div>
      </section>
      <ul className="panel px-4 divide-y divide-vanilla-300">
        {LINKS.map(([icon, title, hint, to]) => (
          <li key={to}>
            <Link to={to} className="py-3.5 flex items-center gap-3.5">
              <span className="w-10 h-10 shrink-0 rounded-full bg-waffle-100 flex items-center justify-center"><Icon name={icon} /></span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-bold">{title}</span>
                <span className="block text-xs text-chocolate-600">{hint}</span>
              </span>
              <Icon name="arrow-right" className="w-[18px] h-[18px]" />
            </Link>
          </li>
        ))}
      </ul>
      <Button variant="outline" size="lg" className="w-full" onClick={logout}>Sign out</Button>
    </PageTransition>
  );
};
