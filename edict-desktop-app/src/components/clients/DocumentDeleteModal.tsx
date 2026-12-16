import {Modal} from '../Modal';

/** Exclusão de um ou mais documentos da pasta do cliente, também dos processos que os referenciam. */
export function DocumentDeleteModal({rows,busy,onConfirm,onClose}:{rows:{name:string}[]|null;busy:boolean;onConfirm():void;onClose():void}){
  const many=!!rows&&rows.length>1;
  return <Modal size="confirm" open={!!rows} title={many?`Excluir ${rows!.length} documentos?`:'Excluir documento?'} busy={busy} onConfirm={onConfirm} onClose={onClose}

  >
    <p className="confirm-subject">{many?`${rows!.length} documentos selecionados`:rows?.[0]?.name}</p>
    <p className="confirm-consequence">{`${many?'Os arquivos serão apagados':'O arquivo será apagado'} do armazenamento e de todos os processos que ${many?'os':'o'} referenciam.`}</p>
  </Modal>;
}
