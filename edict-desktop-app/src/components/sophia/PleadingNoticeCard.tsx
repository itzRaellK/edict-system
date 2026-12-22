import {lazy,Suspense,useCallback,useState} from 'react';
import type {PleadingNotice} from '../../../shared/sophia';
import {Button} from '../../design-system/primitives';
import {Icon} from '../Icon';

const PleadingEditorModal=lazy(async()=>({default:(await import('../pleadings/PleadingEditorModal')).PleadingEditorModal}));

/**
 * The pleading of a notice in the chat: what, of whom, which process, how it stands, and "Abrir", which shows the Word
 * editor right here (the same one of Peças). A failed run has nothing to open: the notice says to ask again.
 */
export function PleadingNoticeCard({notice}:{notice:PleadingNotice}){
 const [open,setOpen]=useState(false),[opened,setOpened]=useState(false),close=useCallback(()=>setOpen(false),[]);
 const ready=notice.situation==='reviewing';
 return <section className="sophia-pleading-card" data-tone={ready?undefined:'danger'} aria-label={`Peça: ${notice.type} de ${notice.client}`}>
  <Icon name="document"/>
  <div>
   <strong>{notice.type} · {notice.client}</strong>
   <small>Processo {notice.process} · {ready?(notice.action==='creation'?'Pronta para revisar':'Correção pronta para revisar'):'Falhou'}
    {ready&&notice.pendingCount?` · ${notice.pendingCount} ${notice.pendingCount===1?'ponto':'pontos'} para conferir`:''}</small>
  </div>
  {ready&&<Button className="w-auto" text="Abrir" onClick={()=>{setOpened(true);setOpen(true);}}/>}
  {opened&&<Suspense fallback={null}><PleadingEditorModal id={notice.id} open={open} onClose={close}/></Suspense>}
 </section>;
}
