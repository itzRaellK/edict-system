import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import { Icon, type IconName } from '../components/Icon';

export function Button({ variant = 'primary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'text' }) {
  return <button className={`button button-${variant} ${className}`} {...props} />;
}

export function IconButton({ label, icon, variant = 'default', className = '', ...props }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & { label: string; icon: IconName; variant?: 'default' | 'danger' }) {
  return <button type="button" aria-label={label} title={label} className={`icon-button ${variant === 'danger' ? 'icon-button-danger' : ''} ${className}`} {...props}><Icon name={icon} /></button>;
}

export const TextField = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { label: string; icon: IconName; error?: string; trailing?: ReactNode }>(
  function TextField({ label, icon, error, trailing, id, ...props }, ref) {
    return <div className="form-field">
      <label htmlFor={id}>{label}</label>
      <div className={`input-wrap ${error ? 'input-invalid' : ''}`}><Icon name={icon} /><input id={id} ref={ref} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} {...props} />{trailing}</div>
      {error && <span className="field-error" id={`${id}-error`}>{error}</span>}
    </div>;
  },
);
