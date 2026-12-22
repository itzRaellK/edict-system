import {toast} from '../toast';
import {useId,useState} from 'react';
import type {RecordChange,RecordChangeDecision,RecordChangeItem} from '../../../shared/sophia';
import {Button} from '../../design-system/primitives';
import {Icon} from '../Icon';
import {Tooltip} from '../Tooltip';

const actions={create:'Criar cadastro',update:'Salvar alterações',inactivate:'Inativar cadastro',reactivate:'Reativar cadastro',delete:'Excluir definitivamente'};
const receipts={create:'Cadastro criado.',update:'Cadastro atualizado.',inactivate:'Cadastro inativado.',reactivate:'Cadastro reativado.',delete:'Cadastro excluído definitivamente.'};
/** Words of each operation of the universal record contract: button, item in progress, item done and summary. */
const words:Record<RecordChange['operation'],{verb:string;doing:string;done:string;doneMany:string;failed:string}>={
  create:{verb:'Criar',doing:'Criando…',done:'criado',doneMany:'criados',failed:'Não criado'},
  update:{verb:'Atualizar',doing:'Atualizando…',done:'atualizado',doneMany:'atualizados',failed:'Não atualizado'},
  inactivate:{verb:'Inativar',doing:'Inativando…',done:'inativado',doneMany:'inativados',failed:'Não inativado'},
  reactivate:{verb:'Reativar',doing:'Reativando…',done:'reativado',doneMany:'reativados',failed:'Não reativado'},
  delete:{verb:'Excluir definitivamente',doing:'Excluindo…',done:'excluído',doneMany:'excluídos',failed:'Não excluído'},
};
const capital=(text:string)=>text[0]!.toUpperCase()+text.slice(1);
/** Nouns of each record type; feminine nouns turn "criado" into "criada". */
const nouns:Record<string,{one:string;many:string;feminine:boolean}>={
  client:{one:'cliente',many:'clientes',feminine:false},
  lead:{one:'lead',many:'leads',feminine:false},
  interaction:{one:'movimentação',many:'movimentações',feminine:true},
  demand:{one:'demanda',many:'demandas',feminine:true},
  case:{one:'processo',many:'processos',feminine:false},
  pleading:{one:'peça',many:'peças',feminine:true},
};
/** A pleading does not become a record when confirmed: it goes to the agents' queue, and the notice comes in this conversation. */
const pleadingReceipts:Partial<Record<RecordChange['operation'],string>>={create:'Peça na fila de escrita. Aviso aqui quando ficar pronta.',update:'Peça na fila de correção. Aviso aqui quando ficar pronta.'};
const inflect=(word:string,feminine:boolean)=>feminine?word.replace(/o(s?)$/,'a$1'):word;
const plural=(count:number,one:string,many:string)=>`${count} ${count===1?one:many}`;
const detailLabel=(label:string)=>label==='Canal'?'Comercial':label;

type Decide=(decision:RecordChangeDecision['decision'],skip?:string[])=>Promise<string|null>;
interface RecordCardProps {change:RecordChange;onDecision:Decide;busy?:boolean;onSkipChange?:(keys:string[])=>void}

function Details({details}:{details:RecordChange['details']}){
  return details.length?<dl>{details.map(({label,value})=><div key={label}><dt>{detailLabel(label)}</dt><dd>{value}</dd></div>)}</dl>:null;
}

const PAGE=5;
/** Summary of a record in its collapsed row; the other details open on demand. */
const summary=['CPF','CPF/CNPJ','Tipo de ação','Tipo de processo'];

function ItemState({item,removed,creating,operation,feminine}:{item:RecordChangeItem;removed:boolean;creating:boolean;operation:RecordChange['operation'];feminine:boolean}){
  if(creating)return <span className="sophia-record-state" role="status"><Icon name="refresh" className="sophia-deleting-spinner"/>{words[operation].doing}</span>;
  if(item.result==='applied')return <span className="sophia-record-state" data-tone="done"><Icon name="check"/>{capital(inflect(words[operation].done,feminine))}</span>;
  if(item.result==='failed')return <span className="sophia-record-state" data-tone="danger">{inflect(words[operation].failed,feminine)}</span>;
  if(item.result==='skipped'||removed&&!item.blocked)return <span className="sophia-record-state">Fora do lote</span>;
  return null;
}

function BatchItem({item,operation,feminine,pending,busy,removed,revealed,onToggle}:{item:RecordChangeItem;operation:RecordChange['operation'];feminine:boolean;pending:boolean;busy:boolean;removed:boolean;revealed:boolean;onToggle():void}){
  const [open,setOpen]=useState(false);
  const id=useId();
  const short=summary.flatMap(label=>item.details.filter(detail=>detail.label===label).map(detail=>detail.value));
  const more=item.details.filter(detail=>!summary.includes(detail.label));
  const reason=item.blocked??(item.result==='failed'?item.error:null);
  const state=item.blocked?'blocked':item.result??(removed?'skipped':'ready');
  return <li className="sophia-record-item" data-state={state} data-revealed={revealed||undefined}>
    <div className="sophia-record-item-head">
      <div className="sophia-record-item-content">
        <span className="sophia-record-item-name">{item.title}
          {item.notice&&<Tooltip content={item.notice}><span className="record-repeat-badge" tabIndex={0} role="img" aria-label={item.notice}>!</span></Tooltip>}</span>
        {short.length>0&&<span className="sophia-record-item-summary">{short.join(' · ')}</span>}
      </div>
      <ItemState item={item} operation={operation} feminine={feminine} removed={removed} creating={busy&&pending&&!item.blocked&&!removed}/>
      {more.length>0&&<Button iconOnly size="xs" icon="chevron-down" className="sophia-record-expand" aria-expanded={open} aria-controls={id}
        label={open?`Recolher dados de ${item.title}`:`Ver todos os dados de ${item.title}`} onClick={()=>setOpen(value=>!value)}/>}
      {pending&&!item.blocked&&<Button iconOnly size="xs" icon={removed?'plus':'close'} variant={removed?'blue-hover':'danger-hover'} disabled={busy}
        label={removed?`Voltar ${item.title} ao lote`:`Tirar ${item.title} do lote`} onClick={onToggle}/>}
    </div>
    {reason&&<p className="sophia-record-item-reason">{item.blocked&&<Icon name="lock"/>}{reason}</p>}
    {/* Always rendered: the details open and close with the same smooth height transition as the folders. */}
    {more.length>0&&<div className={`sophia-record-more-details ${open?'is-expanded':''}`} aria-hidden={!open} inert={!open}>
      <div className="sophia-record-more-clip"><dl id={id}>{more.map(({label,value})=><div key={label}><dt>{detailLabel(label)}</dt><dd>{value}</dd></div>)}</dl></div>
    </div>}
  </li>;
}

/** Batch proposal: a continuous list, five rows at a time; the person may take items out before confirming. */
function RecordBatch({change,onDecision,busy:externalBusy,onSkipChange}:RecordCardProps&{change:RecordChange&{items:RecordChangeItem[]}}){
  const [deciding,setDeciding]=useState(false),[removed,setRemoved]=useState<ReadonlySet<string>>(new Set());
  const busy=deciding||!!externalBusy;
  const [shown,setShown]=useState(PAGE);
  const pending=change.state==='pending';
  const ready=change.items.filter(item=>!item.blocked&&!removed.has(item.key));
  const kind=nouns[change.entity]??{one:'cadastro',many:'cadastros',feminine:false},noun=[kind.one,kind.many],feminine=kind.feminine;
  const toggle=(key:string)=>{
    const next=new Set(removed);
    if(!next.delete(key))next.add(key);
    setRemoved(next);onSkipChange?.([...next]);
  };
  const decide=async(decision:RecordChangeDecision['decision'])=>{
    setDeciding(true);
    try{
      const error=await onDecision(decision,decision==='apply'?[...removed]:undefined);
      if(error)toast.error(error);
    }finally{setDeciding(false);}
  };
  const created=change.items.filter(item=>item.result==='applied').length,failed=change.items.filter(item=>item.result==='failed').length;
  const blocked=change.items.filter(item=>item.blocked).length,hidden=change.items.length-shown;
  const single=change.items.length===1;
  return <section className="sophia-record-change" data-single={single||undefined} aria-label={`Proposta: ${change.action?.toLowerCase()??`${words[change.operation].verb.toLowerCase()} ${noun[1]}`}`}>
    {!single&&<strong>{change.action??words[change.operation].verb} · {change.title}{blocked>0&&<span className="sophia-record-count"> · {plural(blocked,'bloqueado','bloqueados')}</span>}</strong>}
    {change.details.length>0&&<p className="sophia-record-shared">{change.details.map(({label,value})=><span key={label}>{detailLabel(label)!=='Comercial'&&<span>{label} </span>}{value}</span>)}</p>}
    <ul className="sophia-record-items">
      {change.items.slice(0,shown).map((item,index)=><BatchItem key={item.key} item={item} operation={change.operation} feminine={feminine} pending={pending} busy={busy} removed={removed.has(item.key)} revealed={index>=PAGE} onToggle={()=>toggle(item.key)}/>)}
    </ul>
    {hidden>0&&<Button className="w-auto sophia-record-more" variant="text" onClick={()=>setShown(value=>value+PAGE)}>
      Mostrar mais {Math.min(PAGE,hidden)} de {hidden}</Button>}
    {pending?<>
      <div className="sophia-record-actions" aria-busy={busy}>
        <Button className="w-auto" variant={change.operation==='delete'?'danger':undefined} disabled={busy||!ready.length} onClick={()=>void decide('apply')}>
          {change.action?`${change.action}${ready.length>1?` (${ready.length})`:''}`:`${words[change.operation].verb} ${ready.length} ${ready.length===1?noun[0]:noun[1]}`}</Button>
        <Button className="w-auto" variant="text" disabled={busy} onClick={()=>void decide('discard')}>Descartar</Button>
      </div>
    </>:<small role="status">{change.state==='discarded'?'Proposta descartada.':
      [plural(created,noun[0]+' '+inflect(words[change.operation].done,feminine),noun[1]+' '+inflect(words[change.operation].doneMany,feminine)),
        failed?plural(failed,inflect(words[change.operation].failed.toLowerCase(),feminine),inflect(words[change.operation].failed.toLowerCase()+'s',feminine)):null].filter(Boolean).join(', ')+'.'}</small>}
  </section>;
}

export function RecordChangeCard({change,onDecision,busy:externalBusy,onSkipChange}:RecordCardProps){
  const [deciding,setDeciding]=useState(false);
  const busy=deciding||!!externalBusy;
  if(change.items)return <RecordBatch change={change as RecordChange&{items:RecordChangeItem[]}} onDecision={onDecision} busy={externalBusy} onSkipChange={onSkipChange}/>;
  const decide=async(decision:RecordChangeDecision['decision'])=>{
    setDeciding(true);
    try{
      const error=await onDecision(decision);
      if(error)toast.error(error);
    }finally{setDeciding(false);}
  };
  return <section className="sophia-record-change" aria-label="Proposta de alteração de cadastro">
    <strong>{change.action??actions[change.operation]} · {change.title}</strong>
    <Details details={change.details}/>
    {change.state==='pending'?<>
      <div className="sophia-record-actions" aria-busy={busy}>
        <Button className="w-auto" variant={change.operation==='delete'?'danger':undefined} disabled={busy} onClick={()=>void decide('apply')}>{change.action??actions[change.operation]}</Button>
        <Button className="w-auto" variant="text" disabled={busy} onClick={()=>void decide('discard')}>Descartar</Button>
      </div>
    </>:<small role="status">{change.state==='applied'?(change.entity==='pleading'?pleadingReceipts[change.operation]:undefined)??receipts[change.operation]:'Proposta descartada.'}</small>}
  </section>;
}
