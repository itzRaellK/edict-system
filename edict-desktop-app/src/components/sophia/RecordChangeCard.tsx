import {useState} from 'react';
import type {RecordChange,RecordChangeDecision,RecordChangeItem} from '../../../shared/sophia';
import {Button,IconButton} from '../../design-system/primitives';
import {Icon} from '../Icon';

const actions={create:'Criar cadastro',update:'Salvar alterações',inactivate:'Inativar cadastro',delete:'Excluir definitivamente'};
const receipts={create:'Cadastro criado.',update:'Cadastro atualizado.',inactivate:'Cadastro inativado.',delete:'Cadastro excluído definitivamente.'};
const plural=(count:number,one:string,many:string)=>`${count} ${count===1?one:many}`;

type Decide=(decision:RecordChangeDecision['decision'],skip?:string[])=>Promise<string|null>;

function Details({details}:{details:RecordChange['details']}){
  return details.length?<dl>{details.map(({label,value})=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>:null;
}

function ItemState({item,removed,creating}:{item:RecordChangeItem;removed:boolean;creating:boolean}){
  if(item.blocked)return <p className="sophia-record-item-reason"><Icon name="lock"/>{item.blocked}</p>;
  if(creating)return <p role="status"><Icon name="refresh" className="sophia-deleting-spinner"/>Criando…</p>;
  if(item.result==='applied')return <p className="sophia-record-item-done"><Icon name="check"/>Criado</p>;
  if(item.result==='failed')return <p className="sophia-record-item-reason">Não criado. {item.error}</p>;
  if(item.result==='skipped'||removed)return <p>Fora do lote</p>;
  return null;
}

/** Batch proposal: one card per record; the person may take items out before confirming. */
function RecordBatch({change,onDecision}:{change:RecordChange&{items:RecordChangeItem[]};onDecision:Decide}){
  const [busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[removed,setRemoved]=useState<ReadonlySet<string>>(new Set());
  const pending=change.state==='pending';
  const ready=change.items.filter(item=>!item.blocked&&!removed.has(item.key));
  const noun=change.entity==='lead'?['lead','leads']:['cadastro','cadastros'];
  const toggle=(key:string)=>setRemoved(current=>{const next=new Set(current);if(!next.delete(key))next.add(key);return next;});
  const decide=async(decision:RecordChangeDecision['decision'])=>{
    setBusy(true);setError(null);
    try{setError(await onDecision(decision,decision==='apply'?[...removed]:undefined));}finally{setBusy(false);}
  };
  const created=change.items.filter(item=>item.result==='applied').length,failed=change.items.filter(item=>item.result==='failed').length;
  return <section className="sophia-record-change" aria-label="Proposta de criação em lote">
    <strong>{change.title}</strong>
    <Details details={change.details}/>
    <ul className="sophia-record-items">
      {change.items.map(item=>{
        const out=removed.has(item.key);
        const state=item.blocked?'blocked':item.result??(out?'skipped':'ready');
        return <li key={item.key} className="sophia-record-item" data-state={state}>
          <div className="sophia-record-item-head">
            <span>{item.title}</span>
            {pending&&!item.blocked&&<IconButton size="xs" icon={out?'plus':'close'} variant={out?'blue-hover':'danger-hover'} disabled={busy}
              label={out?`Voltar ${item.title} ao lote`:`Tirar ${item.title} do lote`} onClick={()=>toggle(item.key)}/>}
          </div>
          <Details details={item.details}/>
          {item.notice&&<p className="sophia-record-item-notice"><span className="record-repeat-badge" aria-hidden="true">!</span>{item.notice}</p>}
          <ItemState item={item} removed={out} creating={busy&&pending&&!item.blocked&&!out}/>
        </li>;
      })}
    </ul>
    {pending?<>
      <div className="sophia-record-actions" aria-busy={busy}>
        <Button className="w-auto" disabled={busy||!ready.length} onClick={()=>void decide('apply')}>{ready.length===1?`Criar 1 ${noun[0]}`:`Criar ${ready.length} ${noun[1]}`}</Button>
        <Button className="w-auto" variant="text" disabled={busy} onClick={()=>void decide('discard')}>Descartar</Button>
      </div>
      {error&&<small className="sophia-record-error" role="alert">{error}</small>}
    </>:<small role="status">{change.state==='discarded'?'Proposta descartada.':
      [plural(created,noun[0]+' criado',noun[1]+' criados'),failed?plural(failed,'não criado','não criados'):null].filter(Boolean).join(', ')+'.'}</small>}
  </section>;
}

export function RecordChangeCard({change,onDecision}:{change:RecordChange;onDecision:Decide}){
  const [busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null);
  if(change.items)return <RecordBatch change={change as RecordChange&{items:RecordChangeItem[]}} onDecision={onDecision}/>;
  const decide=async(decision:RecordChangeDecision['decision'])=>{
    setBusy(true);setError(null);
    try{setError(await onDecision(decision));}finally{setBusy(false);}
  };
  return <section className="sophia-record-change" aria-label="Proposta de alteração de cadastro">
    <strong>{actions[change.operation]} · {change.title}</strong>
    <Details details={change.details}/>
    {change.state==='pending'?<>
      <div className="sophia-record-actions" aria-busy={busy}>
        <Button className="w-auto" variant={change.operation==='delete'?'danger':undefined} disabled={busy} onClick={()=>void decide('apply')}>{actions[change.operation]}</Button>
        <Button className="w-auto" variant="text" disabled={busy} onClick={()=>void decide('discard')}>Descartar</Button>
      </div>
      {error&&<small className="sophia-record-error" role="alert">{error}</small>}
    </>:<small role="status">{change.state==='applied'?receipts[change.operation]:'Proposta descartada.'}</small>}
  </section>;
}
