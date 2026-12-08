import {useState} from 'react';
import type {RecordChange,RecordChangeDecision} from '../../../shared/sophia';
import {Button} from '../../design-system/primitives';

const actions={create:'Criar cadastro',update:'Salvar alterações',inactivate:'Inativar cadastro',delete:'Excluir definitivamente'};
const receipts={create:'Cadastro criado.',update:'Cadastro atualizado.',inactivate:'Cadastro inativado.',delete:'Cadastro excluído definitivamente.'};

export function RecordChangeCard({change,onDecision}:{change:RecordChange;onDecision(decision:RecordChangeDecision['decision']):Promise<string|null>}){
  const [busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null);
  const decide=async(decision:RecordChangeDecision['decision'])=>{
    setBusy(true);setError(null);
    try{setError(await onDecision(decision));}finally{setBusy(false);}
  };
  return <section className="sophia-record-change" aria-label="Proposta de alteração de cadastro">
    <strong>{actions[change.operation]} · {change.title}</strong>
    <dl>{change.details.map(({label,value})=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    {change.state==='pending'?<>
      <div className="sophia-record-actions" aria-busy={busy}>
        <Button className="w-auto" variant={change.operation==='delete'?'danger':undefined} disabled={busy} onClick={()=>void decide('apply')}>{actions[change.operation]}</Button>
        <Button className="w-auto" variant="text" disabled={busy} onClick={()=>void decide('discard')}>Descartar</Button>
      </div>
      {error&&<small className="sophia-record-error" role="alert">{error}</small>}
    </>:<small role="status">{change.state==='applied'?receipts[change.operation]:'Proposta descartada.'}</small>}
  </section>;
}
