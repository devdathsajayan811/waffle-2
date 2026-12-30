import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useGoBack } from '@/hooks/useGoBack';
import { formatDateTime, formatMoney, formatPrice, formatQty } from '@/lib/format';
import { HqMaterial, HqOrder, HqOrderItem, OrderAmounts } from '@/types';
import { BrandIllustration } from './BrandIllustration';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { TextField } from './ui/field';
import { Icon } from './Icon';
import { Modal, ModalActions } from './Modal';
import { ORDER_FLOW, OrderStatus, roundQty } from '../../shared/rules';

export const PageHeader: React.FC<{ title: string; description?: React.ReactNode; children?: React.ReactNode }> = ({
  title,
  description,
  children,
}) => (
  <div className="flex items-center md:items-end justify-between gap-3 md:gap-4">
    <div className="min-w-0">
      <h1 className="page-title">{title}</h1>
      {description && <p className="hidden md:block text-sm text-chocolate-600 mt-1 max-w-[60ch]">{description}</p>}
    </div>
    {children && <div className="flex flex-wrap items-center justify-end gap-2 md:gap-3 shrink-0">{children}</div>}
  </div>
);

/**
 * Heading for a screen you reach from another one. On phones it takes the place of the app bar, and its arrow
 * returns to whichever screen you came from; on larger screens a named link leads to the parent page.
 */
export const SubPageHeader: React.FC<{ title: string; description?: React.ReactNode; parent: { to: string; label: string }; hideParent?: boolean; children?: React.ReactNode }> = ({
  title,
  description,
  parent,
  hideParent,
  children,
}) => {
  const goBack = useGoBack(parent.to);
  return (
    <div>
      {!hideParent && (
        <Link to={parent.to} className="hidden md:inline-flex items-center gap-2 mb-4 text-sm font-semibold text-chocolate-700 hover:text-dark-chocolate">
        <Icon name="arrow-left" className="w-4 h-4" /> {parent.label}
        </Link>
      )}
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <button type="button" onClick={goBack} aria-label="Go back" className="md:hidden w-11 h-11 -ml-1 shrink-0 rounded-full flex items-center justify-center hover:bg-vanilla-200">
              <Icon name="arrow-left" />
            </button>
            <h1 className="font-display font-bold text-xl md:text-[32px] leading-tight">{title}</h1>
          </div>
          {description && <p className="text-sm text-chocolate-600 mt-2 md:mt-1">{description}</p>}
        </div>
        {children && <div className="hidden md:flex items-center gap-3 shrink-0">{children}</div>}
      </div>
    </div>
  );
};

/** The main button of a phone screen, fixed to its bottom edge. Leave room for it with `pb-28`. */
export const PhoneActionBar: React.FC<{ children: React.ReactNode }> = ({ children }) =>
  createPortal(
    <div className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-milk-white border-t border-vanilla-300 px-4 pt-3.5 pb-[calc(14px+env(safe-area-inset-bottom))]">{children}</div>,
    document.body
  );

/** What is unsaved, with the buttons that settle it: a dark bar on larger screens, a white one on phones. */
export const ChangeBar: React.FC<{ title: string; hint?: string; children: React.ReactNode }> = ({ title, hint, children }) => (
  <div className="fixed md:sticky bottom-0 md:bottom-4 inset-x-0 z-30 bg-milk-white md:bg-dark-chocolate text-dark-chocolate md:text-vanilla-100 border-t border-vanilla-300 md:border-0 md:rounded-[20px] md:shadow-soft-lg px-4 md:px-6 pt-3 md:py-3 pb-[calc(14px+env(safe-area-inset-bottom))] flex flex-col md:flex-row md:items-center gap-3">
    <div className="flex-1 min-w-0" role="status">
      <p className="text-sm font-bold">{title}</p>
      {hint && <p className="text-xs md:text-sm text-chocolate-600 md:text-vanilla-300 truncate">{hint}</p>}
    </div>
    <div className="flex gap-2 max-md:[&>button]:h-[52px] max-md:[&>button:last-child]:flex-1">{children}</div>
  </div>
);

/** Name on one side, value on the other. */
export const DetailRows: React.FC<{ rows: Array<[string, React.ReactNode]>; className?: string }> = ({ rows, className }) => (
  <dl className={cn('text-sm', className)}>
    {rows.map(([k, v]) => (
      <div key={k} className="flex justify-between gap-4 py-2.5 border-b border-vanilla-300 last:border-0">
        <dt className="text-chocolate-600 shrink-0">{k}</dt>
        <dd className="font-semibold text-right min-w-0 break-words">{v}</dd>
      </div>
    ))}
  </dl>
);

export const EmptyState: React.FC<{ image?: string | null; title: string; hint?: string; children?: React.ReactNode }> = ({
  image = null,
  title,
  hint,
  children,
}) => (
  <div className="py-12 px-6 text-center flex flex-col items-center">
    {image && <BrandIllustration name={image} alt="" className="w-28 h-28 mb-4 rounded-[20px]" />}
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
    <div role={tone === 'error' ? 'alert' : 'status'} className={cn('p-3.5 rounded-[14px] text-sm font-medium flex gap-2.5', tones[tone])}>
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
    <Icon name="search" className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
    <input
      type="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={placeholder}
      className="field h-12 pl-12"
    />
  </div>
);

export function FilterTabs<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: Array<{ value: T; label: string; count?: number }>;
  value: T;
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn('flex gap-2 md:gap-7 overflow-x-auto no-scrollbar -mx-4 px-4 md:mx-0 md:px-0 md:border-b border-vanilla-300', className)}
    >
      {options.map((o) => {
        const active = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(o.value)}
            className={cn(
              // Chips on phones, underlined tabs on larger screens
              'h-11 md:h-12 px-4 md:px-0 shrink-0 rounded-full md:rounded-none border md:border-0 md:border-b-[3px] text-sm font-semibold whitespace-nowrap flex items-center gap-1 md:gap-2 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-waffle-700',
              active
                ? 'bg-dark-chocolate md:bg-transparent border-dark-chocolate md:border-waffle-600 text-vanilla-100 md:text-dark-chocolate md:font-bold'
                : 'bg-milk-white md:bg-transparent border-vanilla-300 md:border-transparent md:text-chocolate-600 md:hover:text-dark-chocolate'
            )}
          >
            {o.label}
            {o.count !== undefined && (
              <span className={cn('tabular-nums md:min-w-[25px] md:px-2 md:py-0.5 md:rounded-full md:text-xs md:text-center', active ? 'md:bg-waffle-yellow' : 'md:bg-vanilla-200')}>
                {o.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- Stock

export const StockBadge: React.FC<{ material: HqMaterial }> = ({ material: m }) =>
  !m.is_active ? (
    <Badge>Archived</Badge>
  ) : (
    <Badge tone={m.stock_status === 'Available' ? 'green' : m.stock_status === 'Low Stock' ? 'orange' : 'red'}>
      {m.stock_status === 'Available' ? 'In stock' : m.stock_status === 'Low Stock' ? 'Running low' : 'Out of stock'}
    </Badge>
  );

/** What is on the shelf: free to order (solid), promised to open orders (hatched), and the low-stock mark. */
export const StockMeter: React.FC<{ material: HqMaterial; className?: string }> = ({ material: m, className }) => {
  const physical = m.physical_quantity ?? m.available_quantity;
  const scale = Math.max(physical, m.low_stock_threshold * 2, 1);
  const pct = (n: number) => `${Math.min(100, (n / scale) * 100)}%`;
  const label = `${formatQty(m.available_quantity, m.unit)} available, ${formatQty(m.reserved_quantity || 0, m.unit)} reserved, low-stock mark at ${formatQty(m.low_stock_threshold, m.unit)}`;
  return (
    <div role="img" aria-label={label} title={label} className={cn('relative h-2 rounded-[3px] bg-vanilla-300 overflow-hidden', className)}>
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

/** "35 kg available" with the figure set large. */
export const AvailableNow: React.FC<{ material: HqMaterial; className?: string }> = ({ material: m, className }) => {
  const [amount, ...unit] = formatQty(m.available_quantity, m.unit).split(' ');
  return (
    <p className={cn('text-sm text-chocolate-600', className)}>
      <b className={cn('font-display text-[28px] leading-none mr-1.5 tabular-nums', m.available_quantity <= 0 ? 'text-rose-900' : 'text-dark-chocolate')}>{amount}</b>
      {unit.join(' ')} available
    </p>
  );
};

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
  const btn = 'group w-11 h-11 shrink-0 p-1 disabled:opacity-40 disabled:pointer-events-none';
  const disc = 'w-9 h-9 rounded-full flex items-center justify-center transition-colors';
  return (
    <div className="inline-flex items-center h-11 rounded-full bg-vanilla-200 text-dark-chocolate">
      <button type="button" aria-label={`Less ${name}`} className={btn} onClick={() => onChange(roundQty(value - step))}>
        <span className={cn(disc, 'bg-milk-white group-hover:bg-vanilla-100')}><Icon name="minus" className="w-[18px] h-[18px]" /></span>
      </button>
      <input
        inputMode="decimal"
        aria-label={`${name} quantity in ${unit.toLowerCase()}`}
        value={draft ?? String(value)}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        className="w-10 md:w-12 h-9 bg-transparent rounded-lg text-center text-base md:text-sm font-bold tabular-nums focus:outline-none focus:bg-milk-white focus:ring-2 focus:ring-waffle-600"
      />
      <button
        type="button"
        aria-label={`More ${name}`}
        className={btn}
        disabled={roundQty(value + step) > max}
        onClick={() => onChange(roundQty(value + step))}
      >
        <span className={cn(disc, 'bg-waffle-yellow group-hover:bg-honey-orange')}><Icon name="plus" className="w-[18px] h-[18px]" /></span>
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
      <div role="img" aria-label={`Step ${current + 1} of 5: ${statusLabel(order.status)}`}>
        <div className="md:hidden">
          <div className="flex gap-1">
            {ORDER_FLOW.map((s, i) => (
              <span key={s} className={cn('h-1.5 flex-1 rounded-full', i <= current ? 'bg-waffle-600' : 'bg-vanilla-300')} />
            ))}
          </div>
          <p className="text-xs font-semibold mt-2">{statusLabel(order.status)} now, step {current + 1} of 5</p>
        </div>
        <div className="hidden md:flex max-w-[500px]">
          {ORDER_FLOW.map((s, i) => (
            <span key={s} className="relative flex-1 last:flex-none text-xs">
              {i < 4 && <span className={cn('absolute left-5 right-0 top-[9px] h-0.5', i < current ? 'bg-waffle-600' : 'bg-vanilla-300')} />}
              <span
                className={cn(
                  'relative w-5 h-5 rounded-full flex items-center justify-center text-white',
                  i < current ? 'bg-waffle-600' : i === current ? 'bg-waffle-yellow ring-2 ring-inset ring-waffle-600' : 'bg-vanilla-300'
                )}
              >
                {i < current && <Icon name="check" className="w-3 h-3" strokeWidth={3} />}
              </span>
              <span className={cn('block mt-1.5', i === current ? 'font-bold' : i > current && 'text-chocolate-500')}>{statusLabel(s)}</span>
            </span>
          ))}
        </div>
      </div>
    );
  }

  return (
    <ol className="flex flex-col md:flex-row">
      {ORDER_FLOW.map((s, i) => {
        const done = i <= current;
        const time = order[STEP_TIME[s]] as string | null | undefined;
        return (
          <li key={s} aria-current={i === current ? 'step' : undefined} className="relative flex items-center md:items-start md:flex-col gap-3 md:gap-2 md:flex-1 md:last:flex-none pb-5 last:pb-0 md:pb-0">
            {i < 4 && (
              <span
                aria-hidden
                className={cn(
                  'absolute left-[15px] top-8 bottom-0 w-0.5 md:left-8 md:right-0 md:top-[15px] md:bottom-auto md:w-auto md:h-0.5',
                  i < current ? 'bg-waffle-600' : 'bg-vanilla-300'
                )}
              />
            )}
            <span
              className={cn(
                'relative w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-sm font-bold',
                i === current && order.status !== 'Delivered'
                  ? 'bg-waffle-yellow text-dark-chocolate md:ring-2 md:ring-inset ring-waffle-600'
                  : done
                  ? 'bg-waffle-600 text-white'
                  : 'bg-vanilla-200 text-chocolate-600'
              )}
            >
              {done && (i < current || order.status === 'Delivered') ? <Icon name="check" className="w-4 h-4" strokeWidth={2.4} /> : i + 1}
            </span>
            <span className="flex-1 flex md:block items-center justify-between gap-3 md:pr-2">
              <span className={cn('block text-sm font-semibold', i === current && 'font-bold', !done && 'text-chocolate-600')}>{statusLabel(s)}</span>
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
        <BrandIllustration name={i.image_path_snapshot} alt="" className="w-11 h-11 picture" />
        <span className="flex-1 min-w-0 text-sm">
          <span className="font-semibold">{i.material_name_snapshot}</span>
          {!!i.price_paise && <span className="block text-chocolate-600">{formatPrice(i.price_paise, i.unit_snapshot)}</span>}
        </span>
        <span className="text-sm text-right font-bold tabular-nums whitespace-nowrap">
          {formatQty(i.quantity, i.unit_snapshot)}
          {typeof i.taxable_paise === 'number' && <span className="block font-normal text-chocolate-600">{formatMoney(i.taxable_paise)}</span>}
        </span>
      </li>
    ))}
  </ul>
);

/** Totals for a customer's order or basket. Nothing for the shop's own carts, which aren't charged. */
export const PriceSummary: React.FC<{ amounts: OrderAmounts; className?: string }> = ({ amounts: a, className }) => {
  if (a.charge_type !== 'SALE' || typeof a.total_paise !== 'number') return null;
  const taxes = ([['CGST', a.cgst_paise], ['SGST', a.sgst_paise], ['IGST', a.igst_paise]] as const).filter(([, v]) => v);
  return (
    <dl className={cn('text-sm tabular-nums space-y-1', className)}>
      {taxes.length > 0 && (
        <>
          <div className="flex justify-between"><dt className="text-chocolate-600">Before GST</dt><dd>{formatMoney(a.taxable_paise || 0)}</dd></div>
          {taxes.map(([label, v]) => (
            <div key={label} className="flex justify-between"><dt className="text-chocolate-600">{label}</dt><dd>{formatMoney(v!)}</dd></div>
          ))}
        </>
      )}
      <div className="flex items-center justify-between gap-4">
        <dt className="text-base font-bold">
          Total
          {!!a.price_includes_gst && a.gst_status === 'REGULAR' && <span className="block text-xs font-normal text-chocolate-600">Prices include GST</span>}
        </dt>
        <dd className="font-display font-bold text-[22px]">{formatMoney(a.total_paise)}</dd>
      </div>
    </dl>
  );
};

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
      <Modal isOpen={!!dialog} onClose={() => close(null)} title={dialog?.title || ''} description={dialog?.message} maxWidth="sm">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            close(reason.trim());
          }}
          className="space-y-5"
        >
          {dialog?.reasonLabel && <TextField label={dialog.reasonLabel} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />}
          <ModalActions>
            <Button variant="ghost" onClick={() => close(null)}>Go back</Button>
            <Button type="submit" variant={dialog?.danger ? 'danger' : 'primary'} disabled={!!dialog?.reasonLabel && !reason.trim()}>
              {dialog?.confirmLabel}
            </Button>
          </ModalActions>
        </form>
      </Modal>
      {createPortal(
        <div aria-live="polite" className="fixed bottom-24 md:bottom-6 inset-x-4 z-[70] flex justify-center pointer-events-none">
          {message && (
            <div
              className={cn(
                'pointer-events-auto max-w-md px-5 py-3.5 rounded-[20px] shadow-soft-lg text-sm font-semibold flex items-center gap-2.5',
                message.tone === 'error' ? 'bg-rose-800 text-white' : 'bg-dark-chocolate text-vanilla-100'
              )}
            >
              {message.tone === 'error' ? <AlertCircle className="w-5 h-5 shrink-0" /> : <Icon name="check" className="text-waffle-yellow" />}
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
