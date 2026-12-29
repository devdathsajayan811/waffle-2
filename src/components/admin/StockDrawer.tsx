import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import { CountConflict, HqMaterial } from '@/types';
import { Sheet } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { SelectField, TextField } from '@/components/ui/field';
import { BrandIllustration } from '@/components/BrandIllustration';
import { Modal, ModalActions } from '@/components/Modal';
import { Notice, StockMeter, useFeedback } from '@/components/shared';
import { formatDateTime, formatQty, shortBranch } from '@/lib/format';
import { cn } from '@/lib/utils';
import { isCountedUnit, roundQty } from '../../../shared/rules';
import { MaterialFields, MaterialForm, materialFormOf } from './MaterialFields';

export type StockMode = 'add' | 'count' | 'details';
const MODES: Array<[StockMode, string]> = [['add', 'Add stock'], ['count', 'Correct count'], ['details', 'Details']];
const HEADINGS: Record<StockMode, [string, string]> = {
  add: ['Add stock', 'For new deliveries to the warehouse.'],
  count: ['Correct the count', 'When the shelf and the system disagree.'],
  details: ['Ingredient details', "The material ID can't be changed."],
};

interface Props {
  /** Null while closed. `id` is null when the ingredient is still to be chosen. */
  target: { id: number | null; mode: StockMode } | null;
  materials: HqMaterial[];
  onClose: () => void;
  onChanged: () => void;
  onArchive: (m: HqMaterial) => void;
}

/** Everything that can be done to one ingredient, in three tabs. */
export const StockDrawer: React.FC<Props> = ({ target, materials, onClose, onChanged, onArchive }) => {
  const navigate = useNavigate();
  const { toast } = useFeedback();
  const [id, setId] = useState<number | null>(null);
  const [mode, setMode] = useState<StockMode>('add');
  const [qty, setQty] = useState('');
  const [counted, setCounted] = useState('');
  const [note, setNote] = useState('');
  const [details, setDetails] = useState<MaterialForm | null>(null);
  /** The shelf figure on screen when counting began. If it moves before saving, the server says so. */
  const [seen, setSeen] = useState<number | null>(null);
  const [conflict, setConflict] = useState<CountConflict | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const material = materials.find((m) => m.id === id) || null;
  const pick = (next: number | null) => {
    setId(next);
    setSeen(null);
    setDetails(null);
    setQty('');
    setCounted('');
    setNote('');
    setError(null);
  };

  useEffect(() => {
    if (!target) return;
    pick(target.id);
    setMode(target.mode);
    setConflict(null);
  }, [target]);
  useEffect(() => {
    if (!material) return;
    if (seen === null) setSeen(material.physical_quantity || 0);
    if (!details) setDetails(materialFormOf(material));
  }, [material, seen, details]);

  const physical = material?.physical_quantity || 0;
  const reserved = material?.reserved_quantity || 0;
  const step = material && isCountedUnit(material.unit) ? '1' : '0.01';
  const entered = mode === 'add' ? qty : counted;
  const delta = entered.trim() === '' ? 0 : mode === 'add' ? Number(qty) : roundQty(Number(counted) - physical);
  const next = roundQty(physical + (Number.isFinite(delta) ? delta : 0));

  const run = async (work: () => Promise<string>) => {
    setError(null);
    setSaving(true);
    try {
      toast(await work());
      setConflict(null);
      onClose();
    } catch (err: any) {
      const moved: CountConflict | undefined = err.data?.conflicts?.[0];
      setConflict(moved || null);
      if (!moved) setError(err.message);
    } finally {
      setSaving(false);
      onChanged();
    }
  };

  const saveCount = (m: HqMaterial, expected: number) =>
    run(async () => {
      await api.hqSaveCounts([{ material_id: m.id, counted: Number(counted), expected, reason: note }]);
      return `${m.name} corrected to ${formatQty(Number(counted), m.unit)}.`;
    });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!material) return;
    if (mode === 'add') {
      run(async () => {
        await api.hqAddStock(material.id, delta, note);
        return `Added ${formatQty(delta, material.unit)} of ${material.name}.`;
      });
    } else if (mode === 'count') {
      if (Number(counted) === seen) return setError('That matches the current count, so there is nothing to change.');
      saveCount(material, seen ?? physical);
    } else if (details) {
      const { sku, initial_stock, ...rest } = details;
      run(async () => {
        await api.hqUpdateMaterial(material.id, { ...rest, internal_cost: rest.internal_cost || 0 });
        return `${rest.name} saved.`;
      });
    }
  };

  const seeHistory = material && (
    <Button variant="ghost" className="w-full" onClick={() => navigate(`/admin/history?search=${encodeURIComponent(material.name)}`)}>See its stock history</Button>
  );

  return (
    <>
      <Sheet
        open={!!target}
        onClose={onClose}
        phone="sheet"
        title={HEADINGS[mode][0]}
        subtitle={mode === 'details' && material ? `${material.sku}. The ID can't be changed.` : HEADINGS[mode][1]}
        footer={
          <div className="space-y-1.5">
            <Button type="submit" form="stock-form" size="lg" className="w-full" disabled={saving || !material}>
              {saving ? 'Saving…' : mode === 'add' ? 'Add stock' : mode === 'count' ? 'Save corrected count' : 'Save details'}
            </Button>
            {mode === 'details' && material ? (
              <Button variant={material.is_active ? 'danger' : 'outline'} className="w-full !mt-2.5" onClick={() => onArchive(material)}>
                {material.is_active ? 'Archive this ingredient' : 'Restore this ingredient'}
              </Button>
            ) : (
              seeHistory
            )}
          </div>
        }
      >
        <form id="stock-form" onSubmit={submit} className="space-y-3.5 md:space-y-5">
          <div role="group" aria-label="What are you doing?" className="grid grid-cols-3 gap-1 bg-vanilla-200 p-1 rounded-full md:rounded-[14px]">
            {MODES.map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={mode === key}
                onClick={() => { setMode(key); setNote(''); setError(null); }}
                className={cn('h-11 md:h-10 rounded-full md:rounded-[11px] text-sm font-semibold', mode === key ? 'bg-milk-white font-bold' : 'text-chocolate-600')}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Opened from one ingredient on a phone, the picture and name below say which */}
          <SelectField className={target?.id ? 'max-md:hidden' : undefined} label="Ingredient" required value={id ?? ''} onChange={(e) => pick(Number(e.target.value) || null)}>
            <option value="">Choose an ingredient</option>
            {materials.filter((m) => m.is_active || m.id === id).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </SelectField>

          {material && mode === 'details' && details && (
            <>
              <MaterialFields existing={material} value={details} onChange={(changes) => setDetails((d) => d && { ...d, ...changes })} />
              <p className="text-sm text-chocolate-600">A new price applies to new orders only. Orders already placed keep their price.</p>
            </>
          )}

          {material && mode !== 'details' && (
            <>
              <div className="max-md:inset max-md:p-2.5 flex items-center gap-4">
                <BrandIllustration name={material.image_path} alt="" className="w-14 h-14 md:w-[84px] md:h-[84px] picture shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="md:hidden text-sm font-bold">{material.name}</p>
                  <StockMeter material={material} className="hidden md:block mb-2.5" />
                  <p className="text-xs md:text-sm text-chocolate-600">
                    {formatQty(physical, material.unit)} on the shelf{reserved > 0 && `, ${formatQty(reserved, material.unit)} of it reserved for orders`}.
                  </p>
                </div>
              </div>

              {mode === 'add' ? (
                <TextField label={`How many ${material.unit.toLowerCase()} arrived?`} type="number" inputMode="decimal" required min={step} step={step} value={qty} onChange={(e) => setQty(e.target.value)} />
              ) : (
                <TextField label={`How many ${material.unit.toLowerCase()} are really on the shelf?`} type="number" inputMode="decimal" required min={reserved} step={step} value={counted} onChange={(e) => setCounted(e.target.value)} />
              )}
              <TextField
                label={mode === 'add' ? 'Note (optional)' : 'What happened?'}
                required={mode === 'count'}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={mode === 'add' ? 'Supplier or bill number' : 'Damaged, expired, miscounted…'}
              />

              {delta !== 0 && Number.isFinite(delta) && next >= reserved && (
                <p className="bg-waffle-100 rounded-[14px] px-4 py-3 text-sm">
                  {mode === 'count' && <>Changes the count by {delta > 0 ? '+' : '−'}{Math.abs(delta)}. </>}
                  Branches will be able to order <b>{formatQty(roundQty(next - reserved), material.unit)}</b>.
                </p>
              )}
            </>
          )}
          {error && <Notice>{error}</Notice>}
        </form>
      </Sheet>

      <Modal
        isOpen={!!conflict}
        onClose={() => setConflict(null)}
        title="This count just changed"
        description={conflict && `The shelf count of ${conflict.name} changed while you were typing. Nothing of yours is saved yet.`}
      >
        {conflict && material && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-5">
              <div className="rounded-[14px] border border-caramel-brown p-4">
                <p className="text-xs text-chocolate-600">In the system now</p>
                <p className="font-display font-bold text-xl mt-1">{formatQty(conflict.physical_quantity, conflict.unit)}</p>
                {conflict.changed_at && <p className="text-xs text-chocolate-600 mt-1">{formatDateTime(conflict.changed_at)}, by {shortBranch(conflict.changed_by)}</p>}
              </div>
              <div className="rounded-[14px] border border-vanilla-300 p-4">
                <p className="text-xs text-chocolate-600">Your count</p>
                <p className="font-display font-bold text-xl mt-1">{formatQty(Number(counted), conflict.unit)}</p>
                <p className="text-xs text-chocolate-600 mt-1">{note}</p>
              </div>
            </div>
            {error && <div className="mb-4"><Notice>{error}</Notice></div>}
            <ModalActions>
              <Button variant="outline" disabled={saving} onClick={() => saveCount(material, conflict.physical_quantity)}>Use my count</Button>
              <Button disabled={saving} onClick={() => { setConflict(null); onClose(); }}>Keep {formatQty(conflict.physical_quantity, conflict.unit)}</Button>
            </ModalActions>
          </>
        )}
      </Modal>
    </>
  );
};
