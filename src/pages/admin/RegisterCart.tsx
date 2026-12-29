import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import { HqBranch } from '@/types';
import { BrandIllustration } from '@/components/BrandIllustration';
import { Icon } from '@/components/Icon';
import { Button } from '@/components/ui/button';
import { PasswordField, TextField } from '@/components/ui/field';
import { EMPTY_OWNER, OwnerFields } from '@/components/admin/OwnerFields';
import { DetailRows, Notice, PhoneActionBar, SubPageHeader } from '@/components/shared';
import { PageTransition } from '@/components/MotionPrimitives';
import { fullBranch, shortBranch } from '@/lib/format';
import { cn } from '@/lib/utils';
import { STATES, gstinProblem, indianMobile, looksLikePhone } from '../../../shared/gst';

const EMPTY = { name: '', branch_code: '', location: '', contact_person: '', phone: '', username: '', email: '', password: '', ...EMPTY_OWNER };
type Form = typeof EMPTY;
const STEPS = ['Cart details', 'Owner and billing', 'Sign-in'];
const PARENT = { to: '/admin/branches', label: 'Branches' };

/** The next free "WW-005" style ID. The server has the last word if two people register at once. */
const nextCode = (branches: HqBranch[]) => {
  const used = branches.map((b) => Number(/^WW-(\d+)$/.exec(b.branch_code)?.[1] || 0));
  return `WW-${String(Math.max(0, ...used) + 1).padStart(3, '0')}`;
};

export const RegisterCart: React.FC = () => {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<Form>(EMPTY);
  const [usernameTyped, setUsernameTyped] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ branch: HqBranch; username: string } | null>(null);

  const change = (changes: Partial<Form>) => setForm((f) => ({ ...f, ...changes }));
  const suggestCode = () => api.hqGetBranches().then((list) => setForm((f) => (f.branch_code ? f : { ...f, branch_code: nextCode(list) })), () => {});
  useEffect(() => {
    suggestCode();
  }, []);

  const username = usernameTyped ? form.username : form.branch_code.toLowerCase().replace(/[^a-z0-9]/g, '');

  const go = (to: number) => {
    setStep(to);
    setError(null);
    window.scrollTo(0, 0);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (step === 0) {
      if (form.phone.trim() && !looksLikePhone(form.phone.trim())) return setError("That phone number doesn't look right.");
      return go(1);
    }
    if (step === 1) {
      if (form.ownership === 'CUSTOMER') {
        if (!indianMobile(form.whatsapp)) return setError('WhatsApp number must be a 10-digit Indian mobile number.');
        const problem = gstinProblem(form.gstin.trim(), form.state_code);
        if (problem) return setError(problem);
      }
      return go(2);
    }
    setSaving(true);
    try {
      setCreated({ branch: await api.hqCreateBranch({ ...form, name: fullBranch(form.name), username }), username });
      window.scrollTo(0, 0);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const startOver = () => {
    setForm(EMPTY);
    setUsernameTyped(false);
    setCreated(null);
    setError(null);
    setStep(0);
    suggestCode();
  };

  if (created) {
    const name = shortBranch(created.branch.name);
    const open = () => navigate(`/admin/branches/${created.branch.id}`, { replace: true });
    const next: Array<[string, string]> = [
      ['The cart signs in', 'With the branch ID and starting password.'],
      ['They choose their own password', 'It takes a minute, on the Profile page.'],
      ['The first order arrives', "You'll see it on Overview, ready to approve."],
    ];
    return (
      <PageTransition className="max-w-[960px] mx-auto md:pt-6">
        <div className="text-center">
          <BrandIllustration name="food-cart" alt="" className="w-28 h-28 md:w-36 md:h-36 rounded-[24px] mx-auto" />
          <h1 className="font-display font-bold text-[28px] md:text-[40px] leading-tight mt-3">{name} is ready</h1>
          <p className="text-sm text-chocolate-600 mt-1.5">Give these details to {created.branch.contact_person} so the cart can sign in.</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-5 mt-5 md:mt-8">
          <section className="panel px-4 py-2 md:p-6">
            <h2 className="hidden md:block section-title mb-1">Sign-in details</h2>
            <DetailRows rows={[['Where', 'Branch sign-in page'], ['Branch ID', created.branch.branch_code], ['Username', created.username], ['Password', 'The starting password you just chose']]} />
          </section>
          <section className="panel p-4 md:p-6">
            <h2 className="section-title">What happens next</h2>
            <ol className="mt-3 space-y-3.5">
              {next.map(([title, hint], i) => (
                <li key={title} className="flex gap-3">
                  <span aria-hidden className="w-7 h-7 shrink-0 rounded-full bg-waffle-yellow text-sm font-bold flex items-center justify-center">{i + 1}</span>
                  <span><span className="block text-sm font-bold">{title}</span><span className="block text-xs text-chocolate-600">{hint}</span></span>
                </li>
              ))}
            </ol>
          </section>
        </div>
        <div className="hidden md:flex justify-center gap-3 mt-8">
          <Button variant="outline" size="lg" onClick={startOver}>Register another cart</Button>
          <Button size="lg" onClick={open}>Open {name}</Button>
        </div>
        <PhoneActionBar>
          <Button size="lg" className="w-full" onClick={open}>Open {name}</Button>
          <Button variant="ghost" className="w-full mt-1" onClick={startOver}>Register another cart</Button>
        </PhoneActionBar>
      </PageTransition>
    );
  }

  const cartName = shortBranch(form.name.trim()) === 'Branch' ? 'New cart' : shortBranch(form.name.trim());
  const summary = (
    [
      ['Branch ID', form.branch_code || 'Automatic'],
      ['Location', form.location],
      ['Contact', form.contact_person],
      ['Owner', form.ownership && (form.ownership === 'CUSTOMER' ? 'Separate business' : 'My own cart')],
      ['State', form.ownership === 'CUSTOMER' && STATES[form.state_code]],
      ['Username', step === 2 && username],
    ] as Array<[string, React.ReactNode]>
  ).filter(([, v]) => v);

  const nextLabel = step === 0 ? 'Next: owner and billing' : step === 1 ? 'Next: sign-in' : saving ? 'Creating…' : 'Create cart';
  const field = (key: keyof Form, label: string, props: Partial<React.ComponentProps<typeof TextField>> = {}) => (
    <TextField label={label} value={form[key]} onChange={(e) => change({ [key]: e.target.value })} {...props} />
  );

  return (
    <PageTransition className="space-y-4 md:space-y-6">
      <div className="hidden md:block"><SubPageHeader title="Register a new cart" description="Three short steps, then the cart can sign in and order." parent={PARENT} /></div>
      <div className="md:hidden"><SubPageHeader title="Register a new cart" parent={PARENT} /></div>

      <ol className="grid grid-cols-3 gap-2 md:flex md:items-center md:gap-4">
        {STEPS.map((label, i) => (
          <React.Fragment key={label}>
            {i > 0 && <li aria-hidden className={cn('hidden md:block flex-1 h-0.5', i <= step ? 'bg-waffle-600' : 'bg-vanilla-300')} />}
            <li aria-current={i === step ? 'step' : undefined} className="md:flex items-center gap-3">
              <span aria-hidden className={cn('md:hidden block h-1.5 rounded-full mb-1.5', i < step ? 'bg-waffle-600' : i === step ? 'bg-waffle-yellow' : 'bg-vanilla-300')} />
              <span
                aria-hidden
                className={cn('hidden md:flex w-8 h-8 rounded-full items-center justify-center text-sm font-bold', i < step ? 'bg-waffle-600 text-white' : i === step ? 'bg-waffle-yellow' : 'bg-vanilla-200 text-chocolate-600')}
              >
                {i < step ? <Icon name="check" className="w-4 h-4" strokeWidth={2.4} /> : i + 1}
              </span>
              <span className={cn('text-xs md:text-sm font-semibold', i > step && 'text-chocolate-600')}><span className="md:hidden">{i + 1}. </span>{label}</span>
            </li>
          </React.Fragment>
        ))}
      </ol>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_372px] gap-4 md:gap-6 items-start">
        <form id="register-form" onSubmit={submit} className="panel p-4 md:p-7">
          <h2 className="section-title">{['Cart details', 'Who owns this cart?', 'How will they sign in?'][step]}</h2>
          <p className="text-sm text-chocolate-600 mb-4 md:mb-5">
            {['Where it stands and who to call.', 'This decides whether they see prices and get bills.', 'They can use the branch ID, username or email.'][step]}
          </p>
          <div className="space-y-3 md:space-y-4">
            {step === 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4">
                {field('name', 'Cart name', { required: true, placeholder: 'Cart 05', autoFocus: true })}
                {field('branch_code', 'Branch ID', { placeholder: 'Automatic', hint: 'Filled in for you.', autoCapitalize: 'characters' })}
                {field('location', 'Location', { required: true, placeholder: 'Beachfront Walk, Bay 2', className: 'md:col-span-2' })}
                {field('contact_person', 'Contact person', { required: true })}
                {field('phone', 'Phone (optional)', { type: 'tel' })}
              </div>
            )}
            {step === 1 && <OwnerFields value={form} onChange={change} />}
            {step === 2 && (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4">
                  <TextField
                    label="Username"
                    required
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={username}
                    onChange={(e) => {
                      setUsernameTyped(true);
                      change({ username: e.target.value });
                    }}
                  />
                  {field('email', 'Email (optional)', { type: 'email', autoComplete: 'off' })}
                </div>
                <PasswordField label="Starting password" required minLength={6} autoComplete="new-password" value={form.password} onChange={(e) => change({ password: e.target.value })} />
                <p className="bg-waffle-100 rounded-[14px] px-4 py-3 text-sm">At least 6 characters. Write it down now, because it won&apos;t be shown again.</p>
              </>
            )}
            {error && <Notice>{error}</Notice>}
          </div>
          <div className="hidden md:flex items-center justify-between mt-6">
            <Button variant="ghost" onClick={() => (step ? go(step - 1) : navigate(PARENT.to))}>{step ? 'Back' : 'Cancel'}</Button>
            <Button type="submit" disabled={saving}>{nextLabel}</Button>
          </div>
        </form>

        <aside aria-label="So far" className="panel p-4 md:p-6">
          <div className="max-md:flex items-center gap-3">
            <BrandIllustration name="food-cart" alt="" className="w-12 h-12 md:w-[120px] md:h-[120px] picture md:rounded-2xl" />
            <p className="font-display font-bold text-lg md:text-xl md:mt-4">{cartName}<span className="md:hidden"> so far</span></p>
          </div>
          <DetailRows className="mt-1" rows={summary} />
        </aside>
      </div>

      <PhoneActionBar>
        <div className="flex gap-2.5">
          {step > 0 && <Button size="lg" variant="outline" onClick={() => go(step - 1)}>Back</Button>}
          <Button size="lg" type="submit" form="register-form" className="flex-1" disabled={saving}>{nextLabel}</Button>
        </div>
      </PhoneActionBar>
    </PageTransition>
  );
};
