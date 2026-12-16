import {toast} from '../toast';
import {useEffect,useRef,useState} from 'react';
import type {MessagingBriefing,MessagingBridge,MessagingContext,MessagingConversation} from '../../../shared/messaging';
import {Button,IconButton} from '../../design-system/primitives';
import {ContextEventItem} from '../context/ContextPanel';
import {Skeleton,SkeletonGroup} from '../Skeleton';

const dateFormat=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short'});
const categories=[['registration','Cadastro'],['processes','Processos'],['documents','Documentos'],['records','Movimentações e demandas']] as const;
const visibleCount=(shown:number,total=shown)=>shown<total?`${shown} de ${total}`:total;

export function ConversationContext({bridge,conversation,id,open,onClose}:{
  bridge:MessagingBridge;conversation:MessagingConversation;id:string;open:boolean;
  onClose():void;
}){
  const [context,setContext]=useState<MessagingContext|null>(null);
  const [pending,setPending]=useState(false);
  const [failed,setFailed]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const [briefing,setBriefing]=useState<MessagingBriefing|null>(null);
  const [analyzing,setAnalyzing]=useState(false);

  const running=useRef(false);
  const live=useRef(false);
  useEffect(()=>{live.current=true;return ()=>{live.current=false;};},[]);

  useEffect(()=>{
    if(!open)return;
    let active=true;
    setPending(true);
    setFailed(false);
    void bridge.context({conversationId:conversation.id}).then(result=>{
      if(!active)return;
      if(result.ok)setContext(result.data);
      else {setFailed(true);toast.error('Não foi possível atualizar o contexto.');}
      setPending(false);
    },()=>{if(active){setFailed(true);setPending(false);toast.error('Não foi possível atualizar o contexto.');}});
    return ()=>{active=false;};
  },[bridge,conversation.id,open,attempt]);

  async function analyze(){
    if(running.current)return;
    running.current=true;
    setAnalyzing(true);

    try{
      const result=await bridge.briefing({conversationId:conversation.id});
      if(!live.current)return;
      if(result.ok)setBriefing(result.data);
      else toast.error('Não foi possível gerar a análise agora. Os registros estão disponíveis abaixo.');
    }catch{if(live.current)toast.error('Não foi possível gerar a análise agora. Os registros estão disponíveis abaixo.');}
    finally{running.current=false;if(live.current)setAnalyzing(false);}
  }

  const registration=context?.registration;
  const summary=context?.summary;
  const hasSources=!!context&&(!!registration||context.events.length>0||context.processes.length>0);
  const documents=context?.events.filter(event=>event.event==='document')??[];
  const records=context?.events.filter(event=>event.event!=='document')??[];

  return <aside className="context-panel messaging-context" aria-label="Contexto da conversa" id={id} aria-hidden={!open} inert={!open}>
    <div className="context-panel-content messaging-context-inner">
      <header className="context-panel-head">
        <div><h2>Contexto</h2><p>{conversation.contactName}</p></div>
        <IconButton size="sm" icon="close" variant="danger-hover" label="Fechar painel de contexto" onClick={onClose}/>
      </header>
      <div className="context-panel-list messaging-context-content" aria-busy={pending}>
        {failed&&<div className="context-empty">
          <Button className="w-auto" variant="text" onClick={()=>setAttempt(value=>value+1)}>Tentar novamente</Button>
        </div>}
        {!context&&!failed&&<SkeletonGroup label="Carregando contexto" className="context-skeleton">
          <Skeleton width="45%"/><Skeleton width="90%"/><Skeleton width="72%"/>
        </SkeletonGroup>}
        {context&&<>
          {registration&&<section className="messaging-context-registration">
            <h3>Cadastro de {registration.kind==='client'?'cliente':'lead'}</h3>
            <dl>
              <dt>{registration.document.replace(/\D/g,'').length===14?'CNPJ':'CPF'}</dt><dd>{registration.document}</dd>
              <dt>Status</dt><dd>{registration.status==='ativo'?'Ativo':'Inativo'}</dd>
              {registration.city&&<><dt>Cidade</dt><dd>{registration.city}</dd></>}
              {registration.unit&&<><dt>Unidade</dt><dd>{registration.unit}</dd></>}
              {registration.origin&&<><dt>Origem</dt><dd>{registration.origin}</dd></>}
              {registration.situation&&<><dt>Situação</dt><dd>{registration.situation}</dd></>}
              {registration.matterType&&<><dt>Tipo de ação</dt><dd>{registration.matterType}</dd></>}
            </dl>
          </section>}
          {hasSources?<>
            <section className="messaging-briefing" aria-busy={analyzing}>
              <header><h3>Análise da Sophia</h3>
                <IconButton size="sm" variant="primary" icon={briefing?'refresh':'sparkle'}
                  label={analyzing?'Analisando contexto':briefing?'Atualizar análise':'Analisar contexto'}
                  disabled={analyzing} onClick={()=>void analyze()}/>
              </header>
              {analyzing&&!briefing&&<SkeletonGroup label="Analisando o contexto do cliente" className="context-skeleton">
                <Skeleton width="93%"/><Skeleton width="80%"/><Skeleton width="48%"/>
              </SkeletonGroup>}
              {briefing?.points.length===0&&<p>Os registros consultados não trouxeram pontos para destacar.</p>}
              {briefing&&categories.map(([category,title])=>{
                const points=briefing.points.filter(point=>point.category===category);
                return points.length>0&&<section key={category} className="messaging-briefing-group"><h4>{title}</h4>
                  <ul>{points.map((point,index)=><li key={index}><p>{point.text}</p>
                    <small>{point.sources.map(source=>`${source.title} · ${dateFormat.format(new Date(source.date))}`).join(' / ')}</small>
                  </li>)}</ul>
                </section>;
              })}
            </section>
            <section className="messaging-context-records">
              <h3>Registros vinculados</h3>
              {context.processes.length>0&&<details><summary>Processos <span>{visibleCount(context.processes.length,summary?.process)}</span></summary>
                <ul className="messaging-context-processes">{context.processes.map(process=><li key={process.id}>
                  <strong>{process.action}</strong>
                  {process.number&&<p>{process.number}</p>}
                  <p>{[process.stage,process.activity,process.situation].filter(Boolean).join(' · ')}</p>
                </li>)}</ul>
              </details>}
              {documents.length>0&&<details open><summary>Documentos <span>{visibleCount(documents.length,summary?.document)}</span></summary>
                <ul className="context-events">{documents.map(item=><ContextEventItem key={item.id} item={item}/>)}</ul>
              </details>}
              {records.length>0&&<details><summary>Movimentações e demandas <span>{visibleCount(records.length,summary?summary.interaction+summary.demand:undefined)}</span></summary>
                <ul className="context-events">{records.map(item=><ContextEventItem key={item.id} item={item}/>)}</ul>
              </details>}
              {documents.length===0&&<p className="context-empty">Nenhum documento vinculado ao cadastro.</p>}
              {context.processes.length===0&&records.length===0&&<p className="context-empty">Nenhum processo, demanda ou movimentação registrado.</p>}
            </section>
          </>:<p className="context-empty">{context.link==='client'||context.link==='lead'?'O cadastro vinculado ainda não tem registros de contexto.':'A conversa não tem vínculo com cliente ou lead.'}</p>}
        </>}
      </div>
    </div>
  </aside>;
}
