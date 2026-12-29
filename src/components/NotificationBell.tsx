import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import { HqNotification } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { useIsPhone } from '@/hooks/useMediaQuery';
import { useRealtime } from '@/hooks/useRealtime';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Icon, IconName } from './Icon';

interface NotificationState {
  items: HqNotification[] | null;
  unread: number;
  /** Marks it read and goes to the order or ingredient it is about */
  open: (n: HqNotification) => void;
  markAllRead: () => Promise<void>;
}
const NotificationContext = createContext<NotificationState | null>(null);

/** One list for the bell and the Notifications page, so the two never disagree. */
export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const navigate = useNavigate();
  const { isAdmin } = useAuth();
  const [items, setItems] = useState<HqNotification[] | null>(null);
  const [unread, setUnread] = useState(0);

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

  const open = (n: HqNotification) => {
    if (!n.is_read) api.hqMarkNotificationRead(n.id).then(load, () => {});
    if (n.related_order_id) navigate(isAdmin ? `/admin/orders?orderId=${n.related_order_id}` : `/branch/orders/${n.related_order_id}`);
    else if (n.related_material_id && isAdmin) navigate(`/admin/inventory?addStockId=${n.related_material_id}`);
  };
  const markAllRead = async () => {
    await api.hqMarkAllNotificationsRead().catch(() => {});
    await load();
  };

  return <NotificationContext.Provider value={{ items, unread, open, markAllRead }}>{children}</NotificationContext.Provider>;
};

export const useNotifications = () => {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error('useNotifications must be used within NotificationProvider');
  return ctx;
};

const iconFor = (n: HqNotification): IconName =>
  n.related_material_id ? 'inventory' : /dispatch|on the way/i.test(`${n.type} ${n.title}`) ? 'truck' : /deliver|approved/i.test(`${n.type} ${n.title}`) ? 'check' : 'orders';

export const NotificationList: React.FC<{ icons?: boolean; onOpened?: () => void }> = ({ icons, onOpened }) => {
  const { items, open } = useNotifications();
  if (!items?.length) return <p className="text-sm text-chocolate-600 text-center py-10">{items ? 'Nothing new.' : 'Loading…'}</p>;
  return (
    <ul className="divide-y divide-vanilla-300">
      {items.map((n) => (
        <li key={n.id}>
          <button
            type="button"
            onClick={() => {
              onOpened?.();
              open(n);
            }}
            className={cn('w-full text-left px-4 md:px-5 py-3.5 flex gap-3', n.is_read ? 'hover:bg-vanilla-100' : 'bg-waffle-100 hover:bg-waffle-200/70')}
          >
            {icons ? (
              <span className={cn('w-10 h-10 shrink-0 rounded-full flex items-center justify-center', n.is_read ? 'bg-vanilla-200' : 'bg-waffle-yellow')}>
                <Icon name={iconFor(n)} className="w-[18px] h-[18px]" />
              </span>
            ) : (
              <span aria-hidden className={cn('mt-1.5 w-2 h-2 rounded-full shrink-0', n.is_read ? 'bg-transparent' : 'bg-waffle-800')} />
            )}
            <span className="min-w-0">
              <span className="block text-sm font-bold">{n.title}{!n.is_read && <span className="sr-only"> (unread)</span>}</span>
              <span className="block text-sm text-chocolate-600">{n.message}</span>
              <span className="block text-xs text-chocolate-600 mt-0.5">{formatDateTime(n.created_at)}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
};

/** Opens a list under the bell; on phones it leads to the Notifications page instead. */
export const NotificationBell: React.FC<{ page: string; onDark?: boolean }> = ({ page, onDark }) => {
  const { unread, markAllRead } = useNotifications();
  const navigate = useNavigate();
  const isPhone = useIsPhone();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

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
        onClick={() => (isPhone ? navigate(page) : setOpen(!open))}
        aria-expanded={isPhone ? undefined : open}
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        className={cn(
          'relative w-11 h-11 rounded-full flex items-center justify-center transition-colors',
          onDark ? 'bg-chocolate-700 text-vanilla-100 hover:bg-chocolate-600' : 'bg-vanilla-200 text-dark-chocolate hover:bg-vanilla-300'
        )}
      >
        <Icon name="bell" />
        {unread > 0 && (
          <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-honey-orange text-dark-chocolate text-[11px] font-bold flex items-center justify-center tabular-nums">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open && !isPhone && (
        <div className="absolute right-0 top-[52px] w-[400px] bg-milk-white text-dark-chocolate rounded-[20px] border border-vanilla-300 shadow-soft-lg z-50 overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-vanilla-300">
            <span className="section-title">Notifications</span>
            {unread > 0 && <button type="button" onClick={markAllRead} className="text-sm font-bold text-caramel-brown hover:underline">Mark all read</button>}
          </div>
          <div className="max-h-[60vh] overflow-y-auto"><NotificationList onOpened={() => setOpen(false)} /></div>
        </div>
      )}
    </div>
  );
};

export const LiveDot: React.FC<{ connected: boolean; onDark?: boolean }> = ({ connected, onDark }) => (
  <span
    className={cn(
      'inline-flex items-center gap-2 text-sm font-semibold',
      onDark ? 'text-vanilla-200' : cn('h-8 px-3.5 rounded-full', connected ? 'bg-pistachio-green text-emerald-950' : 'bg-strawberry-pink text-rose-950')
    )}
    title={connected ? 'Stock and orders update by themselves' : 'Trying to reconnect'}
  >
    <span className={cn('w-2 h-2 rounded-full', connected ? 'bg-emerald-600' : 'bg-rose-600')} />
    {connected ? 'Live' : 'Offline'}
  </span>
);
