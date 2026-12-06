import {IconButton} from '../design-system/primitives';
import {Icon} from './Icon';
import {Tooltip} from './Tooltip';
import './selection-chip.css';

/** Shared selected-item presentation; IconButton retains the global action geometry. */
export function SelectionChip({label,onRemove,removeLabel,disabled=false,locked=false,lockedLabel='Seleção protegida',className='',compact=false}:{label:string;compact?:boolean;onRemove():void;removeLabel?:string;disabled?:boolean;locked?:boolean;lockedLabel?:string;className?:string}){
 return <div className={`selection-chip ${compact?'selection-chip-compact':''} ${className}`}>
  <Icon name="check" className="selection-chip-check"/>
  <Tooltip content={label}><span className="selection-chip-label" tabIndex={0}>{label}</span></Tooltip>
  {locked?<Tooltip content={lockedLabel}><span className="selection-chip-lock" tabIndex={0} role="img" aria-label={lockedLabel}><Icon name="lock"/></span></Tooltip>:<IconButton size={compact?'xxs':'xs'} icon="close" variant="danger-hover" label={removeLabel??`Remover ${label}`} disabled={disabled} onClick={onRemove}/>}
 </div>;
}
