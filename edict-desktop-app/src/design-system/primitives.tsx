import './form-controls.css';
import { forwardRef, useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type TextareaHTMLAttributes, type ReactNode } from 'react';
import {Tooltip} from '../components/Tooltip';
import { Icon, type IconName } from '../components/Icon';

export function Button({ variant = 'primary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'text' | 'danger' }) {
  return <button className={`button inline-flex items-center justify-center rounded-pill button-${variant} ${className}`} {...props} />;
}

export type IconButtonSize = 'xxs' | 'xs' | 'sm' | 'md';
interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  label: string; icon: IconName; size?: IconButtonSize;
  variant?: 'default' | 'primary' | 'danger' | 'danger-hover' | 'blue-hover'; badge?: ReactNode;
}
export const IconButton = forwardRef<HTMLButtonElement,IconButtonProps>(function IconButton({label,icon,size='md',variant='default',badge,className='',title,...props},ref) {
  return <Tooltip content={title??label}><button ref={ref} type="button" aria-label={label} data-size={size} className={`icon-button inline-flex shrink-0 items-center justify-center rounded-pill ${variant!=='default'?`icon-button-${variant}`:''} ${className}`} {...props}><Icon name={icon} />{badge}</button></Tooltip>;
});

export const TextField = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { label: string; icon: IconName; error?: string; trailing?: ReactNode }>(
  function TextField({ label, icon, error, trailing, id, ...props }, ref) {
    return <div className="form-field">
      <label htmlFor={id}>{label}</label>
      <div className={`input-wrap ${error ? 'input-invalid' : ''}`}><Icon name={icon} /><input id={id} ref={ref} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} {...props} />{trailing}</div>
      {error && <span className="field-error" id={`${id}-error`}>{error}</span>}
    </div>;
  },
);


interface FormInputProps extends InputHTMLAttributes<HTMLInputElement> { label:string; containerClassName?:string }
/** The hint is a native placeholder, never an input value; the label stays accessible. */
export const FormInput=forwardRef<HTMLInputElement,FormInputProps>(function FormInput({label,containerClassName='',className='',id,placeholder,...props},ref) {
  const generated=useId();
  const fieldId=id ?? generated;
  return <label className={`form-input block min-w-0 ${containerClassName}`} htmlFor={fieldId}><span className="sr-only">{label}</span><input className={`w-full min-w-0 bg-field text-ink text-body ${className}`} ref={ref} id={fieldId} placeholder={placeholder ?? label} {...props} /></label>;
});


interface FormTextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {label:string;containerClassName?:string}
/** Shared multiline field: its native rows determine a stable height at each density. */
export const FormTextarea=forwardRef<HTMLTextAreaElement,FormTextareaProps>(function FormTextarea({label,containerClassName='',className='',id,placeholder,rows=4,...props},ref){
 const generated=useId(),fieldId=id??generated;
 return <label className={`form-input form-textarea block min-w-0 ${containerClassName}`} htmlFor={fieldId}><span id={`${fieldId}-label`} className="sr-only">{label}</span><textarea aria-labelledby={`${fieldId}-label`} ref={ref} id={fieldId} className={`form-textarea-control w-full min-w-0 text-body ${className}`} rows={rows} placeholder={placeholder??label} {...props}/></label>;
});
