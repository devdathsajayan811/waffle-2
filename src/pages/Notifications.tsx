import React from 'react';
import { SubPageHeader } from '@/components/shared';
import { NotificationList, useNotifications } from '@/components/NotificationBell';
import { PageTransition } from '@/components/MotionPrimitives';

export const Notifications: React.FC<{ home: string; homeLabel: string }> = ({ home, homeLabel }) => {
  const { unread, markAllRead } = useNotifications();
  return (
    <PageTransition className="max-w-2xl">
      <SubPageHeader title="Notifications" parent={{ to: home, label: homeLabel }} />
      {unread > 0 ? (
        <button type="button" onClick={markAllRead} className="h-11 text-sm font-bold text-caramel-brown hover:underline">Mark all read</button>
      ) : (
        <div className="h-3" />
      )}
      <div className="panel overflow-hidden"><NotificationList icons /></div>
    </PageTransition>
  );
};
