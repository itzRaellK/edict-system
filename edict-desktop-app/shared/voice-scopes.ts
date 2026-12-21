/**
 * What the Sophia says, by voice, while she works: one catalog for every feature. A scope is a real moment of the work
 * (searching a client folder, treating files, saving to a folder...) with five phrases that fit only that moment; she
 * picks one at random so it does not sound repeated. The scope comes from what the backend reports is really running
 * (the capability id, or the stage of a long task), never from words of the request or from a timer: with no known
 * scope she stays silent. A new feature only adds its capability to ACTIVITY (and a scope, if none fits).
 */
export type VoiceScope=
 |'called'|'understanding'|'organization'|'searching_documents'|'opening_document'|'reading_files'
 |'received_treat'|'received_store'|'treating'|'organizing'|'saving'|'memory'|'knowledge'|'history'
 |'waiting_other'|'cancelling'|'thanks'|'goodbye'|'counting';

interface ScopeDefinition {
 phrases:readonly [string,string,string,string,string];
 /** Long work: after saying it she goes on in the background and listens again. */
 long?:boolean;
}

export const VOICE_SCOPES:Record<VoiceScope,ScopeDefinition>={
 // Called by name: she says she is listening.
 called:{phrases:['Oi! Pode falar.','Oi, tô te ouvindo.','Sim? Pode falar.','Oi! Diga.','Oi, pode dizer.']},
 // Right after a request, before any real work is known: neutral, promises nothing.
 understanding:{phrases:['Um segundo.','Só um instante.','Deixa eu ver.','Hum, um segundo.','Tá, só um momento.']},
 organization:{phrases:['Vou olhar no cadastro da equipe.','Deixa eu conferir no cadastro.','Um segundo, vou ver no sistema.','Consultando a equipe, só um instante.','Vou checar isso no cadastro.']},
 searching_documents:{phrases:['Vou procurar na pasta do cliente.','Procurando os documentos, um segundo.','Deixa eu achar na pasta.','Um instante, estou procurando o documento.','Vou dar uma olhada na pasta.']},
 opening_document:{phrases:['Abrindo o documento.','Vou abrir o documento, um segundo.','Deixa eu olhar o documento.','Estou abrindo aqui.','Só um instante, vou ver o conteúdo.']},
 reading_files:{long:true,phrases:['Estou lendo os arquivos.','Lendo os documentos agora.','Deixa eu ler os arquivos, um segundo.','Estou lendo o que você mandou.','Lendo aqui, só um instante.']},
 received_treat:{long:true,phrases:['Recebi os arquivos, vou tratar agora.','Recebi, já vou começar o tratamento.','Chegaram os arquivos, vou tratar.','Recebi tudo, começando o tratamento.','Arquivos recebidos, vou tratar agora.']},
 received_store:{long:true,phrases:['Recebi os arquivos, vou guardar na pasta.','Recebi, já vou guardar.','Chegaram os arquivos, vou guardar na pasta.','Recebi tudo, guardando na pasta.','Arquivos recebidos, vou guardar agora.']},
 treating:{long:true,phrases:['Estou tratando os documentos.','Tratando os arquivos, só um instante.','Agora estou tratando os documentos.','Estou ajustando os arquivos.','Tratamento em andamento, já termino.']},
 organizing:{long:true,phrases:['Estou organizando tudo.','Quase lá, organizando os documentos.','Organizando aqui, só um instante.','Estou terminando de organizar.','Só organizando, já termino.']},
 saving:{long:true,phrases:['Agora estou guardando na pasta do cliente.','Guardando os documentos na pasta.','Estou enviando para a pasta do cliente.','Só um instante, estou completando o envio.','Enviando para a pasta, já termino.']},
 memory:{phrases:['Deixa eu ver nas memórias.','Vou conferir o que você me pediu para lembrar.','Um segundo, olhando nas memórias.','Consultando as memórias.','Vou ver se tenho isso anotado.']},
 knowledge:{phrases:['Vou ver o procedimento do escritório.','Deixa eu consultar o treinamento.','Um segundo, olhando o passo a passo.','Consultando o que o escritório ensinou.','Vou checar a orientação do escritório.']},
 history:{phrases:['Deixa eu lembrar o que conversamos.','Vou rever nossa conversa.','Um segundo, olhando o que falamos.','Conferindo nossa conversa.','Vou ver o que você me disse antes.']},
 counting:{phrases:['Vou contar aqui.','Deixa eu fazer essa conta.','Um segundo, conferindo os números.','Vou olhar os cadastros.','Só um instante, somando aqui.']},
 waiting_other:{phrases:['Vou esperar o outro pedido terminar.','Assim que o outro terminar, eu sigo.','Esperando o pedido anterior, só um instante.','Vou aguardar o que está em andamento.','Primeiro termino o outro, já continuo.']},
 cancelling:{phrases:['Cancelando.','Tá, vou cancelar.','Certo, cancelando o pedido.','Ok, parando isso.','Certo, já cancelo.']},
 thanks:{phrases:['Por nada! Até mais.','Imagina! Até logo.','De nada! Até mais.','Por nada, até a próxima.','Imagina, qualquer coisa me chama.']},
 goodbye:{phrases:['Tchau! Até mais.','Até logo!','Tchau, até a próxima.','Até mais!','Tchau! Qualquer coisa me chama.']},
};

/** Capability (tool or agent id) → scope. Capabilities not listed say nothing while they run. */
const ACTIVITY:Record<string,VoiceScope>={
 client_folder_find:'searching_documents',client_folder_open:'opening_document',document_read:'opening_document',document_search:'opening_document',
 client_folder_save:'saving',document_prepare:'treating',document_quality:'treating',
 organizational_knowledge:'organization',query_organization:'organization',get_my_organization:'organization',
 personal_memory:'memory',memory_read:'memory',memory_suggestion:'memory',
 find_training:'knowledge',read_training:'knowledge',trained_task:'knowledge',
 record_statistics:'counting',conversation_history:'history',request_wait:'waiting_other',request_cancel:'cancelling',
};
/** Stages reported inside long tasks (no capability id): reading, treating, organizing, saving. */
const STAGE:Partial<Record<string,VoiceScope>>={
 opening_document:'opening_document',reading_document:'reading_files',checking_document:'treating',
 consolidating:'organizing',saving_documents:'saving',
};

/** The scope of what the backend reports is running now, or null when nothing known fits. */
export function scopeOf(progress:{stage:string;activity?:string}|undefined):VoiceScope|null{
 if(!progress)return null;
 return (progress.activity?ACTIVITY[progress.activity]:undefined)??STAGE[progress.stage]??null;
}
export const pickPhrase=(scope:VoiceScope)=>{const list=VOICE_SCOPES[scope].phrases;return list[Math.floor(Math.random()*list.length)]!;};
/** Every phrase of the catalog, made once and kept on this computer. */
export const KEPT_PHRASES=Object.values(VOICE_SCOPES).flatMap(scope=>[...scope.phrases]);
