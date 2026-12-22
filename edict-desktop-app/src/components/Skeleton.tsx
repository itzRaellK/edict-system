import type {CSSProperties,ReactNode} from 'react';
import './skeleton.css';

/** Neutral shapes only; compose the layout where the actual content is defined. */
export function Skeleton({variant='text',width,height,className=''}:{variant?:'text'|'field'|'circle'|'checkbox'|'row';width?:CSSProperties['width'];height?:CSSProperties['height'];className?:string}){
 return <span aria-hidden="true" className={`skeleton skeleton-${variant} ${className}`} style={{width,height}}/>;
}
/** One accessible loading announcement per region, without visible loading copy. */
export function SkeletonGroup({label,children,className=''}:{label:string;children?:ReactNode;className?:string}){
 return <div role="status" aria-label={label} aria-busy="true" className={className}><span className="sr-only">{label}</span>{children}</div>;
}
