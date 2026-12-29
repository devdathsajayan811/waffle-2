import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import { CountConflict, HqMaterial } from '@/types';
import { useRealtime } from '@/hooks/useRealtime';
import { BrandIllustration } from '@/components/BrandIllustration';
import { Button } from '@/components/ui/button';
import { FilterSelect } from '@/components/ui/field';
import { Modal, ModalActions } from '@/components/Modal';
import { ChangeBar, LoadError, Notice, SubPageHeader, useFeedback } from '@/components/shared';
import { PageTransition, SkeletonCard } from '@/components/MotionPrimitives';
import { formatDateTime, formatQty, shortBranch } from '@/lib/format';
import { cn } from '@/lib/utils';
import { isCountedUnit, roundQty } from '../../../shared/rules';

const REASONS = ['Miscounted', 'Damaged', 'Expired', 'Spilled or wasted', 'Found extra', 'Other'];

/** What was typed, and the system figure it was checked against. */
interface Draft {
  counted: string;
  expected: number;
  reason: string;
}
type Drafts = Record<number, Draft>;

// Kept on this device, so a count can be stopped and picked up again
const DRAFT_KEY = 'ww_stock_count';
const readDrafts = (): Drafts => {
  try {
    const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) || '{}');
    return saved && typeof saved === 'object' ? saved : {};
  } catch {
    return {};
  }
};

/** "bottles", or "bottle" for one */
const unitFor = (n: number, unit: string) => formatQty(n, unit).split(' ').slice(1).join(' ');

export const CountStock: React.FC = () => {
  const navigate = useNavigate();
  const { toast } = useFeedback();
  const [materials, setMaterials] = useState<HqMaterial[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Drafts>(readDrafts);
  /** Rows move to Counted only once their field is left, so nothing jumps while someone types */
  const [settled, setSettled] = useState<Set<number>>(() => new Set(Object.keys(readDrafts()).map(Number)));
  const [reviewing, setReviewing] = useState(false);
  const [conflicts, setConflicts] = useState<CountConflict[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const load = async () => {
    try {
      const rows = await api.hqGetInventory();
      setMaterials(rows.filter((m) => m.is_active).sort((a, b) => a.name.localeCompare(b.name)));
      setError(null);
    } catch (err: any) {
      setError(err.message);
    }
  };
  useEffect(() => {
    load();
  }, []);
  useRealtime((evt) => {
    if (evt === 'inventory:updated' || evt === 'focus:revalidate') load();
  });
  useEffect(() => {
    if (Object.keys(drafts).length) localStorage.setItem(DRAFT_KEY, JSON.stringify(drafts));
    else localStorage.removeItem(DRAFT_KEY);
  }, [drafts]);

  const header = (
    <SubPageHeader title="Count stock" description="Type what you see on each shelf. Nothing changes until you review it." parent={{ to: '/admin/inventory', label: 'Inventory' }} />
  );
  if (!materials) return <div className="space-y-5">{header}{error ? <LoadError message={error} onRetry={load} /> : <SkeletonCard className="h-96" />}</div>;

  const rows = materials.map((m) => {
    const draft = drafts[m.id];
    const counted = draft && draft.counted.trim() !== '' ? Number(draft.counted) : null;
    const reserved = m.reserved_quantity || 0;
    const delta = counted === null ? 0 : roundQty(counted - draft.expected);
    const problem =
      counted === null
        ? null
        : !Number.isFinite(counted) || counted < 0
        ? 'Enter a number'
        : isCountedUnit(m.unit) && !Number.isInteger(counted)
        ? `Whole ${m.unit.toLowerCase()} only`
        : delta !== 0 && counted < reserved
        ? `${formatQty(reserved, m.unit)} reserved for orders`
        : null;
    // Someone received or sent some since this was typed
    const moved = counted !== null && (m.physical_quantity || 0) !== draft.expected;
    return { m, draft, counted, delta, problem, moved };
  });
  type Row = (typeof rows)[number];

  const left = rows.filter((r) => r.counted === null || !settled.has(r.m.id));
  const done = rows.filter((r) => !left.includes(r)).sort((a, b) => Number(!!(b.problem || b.delta)) - Number(!!(a.problem || a.delta)));
  const countedRows = rows.filter((r) => r.counted !== null);
  const changed = countedRows.filter((r) => r.delta !== 0);
  const broken = countedRows.filter((r) => r.problem);
  const missing = changed.filter((r) => !r.draft.reason);

  const type = (m: HqMaterial, counted: string) =>
    setDrafts((d) => {
      const { [m.id]: old, ...rest } = d;
      return counted.trim() === '' ? rest : { ...rest, [m.id]: { counted, expected: m.physical_quantity || 0, reason: old?.reason || '' } };
    });
  const settle = (id: number) => setSettled((s) => new Set(s).add(id));
  const nextField = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const fields = [...(listRef.current?.querySelectorAll<HTMLInputElement>('input[data-count]') || [])];
    const next = fields[fields.indexOf(e.currentTarget) + 1];
    if (next) next.focus();
    else e.currentTarget.blur();
  };

  const save = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      await api.hqSaveCounts(changed.map((r) => ({ material_id: r.m.id, counted: r.counted!, expected: r.draft.expected, reason: r.draft.reason })));
      localStorage.removeItem(DRAFT_KEY);
      toast(`${changed.length} ${changed.length === 1 ? 'count' : 'counts'} corrected.`);
      navigate('/admin/inventory');
    } catch (err: any) {
      if (err.data?.conflicts?.length) setConflicts(err.data.conflicts);
      else setSaveError(err.message);
      load();
    } finally {
      setSaving(false);
    }
  };

  const countAgain = () => {
    const ids = conflicts.map((c) => c.material_id);
    setDrafts((d) => Object.fromEntries(Object.entries(d).filter(([id]) => !ids.includes(Number(id)))));
    setSettled((s) => new Set([...s].filter((id) => !ids.includes(id))));
    setConflicts([]);
    setReviewing(false);
  };
  const keepMine = () => {
    setDrafts((d) => {
      const next = { ...d };
      for (const c of conflicts) if (next[c.material_id]) next[c.material_id] = { ...next[c.material_id], expected: c.physical_quantity };
      return next;
    });
    setConflicts([]);
  };

  const finish = () => {
    localStorage.removeItem(DRAFT_KEY);
    toast('Every count matches. Nothing needed changing.');
    navigate('/admin/inventory');
  };

  const signed = (n: number) => `${n > 0 ? '+' : '−'}${Math.abs(n)}`;
  const row = ({ m, draft, counted, delta, problem, moved }: Row) => {
    const id = `count-${m.id}`;
    const outcome = problem ? (
      <span className="text-rose-800 font-semibold">{problem}</span>
    ) : counted === null ? (
      <span className="text-chocolate-600">Not counted</span>
    ) : delta === 0 ? (
      <span className="text-emerald-800 font-semibold">Matches</span>
    ) : (
      <span className={cn('font-bold', delta < 0 && 'text-rose-900')}>{signed(delta)} {unitFor(Math.abs(delta), m.unit)}</span>
    );
    return (
      <li
        key={m.id}
        className={cn(
          'px-3.5 md:px-5 py-3 md:py-2 grid grid-cols-[44px_minmax(0,1fr)_128px] md:grid-cols-[36px_minmax(0,1.3fr)_minmax(0,0.7fr)_120px_minmax(0,0.9fr)_minmax(0,1.1fr)] items-center gap-x-3 md:gap-x-5 gap-y-2.5',
          (delta !== 0 || problem) && 'bg-waffle-100'
        )}
      >
        <BrandIllustration name={m.image_path} alt="" className="w-11 h-11 md:w-9 md:h-9 picture" />
        <div className="min-w-0">
          <label htmlFor={id} className="block text-sm font-bold leading-snug">{m.name}</label>
          <p className="md:hidden text-xs text-chocolate-600">System says {formatQty(m.physical_quantity || 0, m.unit)}</p>
          {counted !== null && <p className="md:hidden text-xs">{outcome}</p>}
          {moved && <p className="text-xs font-semibold text-caramel-brown">Changed since you counted</p>}
        </div>
        <p className="hidden md:block text-sm text-chocolate-700 text-right tabular-nums">{formatQty(m.physical_quantity || 0, m.unit)}</p>
        <div className={cn('relative rounded-xl border bg-milk-white focus-within:ring-2 focus-within:ring-waffle-yellow/60 focus-within:border-waffle-600', problem ? 'border-rose-800' : 'border-vanilla-400')}>
          <input
            id={id}
            data-count
            inputMode="decimal"
            autoComplete="off"
            aria-invalid={!!problem}
            value={draft?.counted ?? ''}
            placeholder="Count"
            onChange={(e) => type(m, e.target.value)}
            onFocus={(e) => e.target.select()}
            onBlur={() => settle(m.id)}
            onKeyDown={nextField}
            className="w-full h-11 pl-3 pr-14 bg-transparent rounded-xl text-base md:text-sm font-bold tabular-nums placeholder:text-sm placeholder:font-normal placeholder:text-chocolate-500 focus:outline-none"
          />
          <span aria-hidden className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-chocolate-600">{unitFor(2, m.unit)}</span>
        </div>
        <p className="hidden md:block text-sm">{outcome}</p>
        <div className={cn('max-md:col-span-3', delta === 0 && 'max-md:hidden')}>
          {delta !== 0 && !problem && (
            <FilterSelect aria-label={`What happened to ${m.name}?`} value={draft.reason} onChange={(e) => setDrafts((d) => ({ ...d, [m.id]: { ...d[m.id], reason: e.target.value } }))}>
              <option value="" disabled>What happened?</option>
              {REASONS.map((r) => <option key={r}>{r}</option>)}
            </FilterSelect>
          )}
        </div>
      </li>
    );
  };

  const group = (title: string, hint: string, list: Row[]) =>
    list.length > 0 && (
      <section className="max-md:mt-5">
        <div className="md:px-5 md:py-3 md:bg-vanilla-100 md:border-b border-vanilla-300 max-md:mb-3 md:flex items-baseline gap-2">
          <h2 className="font-display md:font-sans font-bold text-xl md:text-sm">{title}</h2>
          <p className="text-sm text-chocolate-600">{hint}</p>
        </div>
        <ul className="max-md:bg-milk-white max-md:border max-md:border-vanilla-300 max-md:rounded-[20px] max-md:overflow-hidden divide-y divide-vanilla-300 md:border-b border-vanilla-300">{list.map(row)}</ul>
      </section>
    );

  const n = changed.length;
  const plural = (k: number, word: string) => `${k} ${word}${k === 1 ? '' : 's'}`;

  return (
    <>
      <PageTransition className="max-md:pb-8">
        <div className="md:flex items-end justify-between gap-8 mb-5">
          <div>{header}</div>
          <div className="md:w-[300px] max-md:mt-3">
            <p className="text-sm font-bold">{countedRows.length} of {rows.length} counted</p>
            <div className="h-2 mt-2 rounded-full bg-vanilla-300 overflow-hidden">
              <div className="h-full bg-emerald-600 rounded-full transition-[width]" style={{ width: `${(countedRows.length / Math.max(1, rows.length)) * 100}%` }} />
            </div>
          </div>
        </div>
        {error && <div className="mb-4"><LoadError message={error} onRetry={load} /></div>}

        <div ref={listRef} className="md:bg-milk-white md:border md:border-vanilla-300 md:rounded-[20px] md:overflow-hidden md:mb-6">
          <div aria-hidden className="hidden md:grid grid-cols-[36px_minmax(0,1.3fr)_minmax(0,0.7fr)_120px_minmax(0,0.9fr)_minmax(0,1.1fr)] gap-x-5 px-5 py-3 bg-vanilla-200 text-xs font-semibold text-chocolate-600">
            <span className="col-span-2">Ingredient</span>
            <span className="text-right">System says</span>
            <span>You counted</span>
            <span>Difference</span>
            <span>What happened?</span>
          </div>
          {group('Left to count', plural(left.length, 'ingredient'), left)}
          {group('Counted', `${plural(done.length, 'ingredient')}${n ? ', differences first' : ''}`, done)}
        </div>
      </PageTransition>

      <ChangeBar
        title={broken.length ? `${plural(broken.length, 'count')} can't be saved yet` : n ? `${plural(n, 'count')} ${n === 1 ? 'is' : 'are'} different` : countedRows.length ? 'Everything matches so far' : 'Nothing counted yet'}
        hint={missing.length && !broken.length ? 'Choose what happened for each one.' : 'Your counts are kept if you stop now.'}
      >
        <Button variant="outline" className="md:bg-transparent md:text-vanilla-100 md:border-transparent md:hover:bg-white/10" onClick={() => navigate('/admin/inventory')}>Finish later</Button>
        {n === 0 && left.length === 0 ? (
          <Button onClick={finish}>Finish count</Button>
        ) : (
          <Button disabled={!n || broken.length > 0 || missing.length > 0} onClick={() => { setSaveError(null); setConflicts([]); setReviewing(true); }}>
            {n ? `Review ${plural(n, 'change')}` : 'Review changes'}
          </Button>
        )}
      </ChangeBar>

      {conflicts.length > 0 ? (
        <Modal
          isOpen={reviewing}
          onClose={() => setReviewing(false)}
          title={conflicts.length === 1 ? 'This count just changed' : 'These counts just changed'}
          description="Stock moved while you were counting. Nothing of yours is saved yet."
        >
          <ul className="space-y-2.5 mb-5">
            {conflicts.map((c) => (
              <li key={c.material_id} className="inset p-3.5 text-sm">
                <p className="font-bold">{c.name}</p>
                <p>In the system now: <b>{formatQty(c.physical_quantity, c.unit)}</b>. Your count: <b>{formatQty(Number(drafts[c.material_id]?.counted || 0), c.unit)}</b></p>
                {c.changed_at && <p className="text-xs text-chocolate-600 mt-0.5">{formatDateTime(c.changed_at)}, by {shortBranch(c.changed_by)}</p>}
              </li>
            ))}
          </ul>
          <ModalActions>
            <Button variant="outline" onClick={keepMine}>Use my {conflicts.length === 1 ? 'count' : 'counts'}</Button>
            <Button onClick={countAgain}>Count {conflicts.length === 1 ? 'it' : 'them'} again</Button>
          </ModalActions>
        </Modal>
      ) : (
        <Modal
          isOpen={reviewing}
          onClose={() => setReviewing(false)}
          title={`Save ${plural(n, 'corrected count')}?`}
          description={`${plural(countedRows.length - n, 'ingredient')} ${countedRows.length - n === 1 ? 'matches' : 'match'}.${
            rows.length > countedRows.length ? ` The ${rows.length - countedRows.length} you didn't count stay as they are.` : ''
          }`}
        >
          <ul className="space-y-2.5">
            {changed.map(({ m, draft, counted }) => {
              const reserved = m.reserved_quantity || 0;
              return (
                <li key={m.id} className="inset p-3 flex items-center gap-3">
                  <BrandIllustration name={m.image_path} alt="" className="w-12 h-12 picture shrink-0" />
                  <div className="min-w-0 text-sm md:flex-1">
                    <p className="font-bold">{m.name}</p>
                    <p className="text-xs text-chocolate-600">
                      {draft.reason}. Carts can order {formatQty(roundQty(counted! - reserved), m.unit)}, was {formatQty(roundQty(draft.expected - reserved), m.unit)}.
                    </p>
                    <p className="font-bold mt-0.5">{formatQty(draft.expected, m.unit)} to {formatQty(counted!, m.unit)}</p>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="text-sm text-chocolate-600 my-4">Each change is added to Stock history with your name.</p>
          {saveError && <div className="mb-4"><Notice>{saveError}</Notice></div>}
          <ModalActions>
            <Button variant="ghost" onClick={() => setReviewing(false)}>Go back</Button>
            <Button disabled={saving || !n} onClick={save}>{saving ? 'Saving…' : `Save ${plural(n, 'change')}`}</Button>
          </ModalActions>
        </Modal>
      )}
    </>
  );
};
