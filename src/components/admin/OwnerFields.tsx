import React from 'react';
import { SelectField, TextField } from '@/components/ui/field';
import { STATE_OPTIONS } from '../../../shared/gst';

export const EMPTY_OWNER = { ownership: '', legal_name: '', gstin: '', state_code: '', billing_address: '', whatsapp: '' };
export type OwnerForm = typeof EMPTY_OWNER;

export const ownerFormOf = (b: Partial<OwnerForm>): OwnerForm =>
  Object.fromEntries(Object.keys(EMPTY_OWNER).map((k) => [k, b[k as keyof OwnerForm] || ''])) as OwnerForm;

/** Whose cart it is and, for a separate business, what its bills need. */
export const OwnerFields: React.FC<{ value: OwnerForm; onChange: (changes: Partial<OwnerForm>) => void }> = ({ value, onChange }) => (
  <>
    <fieldset>
      <legend className="sr-only">Who owns this cart?</legend>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {[
          ['OWN', 'My own cart', 'Not charged. Sees no prices.'],
          ['CUSTOMER', 'Separate business', 'Sees prices and pays for orders.'],
        ].map(([id, label, hint]) => (
          <label key={id} className="flex gap-3 p-4 rounded-[14px] border border-vanilla-300 cursor-pointer has-[:checked]:border-caramel-brown has-[:checked]:ring-1 has-[:checked]:ring-caramel-brown has-[:checked]:bg-waffle-100">
            <input type="radio" name="ownership" required value={id} checked={value.ownership === id} onChange={() => onChange({ ownership: id })} className="w-5 h-5 mt-0.5 shrink-0 accent-waffle-800" />
            <span>
              <span className="block text-sm font-bold">{label}</span>
              <span className="block text-sm text-chocolate-600">{hint}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
    {value.ownership === 'CUSTOMER' && (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <TextField label="WhatsApp number for bills" type="tel" required value={value.whatsapp} onChange={(e) => onChange({ whatsapp: e.target.value })} placeholder="98765 43210" />
        <StateSelect label="State it's delivered to" required value={value.state_code} onChange={(state_code) => onChange({ state_code })} />
        <TextField label="Business name for bills (optional)" value={value.legal_name} onChange={(e) => onChange({ legal_name: e.target.value })} placeholder="As it should appear on bills" />
        <TextField label="GSTIN (optional)" maxLength={15} value={value.gstin} onChange={(e) => onChange({ gstin: e.target.value.toUpperCase() })} placeholder="15 characters" />
        <TextField className="md:col-span-2" label="Billing address (optional)" value={value.billing_address} onChange={(e) => onChange({ billing_address: e.target.value })} placeholder="Leave blank to use the location" />
      </div>
    )}
  </>
);

export const StateSelect: React.FC<{ label: string; value: string; onChange: (code: string) => void; required?: boolean }> = ({ label, value, onChange, required }) => (
  <SelectField label={label} required={required} value={value} onChange={(e) => onChange(e.target.value)}>
    <option value="">Choose a state</option>
    {STATE_OPTIONS.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
  </SelectField>
);
