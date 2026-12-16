import {documentCategories,type ClientDocument} from '../../../shared/client-documents';
import {Modal} from '../Modal';

export interface DocumentLinks {selected:Set<string>;options:ClientDocument[]}

/** Documentos de outras pastas do cliente referenciados pelo processo aberto, sem duplicar os arquivos. */
export function DocumentLinkModal({links,busy,onChange,onSubmit,onClose}:{links:DocumentLinks|null;busy:boolean;
  onChange(links:DocumentLinks):void;onSubmit():void;onClose():void}){
  return <Modal open={!!links} title="Referenciar documentos" size="text" busy={busy} onClose={onClose} onSubmit={onSubmit}
    submitLabel="Salvar referências" formClassName="folder-link-list">
    {links&&!links.options.length&&<p className="folder-empty">Não há documentos pessoais, do escritório ou financeiros para referenciar.</p>}
    {links?.options.map(item=><label key={item.id} className="user-flag">
      <input type="checkbox" checked={links.selected.has(item.id)} disabled={busy} onChange={event=>{
        const selected=new Set(links.selected);
        if(event.target.checked)selected.add(item.id);else selected.delete(item.id);
        onChange({...links,selected});
      }}/>
      {item.name}<small>{documentCategories.find(category=>category.id===item.category)?.label}</small>
    </label>)}
  </Modal>;
}
