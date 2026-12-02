import {useCallback,useEffect,useRef,useState} from 'react';
import {IconButton,Button} from '../../design-system/primitives';
import {SearchableSelect,type SelectedOption} from '../data/SearchableSelect';
import {OptionsSkeleton} from '../data/DataSkeleton';
import {Tooltip} from '../Tooltip';
export type PermissionDraft=Record<string,{option:SelectedOption;enabled:boolean}>;
export function RolePermissions({roleId,changes,onChange,disabled,allPermissions=false}:{roleId:string|null;changes:PermissionDraft;onChange(changes:PermissionDraft):void;disabled:boolean;allPermissions?:boolean}){
 const [assigned,setAssigned]=useState<SelectedOption[]>([]),[next,setNext]=useState<number|null>(null),[loading,setLoading]=useState(!!roleId),[error,setError]=useState(false);
 const request=useRef({generation:0,pending:false});
 const load=useCallback(async(offset:number,reset=false)=>{
  if(!roleId||request.current.pending&&!reset)return;
  if(reset){request.current.generation++;setAssigned([]);setNext(null);}
  const generation=request.current.generation;request.current.pending=true;setLoading(true);setError(false);
  try{
   const result=await window.next?.catalogs.permissions({roleId,mode:'assigned',offset});
   if(generation!==request.current.generation)return;
   if(!result?.ok)throw new Error();
   setAssigned(current=>reset?result.data.options:[...current,...result.data.options.filter(option=>!current.some(item=>item.value===option.value))]);setNext(result.data.nextOffset);
  }catch{if(generation===request.current.generation)setError(true);}
  finally{if(generation===request.current.generation){request.current.pending=false;setLoading(false);}}
 },[roleId]);
 useEffect(()=>{if(roleId)void load(0,true);return()=>{request.current.generation++;request.current.pending=false;};},[load,roleId]);
 const available=useCallback(async(search:string,offset:number)=>{
  const result=await window.next?.catalogs.permissions({roleId,mode:'available',search,offset});
  if(!result?.ok)throw new Error('Não foi possível consultar as permissões.');
  return result.data;
 },[roleId]);
 const visible=new Map(assigned.filter(option=>changes[option.value!]?.enabled!==false).map(option=>[option.value!,option]));
 for(const [id,change] of Object.entries(changes)){if(change.enabled)visible.set(id,change.option);else visible.delete(id);}
 return <fieldset className="role-permissions"><legend>Permissões</legend>
  <SearchableSelect label="Adicionar permissão" disabled={disabled||allPermissions} selected={undefined} loadOptions={available} onChange={option=>{if(option?.value)onChange({...changes,[option.value]:{option,enabled:true}});}}/>
  <div className="role-permissions-list" tabIndex={0} aria-label="Permissões atribuídas" onScroll={event=>{const element=event.currentTarget;if(element.scrollHeight-element.scrollTop-element.clientHeight<40&&next!==null&&!loading&&!error)void load(next);}}>
   {[...visible].map(([id,option])=><div className="role-permission" key={id}><Tooltip content={option.label}><span tabIndex={0}>{option.label}</span></Tooltip><IconButton size="xs" icon="close" variant="danger-hover" label={`Remover permissão ${option.label}`} title={allPermissions?'Administrador possui todas as permissões':undefined} disabled={disabled||allPermissions} onClick={()=>onChange({...changes,[id]:{option,enabled:false}})}/></div>)}
   {!loading&&!error&&allPermissions&&!visible.size&&<p className="permissions-empty">Nenhuma permissão cadastrada.</p>}
   {loading&&<OptionsSkeleton label="Carregando permissões" rows={3}/>}
   {error&&<Button variant="text" onClick={()=>void load(next??0,next===null)}>Tentar novamente</Button>}
   {!error&&!loading&&next!==null&&<Button variant="text" onClick={()=>void load(next)}>Carregar mais</Button>}
  </div>
 </fieldset>;
}
