import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, Check, CheckCircle2, Minus, Plus, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatDateTime, formatQty } from '@/lib/format';
import { HqMaterial, HqOrder, HqOrderItem } from '@/types';
import { BrandIllustration } from './BrandIllustration';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Modal } from './Modal';
import { ORDER_FLOW, OrderStatus, roundQty } from '../../shared/rules';

export const PageHeader: React.FC<{ title: string; description?: React.ReactNode; children?: React.ReactNode }> = ({
  title,
  description,
  children,
}) => (
  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
    <div>
      <h1 className="page-title">{title}</h1>
      {description && <p className="text-sm text-chocolate-600 mt-1 max-w-[60ch]">{description}</p>}
    </div>
    {children && <div className="flex flex-wrap items-center gap-2 shrink-0">{children}</div>}
  </div>
);

export const EmptyState: React.FC<{ image?: string; title: string; hint?: string; children?: React.ReactNode }> = ({
  image = 'empty-history',
  title,
  hint,
  children,
}) => (
  <div className="py-12 px-6 text-center flex flex-col items-center">
    <BrandIllustration name={image} alt="" className="w-24 h-24 mb-4" />
    <p className="section-title">{title}</p>
    {hint && <p className="text-sm text-chocolate-600 mt-1 max-w-sm">{hint}</p>}
    {children && <div className="mt-5">{children}</div>}
  </div>
);

export const Notice: React.FC<{ tone?: 'error' | 'warning' | 'success'; children: React.ReactNode }> = ({
  tone = 'error',
  children,
}) => {
  const tones = {
    error: 'bg-strawberry-pink text-rose-950',
    warning: 'bg-waffle-200 text-waffle-900',
    success: 'bg-pistachio-green text-emerald-950',
  };
  const Icon = tone === 'success' ? CheckCircle2 : AlertCircle;
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cn('p-3.5 rounded-btn text-sm font-medium flex gap-2.5', tones[tone])}>
      <Icon className="w-5 h-5 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
};

export const LoadError: React.FC<{ message: string; onRetry: () => void }> = ({ message, onRetry }) => (
  <Notice>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span>{message}</span>
      <button type="button" onClick={onRetry} className="underline font-bold">
        Try again
      </button>
    </div>
  </Notice>
);

export const SearchInput: React.FC<{ value: string; onChange: (v: string) => void; placeholder: string; className?: string }> = ({
  value,
  onChange,
  placeholder,
  className,
}) => (
  <div className={cn('relative', className)}>
    <Search className="w-4 h-4 text-chocolate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
    <input
      type="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={placeholder}
      className="field pl-10"
    />
  </div>
);

export function FilterTabs<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: Array<{ value: T; label: string; count?: number }>;
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex gap-1.5 overflow-x-auto no-scrollbar -mx-1 px-1 py-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'h-10 px-4 rounded-full text-sm font-semibold whitespace-nowrap transition-colors',
            value === o.value ? 'bg-dark-chocolate text-vanilla-100' : 'text-chocolate-600 hover:bg-vanilla-300/60'
          )}
        >
          {o.label}
          {o.count !== undefined && <span className="ml-1.5 tabular-nums opacity-75">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- Stock

export const StockBadge: React.FC<{ material: HqMaterial }> = ({ material: m }) =>
  !m.is_active ? (
    <Badge>Archived</Badge>
  ) : (
    <Badge tone={m.stock_status === 'Available' ? 'green' : m.stock_status === 'Low Stock' ? 'orange' : 'red'}>
      {m.stock_status === 'Available' ? 'In stock' : m.stock_status === 'Low Stock' ? 'Low stock' : 'Out of stock'}
    </Badge>
  );

/** What is on the shelf: free to order (solid), promised to open orders (hatched), and the low-stock mark. */
export const StockMeter: React.FC<{ material: HqMaterial; className?: string }> = ({ material: m, className }) => {
  const physical = m.physical_quantity ?? m.available_quantity;
  const scale = Math.max(physical, m.low_stock_threshold * 2, 1);
  const pct = (n: number) => `${Math.min(100, (n / scale) * 100)}%`;
  const label = `${formatQty(m.available_quantity, m.unit)} available, ${formatQty(m.reserved_quantity || 0, m.unit)} reserved, low-stock mark at ${formatQty(m.low_stock_threshold, m.unit)}`;
  return (
    <div role="img" aria-label={label} title={label} className={cn('relative h-3 rounded-[4px] bg-vanilla-300 overflow-hidden', className)}>
      <div className="absolute inset-0 flex">
        <div
          className={m.stock_status === 'Available' ? 'bg-emerald-600' : 'bg-honey-orange'}
          style={{ width: pct(m.available_quantity) }}
        />
        <div className="hatch" style={{ width: pct(m.reserved_quantity || 0) }} />
      </div>
      {m.low_stock_threshold > 0 && (
        <div className="absolute inset-y-0 w-0.5 bg-dark-chocolate" style={{ left: pct(m.low_stock_threshold) }} />
      )}
    </div>
  );
};

export const StockLegend: React.FC = () => (
  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-chocolate-600">
    <span className="flex items-center gap-1.5"><i className="w-3 h-3 rounded-[3px] bg-emerald-600" />Available</span>
    <span className="flex items-center gap-1.5"><i className="w-3 h-3 rounded-[3px] hatch" />Reserved for orders</span>
    <span className="flex items-center gap-1.5"><i className="w-0.5 h-3 bg-dark-chocolate" />Low-stock mark</span>
  </div>
);

/** Minus / type / plus. Typed amounts snap down to a whole order step and to what stock allows. */
export const QuantityStepper: React.FC<{
  value: number;
  step: number;
  max: number;
  name: string;
  unit: string;
  onChange: (qty: number) => void;
}> = ({ value, step, max, name, unit, onChange }) => {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const n = Number(draft);
    setDraft(null);
    if (!draft.trim() || !Number.isFinite(n) || n < 0) return;
    onChange(Math.min(max, roundQty(Math.floor(n / step + 1e-6) * step)));
  };
  const btn = 'w-11 h-11 shrink-0 flex items-center justify-center hover:bg-honey-orange disabled:opacity-40 disabled:pointer-events-none';
  return (
    <div className="flex items-center h-11 rounded-btn bg-waffle-yellow text-dark-chocolate overflow-hidden">
      <button type="button" aria-label={`Less ${name}`} className={btn} onClick={() => onChange(roundQty(value - step))}>
        <Minus className="w-4 h-4" />
      </button>
      <input
        inputMode="decimal"
        aria-label={`${name} quantity in ${unit.toLowerCase()}`}
        value={draft ?? String(value)}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        className="flex-1 min-w-0 w-12 h-8 bg-milk-white rounded-md text-center text-sm font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-waffle-700"
      />
      <button
        type="button"
        aria-label={`More ${name}`}
        className={btn}
        disabled={roundQty(value + step) > max}
        onClick={() => onChange(roundQty(value + step))}
      >
        <Plus className="w-4 h-4" />
      </button>
    </div>
  );
};

// ---------------------------------------------------------------- Orders

const STATUS_LABEL: Record<string, string> = { 'Order Placed': 'Placed', Preparing: 'Packing', Dispatched: 'On the way' };
/** What a status is called on screen, everywhere. */
export const statusLabel = (status: string) => STATUS_LABEL[status] || status;

export const StatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const tone =
    status === 'Delivered' ? 'green' : status === 'Dispatched' ? 'blue' : status === 'Cancelled' || status === 'Rejected' ? 'red' : 'orange';
  return <Badge tone={tone}>{status === 'Order Placed' ? 'New' : statusLabel(status)}</Badge>;
};

export const summarizeItems = (items: HqOrderItem[]) =>
  items.map((i) => `${i.material_name_snapshot} ${formatQty(i.quantity, i.unit_snapshot)}`).join(', ');

const STEP_TIME: Record<string, keyof HqOrder> = {
  'Order Placed': 'created_at',
  Approved: 'approved_at',
  Preparing: 'preparing_at',
  Dispatched: 'dispatched_at',
  Delivered: 'delivered_at',
};

/** The five stages an order passes through, with the time each one really happened. */
export const OrderProgress: React.FC<{ order: HqOrder; compact?: boolean }> = ({ order, compact }) => {
  const current = ORDER_FLOW.indexOf(order.status as OrderStatus);
  if (current < 0) return null;

  if (compact) {
    return (
      <div className="flex gap-1 w-full" role="img" aria-label={`Step ${current + 1} of 5: ${statusLabel(order.status)}`}>
        {ORDER_FLOW.map((s, i) => (
          <span key={s} className={cn('h-1.5 flex-1 rounded-full', i <= current ? 'bg-waffle-600' : 'bg-vanilla-300')} />
        ))}
      </div>
    );
  }

  return (
    <ol className="flex flex-col sm:flex-row gap-0">
      {ORDER_FLOW.map((s, i) => {
        const done = i <= current;
        const time = order[STEP_TIME[s]] as string | null | undefined;
        return (
          <li
            key={s}
            aria-current={i === current ? 'step' : undefined}
            className="relative flex sm:flex-col gap-3 sm:gap-2 flex-1 pb-5 last:pb-0 sm:pb-0"
          >
            {i < 4 && (
              <span
                aria-hidden
                className={cn(
                  'absolute left-[13px] top-7 bottom-0 w-0.5 sm:left-7 sm:right-0 sm:top-[13px] sm:bottom-auto sm:w-auto sm:h-0.5',
                  i < current ? 'bg-waffle-600' : 'bg-vanilla-300'
                )}
              />
            )}
            <span
              className={cn(
                'relative w-7 h-7 shrink-0 rounded-lg flex items-center justify-center text-xs font-bold',
                i === current && order.status !== 'Delivered'
                  ? 'bg-waffle-yellow text-dark-chocolate ring-2 ring-waffle-600'
                  : done
                  ? 'bg-waffle-600 text-white'
                  : 'bg-vanilla-200 text-chocolate-500'
              )}
            >
              {done && (i < current || order.status === 'Delivered') ? <Check className="w-4 h-4 stroke-[3]" /> : i + 1}
            </span>
            <span className="sm:pr-2">
              <span className={cn('block text-sm font-semibold', done ? 'text-dark-chocolate' : 'text-chocolate-500')}>
                {statusLabel(s)}
              </span>
              {time && <span className="block text-xs text-chocolate-600">{formatDateTime(time)}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
};

export const OrderItemList: React.FC<{ items: HqOrderItem[] }> = ({ items }) => (
  <ul className="divide-y divide-vanilla-300">
    {items.map((i) => (
      <li key={i.id} className="py-2.5 flex items-center gap-3">
        <BrandIllustration name={i.image_path_snapshot} alt="" className="w-10 h-10 rounded-lg" />
        <span className="flex-1 min-w-0 text-sm font-semibold">{i.material_name_snapshot}</span>
        <span className="text-sm font-bold tabular-nums whitespace-nowrap">{formatQty(i.quantity, i.unit_snapshot)}</span>
      </li>
    ))}
  </ul>
);

// ---------------------------------------------------------------- Feedback

interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  /** Ask for a written reason; the confirm button stays off until there is one */
  reasonLabel?: string;
}
interface Feedback {
  toast: (message: string, tone?: 'success' | 'error') => void;
  /** Resolves to null if dismissed, otherwise the reason ('' when none was asked for) */
  confirm: (options: ConfirmOptions) => Promise<string | null>;
}
const FeedbackContext = createContext<Feedback | null>(null);

export const FeedbackProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [message, setMessage] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);
  const [dialog, setDialog] = useState<(ConfirmOptions & { resolve: (v: string | null) => void }) | null>(null);
  const [reason, setReason] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const toast = useCallback((text: string, tone: 'success' | 'error' = 'success') => {
    clearTimeout(timer.current);
    setMessage({ text, tone });
    timer.current = setTimeout(() => setMessage(null), tone === 'error' ? 7000 : 4000);
  }, []);
  const confirm = useCallback((options: ConfirmOptions) => {
    setReason('');
    return new Promise<string | null>((resolve) => setDialog({ ...options, resolve }));
  }, []);
  const close = (value: string | null) => {
    dialog?.resolve(value);
    setDialog(null);
  };

  return (
    <FeedbackContext.Provider value={{ toast, confirm }}>
      {children}
      <Modal isOpen={!!dialog} onClose={() => close(null)} title={dialog?.title || ''} maxWidth="sm">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            close(reason.trim());
          }}
          className="space-y-4"
        >
          <p className="text-sm text-chocolate-700 leading-relaxed">{dialog?.message}</p>
          {dialog?.reasonLabel && (
            <div>
              <label htmlFor="confirm-reason" className="label">{dialog.reasonLabel}</label>
              <textarea id="confirm-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} className="field" />
            </div>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={() => close(null)}>Go back</Button>
            <Button type="submit" variant={dialog?.danger ? 'danger' : 'primary'} disabled={!!dialog?.reasonLabel && !reason.trim()}>
              {dialog?.confirmLabel}
            </Button>
          </div>
        </form>
      </Modal>
      {createPortal(
        <div aria-live="polite" className="fixed bottom-20 md:bottom-6 inset-x-4 z-[70] flex justify-center pointer-events-none">
          {message && (
            <div
              className={cn(
                'pointer-events-auto max-w-md px-4 py-3 rounded-btn shadow-soft-lg text-sm font-semibold flex items-center gap-2.5',
                message.tone === 'error' ? 'bg-rose-800 text-white' : 'bg-dark-chocolate text-vanilla-100'
              )}
            >
              {message.tone === 'error' ? <AlertCircle className="w-5 h-5 shrink-0" /> : <CheckCircle2 className="w-5 h-5 shrink-0 text-waffle-yellow" />}
              {message.text}
            </div>
          )}
        </div>,
        document.body
      )}
    </FeedbackContext.Provider>
  );
};

export const useFeedback = () => {
  const ctx = useContext(FeedbackContext);
  if (!ctx) throw new Error('useFeedback must be used within FeedbackProvider');
  return ctx;
};
