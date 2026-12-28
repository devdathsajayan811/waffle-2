import { useState } from 'react';
import { api } from '@/services/api';
import { HqOrder } from '@/types';
import { useFeedback } from '@/components/shared';
import { shortBranch } from '@/lib/format';
import { OrderStatus } from '../../shared/rules';

/** The one thing the warehouse should do next with an order. */
export const NEXT_ACTION: Partial<Record<OrderStatus, { to: OrderStatus; label: string; done: string }>> = {
  'Order Placed': { to: 'Approved', label: 'Approve', done: 'approved' },
  Approved: { to: 'Preparing', label: 'Start packing', done: 'is being packed' },
  Preparing: { to: 'Dispatched', label: 'Dispatch', done: 'dispatched. Warehouse stock updated' },
  Dispatched: { to: 'Delivered', label: 'Mark delivered', done: 'marked delivered' },
};

export function useOrderActions(onChanged: (order: HqOrder) => void) {
  const { toast, confirm } = useFeedback();
  const [busyId, setBusyId] = useState<number | null>(null);

  const change = async (order: HqOrder, status: OrderStatus, done: string, notes?: string) => {
    setBusyId(order.id);
    try {
      const updated = await api.hqUpdateOrderStatus(order.id, status, notes);
      toast(`${order.order_number} ${done}.`);
      onChanged(updated);
    } catch (err: any) {
      toast(err.message, 'error');
      // Someone else may have moved it on already: show its real state
      api.hqGetOrder(order.id).then(onChanged, () => {});
    } finally {
      setBusyId(null);
    }
  };

  const advance = async (order: HqOrder, notes?: string) => {
    const next = NEXT_ACTION[order.status];
    if (!next) return;
    const branch = shortBranch(order.branch_name);
    if (next.to === 'Dispatched') {
      const ok = await confirm({
        title: `Dispatch ${order.order_number}?`,
        message: `This takes the items out of warehouse stock and tells ${branch} they're on the way. It can't be undone.`,
        confirmLabel: 'Dispatch order',
      });
      if (ok === null) return;
    }
    if (next.to === 'Delivered') {
      const ok = await confirm({
        title: `Mark ${order.order_number} delivered?`,
        message: `${branch} normally confirms this themselves. Do it for them only if you know the order has arrived.`,
        confirmLabel: 'Mark delivered',
      });
      if (ok === null) return;
    }
    await change(order, next.to, next.done, notes);
  };

  const reject = async (order: HqOrder) => {
    const reason = await confirm({
      title: `Reject ${order.order_number}?`,
      message: 'Its reserved stock goes back to being available for everyone.',
      reasonLabel: `Reason (${shortBranch(order.branch_name)} will see this)`,
      confirmLabel: 'Reject order',
      danger: true,
    });
    if (reason !== null) await change(order, 'Rejected', 'rejected', reason);
  };

  const cancel = async (order: HqOrder) => {
    const ok = await confirm({
      title: `Cancel ${order.order_number}?`,
      message: "The warehouse will stop working on it. You'd need to place a new order if you change your mind.",
      confirmLabel: 'Cancel order',
      danger: true,
    });
    if (ok !== null) await change(order, 'Cancelled', 'cancelled');
  };

  const confirmReceipt = (order: HqOrder) => change(order, 'Delivered', 'received. Thanks for confirming');

  return { busyId, advance, reject, cancel, confirmReceipt };
}
