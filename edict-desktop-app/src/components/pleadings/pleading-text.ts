import {formatLawsuit} from '../../../shared/cases';
import type {Pleading,PleadingSituation} from '../../../shared/pleadings';

export const situationLabels:Record<PleadingSituation,string>={new:'Nova',generating:'Escrevendo…',reviewing:'Em conferência',failed:'Não concluída',concluded:'Concluída'};
/** The number a process is known by: CNJ, else the protocol. */
export const processNumber=(row:Pick<Pleading,'lawsuitNumber'|'protocolNumber'>)=>row.lawsuitNumber?formatLawsuit(row.lawsuitNumber):row.protocolNumber??'Sem número';
const messages:Record<string,string>={
 unauthorized:'Sua sessão não está disponível. Entre novamente.',access_denied:'Sua sessão não permite esta ação.',validation:'Confira os dados da peça.',
 pleading_not_found:'Esta peça não existe mais.',pleading_running:'Esta peça já está sendo escrita.',pleading_concluded:'Esta peça já foi concluída.',
 pleading_base_missing:'Este tipo de peça ainda não tem o documento base.',pleading_without_documents:'O cliente não tem documentos que possam ser lidos. Envie os documentos na pasta dele e tente de novo.',
 pleading_without_draft:'A peça ainda não tem um rascunho.',pleading_draft_changed:'Outra pessoa salvou uma versão mais nova. Baixe a versão atual antes de enviar a sua.',
 pleading_file_invalid:'Escolha um documento do Word (.docx).',document_too_large:'O arquivo passa de 10 MB.',queue_busy:'A fila de peças está indisponível. Tente novamente em instantes.',
 run_timeout:'A escrita passou do tempo limite.',provider_limit:'O provedor de IA está com muitas solicitações. Tente novamente em instantes.',
 provider_billing_openai:'A OpenAI recusou o pedido por falta de crédito.',provider_billing_anthropic:'A Anthropic recusou o pedido por falta de crédito.',
 record_in_use:'Esta peça está em uso e não pode ser alterada.',
};
export const pleadingMessage=(code:string|null|undefined)=>messages[code??'']??'Não foi possível concluir a operação com a peça. Tente novamente.';
