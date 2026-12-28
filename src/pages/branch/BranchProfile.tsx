import React from 'react';
import { LogOut } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { BrandIllustration } from '@/components/BrandIllustration';
import { Button } from '@/components/ui/button';
import { PasswordForm } from '@/components/PasswordForm';
import { PageTransition } from '@/components/MotionPrimitives';
import { shortBranch } from '@/lib/format';

export const BranchProfile: React.FC = () => {
  const { user, settings, logout } = useAuth();
  const rows: Array<[string, React.ReactNode]> = [
    ['Contact person', user?.contact_person],
    ['Phone', user?.branch_phone],
    ['Sign-in name', user?.username],
    ['Email', user?.email],
  ];

  return (
    <PageTransition className="space-y-6 max-w-4xl">
      <div className="flex items-center gap-5">
        <BrandIllustration name="food-cart" alt="" className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl" />
        <div className="flex-1 min-w-0">
          <h1 className="page-title">{shortBranch(user?.branch_name)}</h1>
          <p className="text-sm text-chocolate-600 mt-1">{user?.branch_code}, {user?.branch_location}</p>
        </div>
        <Button variant="outline" onClick={logout}><LogOut className="w-4 h-4" /> Sign out</Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <section className="panel p-6">
          <h2 className="section-title">Branch details</h2>
          <dl className="mt-3 space-y-3">
            {rows.filter(([, v]) => v).map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-chocolate-600">{k}</dt>
                <dd className="text-sm font-semibold break-words">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm text-chocolate-600 mt-4">Something wrong? Ask the warehouse to change it.</p>
        </section>
        <section className="panel p-6">
          <h2 className="section-title">Central warehouse</h2>
          <div className="mt-3 space-y-3 text-sm">
            {settings?.phone && <p><a className="font-semibold text-caramel-brown hover:underline" href={`tel:${settings.phone.replace(/\s/g, '')}`}>{settings.phone}</a></p>}
            {settings?.email && <p><a className="font-semibold text-caramel-brown hover:underline break-words" href={`mailto:${settings.email}`}>{settings.email}</a></p>}
            {settings?.address && <p className="text-chocolate-700">{settings.address}</p>}
          </div>
        </section>
      </div>
      <PasswordForm />
    </PageTransition>
  );
};

export default BranchProfile;
