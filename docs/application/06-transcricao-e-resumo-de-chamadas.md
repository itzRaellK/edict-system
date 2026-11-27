# Transcrição e síntese das chamadas comerciais

O usuário quer transcrever as conversas com ElevenLabs, distinguir os participantes e analisar o atendimento para produzir, ao final, duas saídas em texto: um registro objetivo da conversa e um feedback para o colaborador, destacando pontos fortes e melhorias. Ambos devem ser curtos, claros, diretos e organizados, sem texto excessivo.

Este documento detalha a intenção e propõe formatos para discussão. Não há integração, modelo de análise, esquema de armazenamento ou fluxo de publicação implementado.

## Fluxo proposto

1. Obter o áudio autorizado da chamada no 3C, por um mecanismo ainda a verificar.
2. Transcrever com ElevenLabs e distinguir as falas dos participantes.
3. Associar os papéis de colaborador e cliente ou lead usando o contexto disponível da chamada, mantendo dúvidas de identificação explícitas.
4. Analisar a transcrição com um modelo de linguagem e as orientações aprovadas do escritório.
5. Ao encerrar, produzir o registro do atendimento e o feedback em textos separados e concisos.

A saída final após a chamada está definida na intenção do usuário. Transcrever em fluxo durante a ligação ou processar uma gravação depois continua sendo uma escolha técnica em aberto; não é necessário apresentar intervenções ao vivo para atender ao formato solicitado.

## Papel da ElevenLabs

A [documentação de transcrição da ElevenLabs](https://elevenlabs.io/docs/overview/capabilities/speech-to-text) apresenta recursos para áudio gravado e em tempo real, com identificação de falantes e marcações de tempo conforme o modelo e a modalidade. ElevenLabs é a preferência informada para transcrição. A condensação e o feedback são uma etapa de análise proposta, cujo modelo ainda será escolhido.

A [separação de falantes](https://elevenlabs.io/docs/eleven-api/guides/how-to/speech-to-text/realtime/diarization) atribui rótulos às falas; em processamento ao vivo, esses rótulos podem ser provisórios ou não resolvidos. Distinguir duas vozes não comprova a identidade cadastral de cada pessoa. O vínculo com colaborador e cliente deve considerar os dados da chamada, com revisão quando houver ambiguidade.

Não foi verificado o fornecimento do áudio pelo 3C usado pelo escritório. A escolha da transcrição não resolve, por si, essa dependência.

## Registro objetivo da conversa

Proposta de formato: de quatro a seis linhas curtas, omitindo campos sem informação relevante. Não reproduzir toda a transcrição nem repetir o cadastro pessoal em cada resumo.

- **Assunto:** motivo principal do contato e relato necessário à continuidade.
- **Esclarecimentos:** dúvidas, respostas e informações relevantes.
- **Combinado:** compromisso ou encaminhamento efetivamente acertado.
- **Pendências:** o que falta e quem deverá agir, quando informado.
- **Próximo passo:** atividade, responsável e data ou prazo mencionados.

Manter como relato o que foi declarado pela pessoa. Não registrar uma hipótese do agente como confirmação, nem inventar horários, promessas, documentos recebidos ou agendamentos. Quando uma informação essencial não estiver clara, usar uma indicação curta de pendência de confirmação.

Esse registro serve à continuidade entre online e externo, vinculado ao lead ou cliente e ao atendimento correspondente. Uma nova tentativa ou chamada precisa manter sua própria origem, sem sobrescrever silenciosamente o histórico anterior.

## Feedback para o colaborador

Proposta de formato: um ou dois pontos fortes e uma ou duas melhorias prioritárias. Cada melhoria deve sugerir uma ação prática. A quantidade é um limite de concisão, não uma obrigação de preencher itens sem evidência.

Os critérios podem abranger clareza das explicações, perguntas pertinentes, confirmação do entendimento, tratamento das dúvidas e definição do próximo passo. Regras específicas dependem dos procedimentos e materiais aprovados pelo escritório.

Apontar comportamentos observáveis na conversa, com trecho ou marcação de tempo disponível para conferência. Exemplos: explicou a próxima etapa em linguagem simples; confirmou o horário; deixou uma pergunta sem resposta; encerrou sem combinar o retorno. Não atribuir personalidade, intenção ou estado emocional com base no timbre ou tom de voz. Dados ambíguos de falantes não devem sustentar uma crítica ao colaborador.

Os pontos fortes precisam ser tão concretos quanto as melhorias. Não gerar elogios genéricos nem críticas apenas para completar o formato. Não há proposta de nota automática, ranking ou decisão administrativa sobre desempenho.

## Exemplo fictício das duas saídas

Registro do atendimento:

> Assunto: pessoa solicitou atendimento presencial e perguntou quais documentos levar.
> Combinado: atendimento na quinta-feira às 14h.
> Pendência: confirmar o endereço do encontro.
> Próximo passo: repassar a confirmação ao externo responsável.

Feedback:

> Ponto forte: explicou a próxima etapa e confirmou o horário com a pessoa.
> Melhoria: confirmar também o endereço antes de encerrar.

O exemplo mostra apenas o formato; não corresponde a uma chamada real nem estabelece o roteiro de todos os atendimentos.

## Registros e acesso

A transcrição, o resumo do atendimento e o feedback têm finalidades distintas. Podem manter vínculo com a mesma chamada, com acesso controlado por permissões. Quem pode consultar o feedback e por quanto tempo áudio e transcrição serão mantidos ainda será discutido.

A exibição principal deve priorizar os dois textos curtos. Trechos de apoio e transcrição podem ser consultáveis para conferência, conforme a política que vier a ser definida. Um texto curto precisa preservar o que é necessário à próxima etapa.

O log textual de movimentações pode registrar criação, edição ou exclusão desses registros, sem receber áudio como BLOB ou repetir toda a transcrição em cada movimentação. O formato operacional e as regras de revisão ou publicação ainda serão definidos.

## Reutilização no atendimento presencial

Em 27/11/2026, o usuário também descreveu áudios e vídeos coletados pelo externo, com transcrição e pontos de interesse anexados em texto para análise. A preferência por ElevenLabs pode ser reaproveitada nesse fluxo. O contexto deve preservar a origem de cada relato. Ver [visita externa e contexto para análise](07-visita-externa-documentos-e-contexto.md). O feedback de desenvolvimento do colaborador foi pedido para chamadas; não se presume que toda gravação de campo precise gerar essa avaliação.
