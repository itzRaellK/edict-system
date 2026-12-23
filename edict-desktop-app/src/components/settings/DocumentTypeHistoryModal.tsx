import type {DocumentTypeHistoryItem} from '../../../shared/document-types';
import {Modal} from '../Modal';

const actions:Record<string,string>={created:'Criado',updated:'Alterado',inactivated:'Inativado',reactivated:'Reativado',deleted:'Excluído'};
const parts:Record<string,string>={document_types:'Tipo',document_type_aliases:'Sinônimo',document_type_markers:'Frase de reconhecimento',document_type_settings:'Configuração'};

/** Histórico permanente de um tipo de documento: quem mudou o quê, quando, com o antes e o depois dos campos alterados. */
export function DocumentTypeHistoryModal({name,items,loading,onClose}:{name:string|null;items:DocumentTypeHistoryItem[];loading:boolean;onClose():void}){
  return <Modal open={name!==null} title={`Histórico: ${name??''}`} size="text" loading={loading} onClose={onClose}>
    {items.length?<ol className="document-type-history">{items.map(item=><li key={item.id}>
      <p className="document-type-history-head">{new Date(item.occurred_at).toLocaleString('pt-BR')} · {parts[item.source_table]??item.source_table} {(actions[item.event_type]??item.event_type).toLocaleLowerCase('pt-BR')} · {item.actor}</p>
      <pre className="document-type-history-content">{item.content}</pre>
    </li>)}</ol>:!loading&&<p className="settings-empty">Nenhuma alteração registrada.</p>}
  </Modal>;
}
