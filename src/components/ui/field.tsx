import React, { useId, useState } from 'react';
import { EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Icon } from '../Icon';

interface BoxProps {
  label: string;
  htmlFor: string;
  hint?: React.ReactNode;
  /** Sits inside the box, at its right edge */
  end?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

/** A bordered box with its label inside, above the value. */
const FieldBox: React.FC<BoxProps> = ({ label, htmlFor, hint, end, className, children }) => (
  <div className={cn('min-w-0', className)}>
    <div className="field-box">
      <label htmlFor={htmlFor} className="block text-xs font-semibold text-chocolate-600 leading-[17px] truncate">{label}</label>
      {children}
      {end}
    </div>
    {hint && <p id={`${htmlFor}-hint`} className="text-sm text-chocolate-600 mt-1.5">{hint}</p>}
  </div>
);

type InputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'className'> & {
  label: string;
  hint?: React.ReactNode;
  className?: string;
  ref?: React.Ref<HTMLInputElement>;
};

export const TextField: React.FC<InputProps> = ({ label, hint, className, id, ...props }) => {
  const auto = useId();
  const key = id || auto;
  return (
    <FieldBox label={label} htmlFor={key} hint={hint} className={className}>
      <input id={key} aria-describedby={hint ? `${key}-hint` : undefined} className="field-control" {...props} />
    </FieldBox>
  );
};

/** A password with an eye to show it, and a warning when Caps Lock is on. */
export const PasswordField: React.FC<InputProps> = ({ label, hint, className, id, ...props }) => {
  const auto = useId();
  const key = id || auto;
  const [shown, setShown] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const check = (e: React.KeyboardEvent) => setCapsLock(e.getModifierState('CapsLock'));
  return (
    <FieldBox
      label={label}
      htmlFor={key}
      hint={capsLock ? <b className="text-waffle-800">Caps Lock is on.</b> : hint}
      className={className}
      end={
        <button
          type="button"
          onClick={() => setShown(!shown)}
          aria-label={shown ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          className="absolute right-1 inset-y-0 w-12 rounded-[14px] flex items-center justify-center text-chocolate-600 hover:text-dark-chocolate focus-visible:outline focus-visible:outline-2 focus-visible:outline-waffle-700"
        >
          {shown ? <EyeOff className="w-5 h-5" strokeWidth={1.6} /> : <Icon name="eye" />}
        </button>
      }
    >
      <input
        id={key}
        type={shown ? 'text' : 'password'}
        aria-describedby={hint || capsLock ? `${key}-hint` : undefined}
        onKeyDown={check}
        onKeyUp={check}
        onBlur={() => setCapsLock(false)}
        className="field-control pr-10"
        {...props}
      />
    </FieldBox>
  );
};

type SelectProps = Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'className'> & { label: string; hint?: React.ReactNode; className?: string };

export const SelectField: React.FC<SelectProps> = ({ label, hint, className, id, ...props }) => {
  const auto = useId();
  const key = id || auto;
  return (
    <FieldBox
      label={label}
      htmlFor={key}
      hint={hint}
      className={className}
      end={<Icon name="chevron" className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-dark-chocolate" />}
    >
      <select id={key} aria-describedby={hint ? `${key}-hint` : undefined} className="field-control appearance-none pr-8 truncate" {...props} />
    </FieldBox>
  );
};

/** A plain drop-down for filter rows, where the chosen option already says what it is. */
export const FilterSelect: React.FC<Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'className'> & { className?: string; 'aria-label': string }> = ({ className, ...props }) => (
  <div className={cn('relative', className)}>
    <select className="field h-12 rounded-[14px] appearance-none pr-10" {...props} />
    <Icon name="chevron" className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
  </div>
);
