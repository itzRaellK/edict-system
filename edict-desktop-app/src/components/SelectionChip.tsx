import {IconButton} from '../design-system/primitives';
import {Icon} from './Icon';
import {Tooltip} from './Tooltip';
import './selection-chip.css';

/** Shared selected-item presentation; IconButton retains the global action geometry. */
export function SelectionChip({label,onRemove,removeLabel,disabled=false,locked=false,lockedLabel='Seleção protegida',className=''}:{label:string;onRemove():void;removeLabel?:string;disabled?:boolean;locked?:boolean;lockedLabel?:string;className?:string}){
 return <div className={`selection-chip ${className}`}>
  <Icon name="check" className="selection-chip-check"/>
  <Tooltip content={label}><span className="selection-chip-label" tabIndex={0}>{label}</span></Tooltip>
  {locked?<Tooltip content={lockedLabel}><span className="selection-chip-lock" tabIndex={0} role="img" aria-label={lockedLabel}><Icon name="lock"/></span></Tooltip>:<IconButton size="xs" icon="close" variant="danger-hover" label={removeLabel??`Remover ${label}`} disabled={disabled} onClick={onRemove}/>}
 </div>;
}
