import React from 'react';
import { useAuth } from '@/context/AuthContext';
import { HqMaterial } from '@/types';
import { SelectField, TextField } from '@/components/ui/field';
import { BrandIllustration } from '@/components/BrandIllustration';
import { formatQty } from '@/lib/format';
import { cn } from '@/lib/utils';
import { GST_RATES } from '../../../shared/gst';
import { CATEGORIES, UNITS, isCountedUnit } from '../../../shared/rules';

const ASSETS = [
  { path: '/assets/premix.jpg', label: 'Waffle premix' },
  { path: '/assets/flour.jpg', label: 'Flour bag' },
  { path: '/assets/chocolate-sauce.jpg', label: 'Chocolate sauce' },
  { path: '/assets/white-chocolate-sauce.svg', label: 'White chocolate sauce' },
  { path: '/assets/dark-chocolate-sauce.svg', label: 'Dark chocolate sauce' },
  { path: '/assets/milk.jpg', label: 'Milk carton' },
  { path: '/assets/butter.jpg', label: 'Butter block' },
  { path: '/assets/eggs.svg', label: 'Eggs' },
  { path: '/assets/sugar-jar.svg', label: 'Sugar jar' },
  { path: '/assets/strawberry-topping.jpg', label: 'Strawberry topping' },
  { path: '/assets/maple-syrup.svg', label: 'Maple syrup' },
  { path: '/assets/ice-cream.svg', label: 'Ice cream tub' },
  { path: '/assets/waffle-packaging.svg', label: 'Waffle boxes' },
  { path: '/assets/paper-cups.svg', label: 'Paper cups' },
  { path: '/assets/cutlery.svg', label: 'Disposable spoons' },
  { path: '/assets/napkins.svg', label: 'Napkins' },
];

export const EMPTY_MATERIAL = {
  name: '',
  sku: '',
  category: CATEGORIES[0] as string,
  image_path: ASSETS[0].path,
  description: '',
  unit: 'Bottles',
  quantity_increment: '1',
  initial_stock: '0',
  low_stock_threshold: '5',
  internal_cost: '',
  selling_price: '',
  gst_rate: '',
  hsn_code: '',
};
export type MaterialForm = typeof EMPTY_MATERIAL;

export const materialFormOf = (m: HqMaterial): MaterialForm => ({
  ...EMPTY_MATERIAL,
  name: m.name,
  sku: m.sku,
  category: m.category,
  image_path: m.image_path,
  description: m.description || '',
  unit: m.unit,
  quantity_increment: String(m.quantity_increment),
  low_stock_threshold: String(m.low_stock_threshold),
  internal_cost: m.internal_cost ? String(m.internal_cost) : '',
  selling_price: m.price_paise ? (m.price_paise / 100).toFixed(2).replace(/\.00$/, '') : '',
  gst_rate: m.gst_rate === null || m.gst_rate === undefined ? '' : String(m.gst_rate),
  hsn_code: m.hsn_code || '',
});

/** What an ingredient is, how it is ordered and what it costs. Pass `existing` when editing one. */
export const MaterialFields: React.FC<{ value: MaterialForm; onChange: (changes: Partial<MaterialForm>) => void; existing?: HqMaterial }> = ({ value, onChange, existing }) => {
  const { settings } = useAuth();
  const set = (key: keyof MaterialForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => onChange({ [key]: e.target.value });
  const unitLocked = !!existing && ((existing.physical_quantity || 0) > 0 || (existing.reserved_quantity || 0) > 0);
  const whole = isCountedUnit(value.unit);
  // Phone pages show the two halves as cards; the dialog and the drawer run them together
  const group = cn('grid grid-cols-2 gap-3', !existing && 'max-md:bg-milk-white max-md:border max-md:border-vanilla-300 max-md:rounded-[20px] max-md:p-4');
  const heading = (text: string) => !existing && <h3 className="md:hidden section-title col-span-2">{text}</h3>;

  return (
    <div className="space-y-3">
      <div className={group}>
        {heading('About it')}
        <TextField className={existing ? 'col-span-2' : 'max-md:col-span-2'} label="Name" required value={value.name} onChange={set('name')} />
        {!existing && <TextField className="max-md:col-span-2 max-md:order-last" label="Material ID" value={value.sku} onChange={set('sku')} placeholder="Automatic" />}
        <TextField className="col-span-2" label="Description" value={value.description} onChange={set('description')} placeholder="500 ml squeeze bottle" />
        <SelectField className="max-md:col-span-2" label="Category" value={value.category} onChange={set('category')}>
          {[...new Set([value.category, ...CATEGORIES])].map((c) => <option key={c}>{c}</option>)}
        </SelectField>
        <div className="max-md:col-span-2 flex items-center gap-2.5 min-w-0">
          <SelectField className="flex-1" label="Picture" value={value.image_path} onChange={set('image_path')}>
            {!ASSETS.some((a) => a.path === value.image_path) && <option value={value.image_path}>Current picture</option>}
            {ASSETS.map((a) => <option key={a.path} value={a.path}>{a.label}</option>)}
          </SelectField>
          <BrandIllustration name={value.image_path} alt="" className="w-12 h-12 picture shrink-0" />
        </div>
      </div>
      <div className={group}>
        {heading('Stock and price')}
        <SelectField label="Measured in" disabled={unitLocked} hint={unitLocked ? 'Locked while there is stock.' : undefined} value={value.unit} onChange={set('unit')}>
          {[...new Set([value.unit, ...UNITS])].map((u) => <option key={u}>{u}</option>)}
        </SelectField>
        <TextField label="Order in steps of" type="number" inputMode="decimal" required min={whole ? 1 : 0.01} step={whole ? 1 : 0.01} value={value.quantity_increment} onChange={set('quantity_increment')} />
        {!existing && <TextField label="On the shelf now" type="number" inputMode="decimal" min={0} step={whole ? 1 : 0.01} value={value.initial_stock} onChange={set('initial_stock')} />}
        <TextField label="Warn me at or below" type="number" inputMode="decimal" required min={0} step="any" value={value.low_stock_threshold} onChange={set('low_stock_threshold')} />
        <TextField
          label="Selling price per unit, ₹"
          type="number"
          inputMode="decimal"
          min={0.01}
          step={0.01}
          value={value.selling_price}
          onChange={set('selling_price')}
          placeholder="Not for sale yet"
          hint={`Per ${formatQty(1, value.unit).replace(/^1 /, '')}${settings?.gst_status === 'REGULAR' ? (settings.price_includes_gst ? ', GST included' : ', plus GST') : ''}.`}
        />
        <SelectField label="GST rate" value={value.gst_rate} onChange={set('gst_rate')} hint={settings?.gst_status !== 'REGULAR' ? 'Used only if your shop charges GST.' : undefined}>
          <option value="">Not set</option>
          {GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}
        </SelectField>
        <TextField label="HSN code (optional)" inputMode="numeric" maxLength={8} value={value.hsn_code} onChange={set('hsn_code')} placeholder="Up to 8 digits" />
        <TextField label="Your cost per unit, ₹" type="number" inputMode="decimal" min={0} step="any" value={value.internal_cost} onChange={set('internal_cost')} hint="Hidden from branches." />
      </div>
    </div>
  );
};
