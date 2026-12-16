import type {ChosenFile} from '../../../shared/client-documents';
import {Button} from '../../design-system/primitives';
import {Modal} from '../Modal';

export interface DocumentSending {files:ChosenFile[];section?:string}

/** Escolha ao soltar arquivos na pasta: tratar pela Sophia e salvar, ou só enviar como estão. */
export function DocumentSendModal({sending,onSend,onTreat,onClose}:{sending:DocumentSending|null;onSend():void;onTreat():void;onClose():void}){
  return <Modal open={!!sending} title="Enviar documentos" size="short" onClose={onClose}
    footer={<><Button variant="text" onClick={onSend}>Só enviar</Button><Button onClick={onTreat}>Tratar e salvar</Button></>}>
    <p>{sending?.files.length===1?sending.files[0]!.name:`${sending?.files.length??0} arquivos`}</p>
    <p>Tratar e salvar: a Sophia junta frente e verso, corrige a rotação, converte em PDF e guarda cada documento na pasta certa, com o contexto lido. Os arquivos que não são PDF nem imagem vão como estão.</p>
    <p>Só enviar: guarda os arquivos como estão{sending?.section?' nesta pasta':''}.</p>
  </Modal>;
}
