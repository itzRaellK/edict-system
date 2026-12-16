import {toast} from '../toast';
import {useRef,useState} from 'react';
import {Button} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {Icon} from '../Icon';

export type DeletionState = 'pending' | 'failed' | 'complete';

export function useKnowledgeDeletion() {
  const {play}=useExperience();
  const operations=useRef(new Map<string,DeletionState>());
  const [states,setStates]=useState<ReadonlyMap<string,DeletionState>>(new Map());

  function transition(id:string,state:DeletionState) {
    operations.current.set(id,state);
    setStates(new Map(operations.current));
  }

  async function remove(id:string,request:()=>Promise<void>) {
    const current=operations.current.get(id);
    if(current==='pending'||current==='complete')return;
    transition(id,'pending');
    try {
      await request();
      transition(id,'complete');
      play('success');
    } catch {
      transition(id,'failed');
      toast.error('Não foi possível excluir.');
      play('error');
    }
  }

  return {states,remove};
}

export function KnowledgeDeletionFeedback({state,retry}:{state:DeletionState|undefined;retry:()=>void}) {
  if(state==='pending')return <span className="knowledge-deleting" role="status">Excluindo… <Icon name="refresh" className="sophia-deleting-spinner"/></span>;
  if(state==='failed')return <div className="knowledge-deleting"><Button variant="text" onClick={retry}>Tentar novamente</Button></div>;
  return null;
}
