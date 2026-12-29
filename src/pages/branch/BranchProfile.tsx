import React from 'react';
import { useAuth } from '@/context/AuthContext';
import { BrandIllustration } from '@/components/BrandIllustration';
import { DetailRows } from '@/components/shared';
import { Icon } from '@/components/Icon';
import { Button } from '@/components/ui/button';
import { PasswordForm } from '@/components/PasswordForm';
import { PageTransition } from '@/components/MotionPrimitives';
import { shortBranch } from '@/lib/format';
import { STATES } from '../../../shared/gst';

export const BranchProfile: React.FC = () => {
  const { user, settings, logout } = useAuth();
  const rows: Array<[string, React.ReactNode]> = [
    ['Contact person', user?.contact_person],
    ['Phone', user?.branch_phone],
    ['Email', user?.email],
    ['Username', user?.username],
  ];

  return (
    <PageTransition className="space-y-4 md:space-y-6">
      <div className="flex items-center gap-4 md:gap-6">
        <BrandIllustration name="food-cart" alt="" className="w-[68px] h-[68px] md:w-28 md:h-28 rounded-2xl md:rounded-[20px]" />
        <div className="flex-1 min-w-0">
          <h1 className="page-title">{shortBranch(user?.branch_name)}</h1>
          <p className="text-sm text-chocolate-600 mt-1">{user?.branch_code}, {user?.branch_location}</p>
        </div>
        <Button variant="outline" className="max-md:hidden" onClick={logout}><Icon name="logout" /> Sign out</Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-5">
        <section className="panel p-4 md:p-7">
          <h2 className="section-title">Branch details</h2>
          <DetailRows className="md:hidden mt-1" rows={rows.filter(([, v]) => v)} />
          <dl className="hidden md:grid grid-cols-2 gap-x-6 gap-y-4 mt-4">
            {rows.filter(([, v]) => v).map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-chocolate-600">{k}</dt>
                <dd className="text-sm font-semibold break-words">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm text-chocolate-600 mt-2 md:mt-5">Something wrong? Ask the warehouse to change it.</p>
        </section>
        <section className="panel p-4 md:p-7">
          <h2 className="section-title">Central warehouse</h2>
          <div className="mt-3 space-y-3 text-sm">
            {settings?.phone && <p><a className="font-semibold text-caramel-brown hover:underline inline-block py-2.5 -my-1.5" href={`tel:${settings.phone.replace(/\s/g, '')}`}>{settings.phone}</a></p>}
            {settings?.email && <p><a className="font-semibold text-caramel-brown hover:underline break-words inline-block py-2.5 -my-1.5" href={`mailto:${settings.email}`}>{settings.email}</a></p>}
            {settings?.address && <p className="text-chocolate-700">{settings.address}{settings.state_code && `, ${STATES[settings.state_code]}`}</p>}
            <p className="text-chocolate-600">Call or write if something is missing from a delivery.</p>
            {settings?.gstin && <p className="text-chocolate-700">GSTIN {settings.gstin}</p>}
          </div>
        </section>
      </div>
      <PasswordForm />
      <Button variant="outline" size="lg" className="md:hidden w-full" onClick={logout}><Icon name="logout" /> Sign out</Button>
    </PageTransition>
  );
};

export default BranchProfile;
