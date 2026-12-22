import './form-controls.css';
import { forwardRef, useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type TextareaHTMLAttributes, type ReactNode } from 'react';
import {Tooltip} from '../components/Tooltip';
import { Icon, type IconName } from '../components/Icon';

export type ButtonSize = 'xxs' | 'xs' | 'sm' | 'md';
type ButtonVariant = 'default' | 'primary' | 'secondary' | 'secondary-raised' | 'text' | 'danger' | 'danger-hover' | 'warning' | 'blue' | 'blue-hover' | 'bare';
type ButtonContent =
  | {iconOnly:true;icon:IconName;label:string}
  | {iconOnly?:false;icon?:IconName;label?:string};
type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & ButtonContent & {
  variant?:ButtonVariant;
  layout?:'standard'|'custom';
  size?:ButtonSize;
  radius?:'full'|'control'|'none';
  text?:string;
  tooltip?:ReactNode;
  badge?:ReactNode;
  iconPosition?:'start'|'end';
  iconClassName?:string;
};

/** One native button for text, icons, and controls whose layout comes from their parent. */
export const Button = forwardRef<HTMLButtonElement,ButtonProps>(function Button({
  iconOnly,icon,label,text,children,size='md',radius,tooltip,title,badge,iconPosition='start',iconClassName,
  variant=iconOnly?'default':'primary',layout='standard',className='',type='button',...props
},ref) {
  const standardLayout=variant!=='bare'&&layout==='standard';
  const geometry=standardLayout?(iconOnly?'icon-button inline-flex shrink-0 items-center justify-center':'button inline-flex items-center justify-center'):'';
  const appearance=variant==='bare'?'':`button-${variant}`;
  const glyph=icon&&<Icon name={icon} className={iconClassName}/>;
  const hint=tooltip??title??(iconOnly?label:undefined);
  const trigger=<button ref={ref} type={type} aria-label={label} data-size={iconOnly?size:undefined} data-radius={radius}
    className={[geometry,appearance,standardLayout&&!radius?'rounded-pill':'',className].filter(Boolean).join(' ')} {...props}>
    {iconPosition==='start'&&glyph}
    {children??text}
    {iconPosition==='end'&&glyph}
    {badge}
  </button>;
  return hint?<Tooltip content={hint}>{trigger}</Tooltip>:trigger;
});

export const TextField = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { label: string; icon: IconName; invalid?: boolean; trailing?: ReactNode }>(
  function TextField({ label, icon, invalid, trailing, id, ...props }, ref) {
    return <div className="form-field">
      <label htmlFor={id}>{label}</label>
      <div className={`input-wrap ${invalid ? 'input-invalid' : ''}`}><Icon name={icon} /><input id={id} ref={ref} aria-invalid={invalid} {...props} />{trailing}</div>
    </div>;
  },
);


interface FormInputProps extends InputHTMLAttributes<HTMLInputElement> { label:string; containerClassName?:string; /** Shows the clear button while there is text. */ onClear?():void }
/** The hint is a native placeholder, never an input value; the label stays accessible. */
export const FormInput=forwardRef<HTMLInputElement,FormInputProps>(function FormInput({label,containerClassName='',className='',id,placeholder,onClear,...props},ref) {
  const generated=useId();
  const fieldId=id ?? generated;
  const input=<input className={`w-full min-w-0 bg-field text-ink text-body ${className}`} ref={ref} id={fieldId} placeholder={placeholder ?? label} {...props} />;
  if(onClear)return <div className={`form-input form-input-clearable block min-w-0 ${containerClassName}`}><label className="sr-only" htmlFor={fieldId}>{label}</label>{input}
    {Boolean(props.value)&&!props.disabled&&<Button iconOnly size="xs" className="form-input-clear" label={`Limpar ${label}`} icon="close" onClick={()=>{onClear();document.getElementById(fieldId)?.focus();}}/>}</div>;
  return <label className={`form-input block min-w-0 ${containerClassName}`} htmlFor={fieldId}><span className="sr-only">{label}</span>{input}</label>;
});


interface FormTextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {label:string;containerClassName?:string}
/** Shared multiline field: its native rows determine a stable height at each density. */
export const FormTextarea=forwardRef<HTMLTextAreaElement,FormTextareaProps>(function FormTextarea({label,containerClassName='',className='',id,placeholder,rows=4,...props},ref){
 const generated=useId(),fieldId=id??generated;
 return <label className={`form-input form-textarea block min-w-0 ${containerClassName}`} htmlFor={fieldId}><span id={`${fieldId}-label`} className="sr-only">{label}</span><textarea aria-labelledby={`${fieldId}-label`} ref={ref} id={fieldId} className={`form-textarea-control w-full min-w-0 text-body ${className}`} rows={rows} placeholder={placeholder??label} {...props}/></label>;
});
