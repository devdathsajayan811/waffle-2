import React from 'react';
import { SelectField, TextField } from '@/components/ui/field';
import { StateSelect } from './OwnerFields';
import { GstStatus } from '../../../shared/gst';

export const STATUS: Array<[GstStatus, string, string]> = [
  ['UNCONFIRMED', 'Not confirmed yet', 'No GST is charged. Ask your accountant which one applies before you send bills.'],
  ['UNREGISTERED', 'Not registered for GST', 'No GST is charged.'],
  ['COMPOSITION', 'Registered, composition scheme', "No GST is charged, because composition shops can't collect it from customers."],
  ['REGULAR', 'Registered, regular', 'GST is charged to separate businesses. Items need a GST rate before they can be sold.'],
];

export interface GstForm {
  gst_status: GstStatus;
  gstin: string;
  state_code: string;
  price_includes_gst: boolean;
}

export const GstSettings: React.FC<{ value: GstForm; onChange: (changes: Partial<GstForm>) => void }> = ({ value: form, onChange }) => {
  const registered = form.gst_status === 'REGULAR' || form.gst_status === 'COMPOSITION';
  return (
    <section className="panel p-4 md:p-7 space-y-3 md:space-y-4">
      <h2 className="section-title">GST</h2>
      <SelectField label="GST status" value={form.gst_status} onChange={(e) => onChange({ gst_status: e.target.value as GstStatus })}>
        {STATUS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </SelectField>
      <StateSelect label="Shop's state" required={registered} value={form.state_code} onChange={(state_code) => onChange({ state_code })} />
      {(registered || form.gstin) && (
        <TextField label="GSTIN" required={registered} maxLength={15} value={form.gstin} onChange={(e) => onChange({ gstin: e.target.value.toUpperCase() })} />
      )}
      {form.gst_status === 'REGULAR' && (
        <SelectField label="Selling prices" value={form.price_includes_gst ? 'yes' : 'no'} onChange={(e) => onChange({ price_includes_gst: e.target.value === 'yes' })}>
          <option value="no">GST is added on top</option>
          <option value="yes">Already include GST</option>
        </SelectField>
      )}
      <p className="text-sm text-chocolate-600">{STATUS.find(([id]) => id === form.gst_status)?.[2]} Orders already placed don&apos;t change.</p>
    </section>
  );
};
