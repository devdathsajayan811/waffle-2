import React, { useEffect, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import { api } from '@/services/api';
import { HqNotification } from '@/types';
import { useRealtime } from '@/hooks/useRealtime';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';

export const NotificationBell: React.FC<{ onOpen: (n: HqNotification) => void; onDark?: boolean }> = ({
  onOpen,
  onDark,
}) => {
  const [items, setItems] = useState<HqNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const load = async () => {
    try {
      const res = await api.hqGetNotifications();
      setItems(res.notifications);
      setUnread(res.unreadCount);
    } catch {
      // The connection banner already covers this; the next sync will retry
    }
  };

  useEffect(() => {
    load();
  }, []);
  useRealtime((evt) => {
    if (evt === 'notification:created' || evt === 'focus:revalidate') load();
  });

  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const escape = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        className={cn(
          'relative w-11 h-11 rounded-btn flex items-center justify-center',
          onDark ? 'text-vanilla-100 hover:bg-white/10' : 'text-chocolate-700 hover:bg-vanilla-200'
        )}
      >
        <Bell className="w-5 h-5" />
        {unread > 0 && (
          <span className="absolute top-1 right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-700 text-white text-[11px] font-bold flex items-center justify-center tabular-nums">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed sm:absolute inset-x-3 top-[68px] sm:inset-x-auto sm:right-0 sm:top-12 sm:w-96 bg-milk-white rounded-2xl border border-vanilla-300 shadow-soft-lg z-50 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-vanilla-300">
            <span className="font-display font-bold">Notifications</span>
            {unread > 0 && (
              <button
                type="button"
                onClick={async () => {
                  await api.hqMarkAllNotificationsRead().catch(() => {});
                  load();
                }}
                className="text-sm font-semibold text-caramel-brown hover:underline"
              >
                Mark all read
              </button>
            )}
          </div>
          <div className="max-h-[60vh] sm:max-h-96 overflow-y-auto divide-y divide-vanilla-200">
            {items.length === 0 && <p className="text-sm text-chocolate-600 text-center py-10">Nothing new.</p>}
            {items.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpen(n);
                  if (!n.is_read) api.hqMarkNotificationRead(n.id).then(load, () => {});
                }}
                className={cn('w-full text-left px-4 py-3 flex gap-3 hover:bg-vanilla-100', !n.is_read && 'bg-waffle-50')}
              >
                <span className={cn('mt-1.5 w-2 h-2 rounded-full shrink-0', n.is_read ? 'bg-transparent' : 'bg-waffle-600')} />
                <span className="min-w-0">
                  <span className={cn('block text-sm', n.is_read ? 'font-medium text-chocolate-600' : 'font-bold')}>{n.title}</span>
                  <span className="block text-sm text-chocolate-600">{n.message}</span>
                  <span className="block text-xs text-chocolate-500 mt-0.5">{formatDateTime(n.created_at)}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export const LiveDot: React.FC<{ connected: boolean; onDark?: boolean }> = ({ connected, onDark }) => (
  <span
    className={cn('hidden sm:inline-flex items-center gap-2 text-sm', onDark ? 'text-vanilla-300' : 'text-chocolate-600')}
    title={connected ? 'Stock and orders update by themselves' : 'Trying to reconnect'}
  >
    <span className={cn('w-2 h-2 rounded-full', connected ? 'bg-emerald-600' : 'bg-rose-600')} />
    {connected ? 'Live' : 'Offline'}
  </span>
);
