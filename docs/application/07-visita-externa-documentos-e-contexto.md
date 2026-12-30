# Visita externa e preparação do contexto para análise

Registro em 27/11/2026. O usuário descreveu a próxima etapa do fluxo: o comercial externo vai ao endereço, documenta o atendimento, tira fotos, prepara contratos e recebe documentos e outros arquivos. Esse material segue para a pasta do cliente para análise. O objetivo é automatizar sua identificação, organização por unidade e consolidação em um contexto textual útil ao setor responsável.

O fluxo continua em descoberta. Este registro não implementa integrações, define tabelas ou fixa nomes de pastas e arquivos.

## Coleta durante o atendimento

As entradas podem incluir fotos de documentos, arquivos já digitalizados, contratos, PDF, DOCX, anotações, áudios e vídeos. O usuário quer permitir que o colaborador envie o material pelo aplicativo e que o processamento seja iniciado a partir desse envio ou da captura disponibilizada à aplicação.

O atendimento pode partir de agendamento do comercial online ou de captação direta. O contexto anterior deve continuar acessível conforme as permissões. O usuário definiu mobile como plataforma prevista principalmente para o comercial externo em campo, com desenvolvimento posterior ao desktop. Dispositivos específicos e comportamento sem conexão ainda não foram definidos. Ver [mobile](../reference/platforms/mobile/readme.md).

Preparar um contrato pode envolver preenchimento a partir de modelos do escritório, como possibilidade a detalhar. Contrato preparado, documento recebido e contrato assinado são estados diferentes; o sistema precisa preservar o que foi informado ou conferido, sem assumir assinatura a partir da simples existência do arquivo.

## Organização automática desejada

1. Associar o lote recebido ao cliente ou lead e à unidade do atendimento, conforme os acessos autorizados.
2. Identificar o tipo de material e extrair as informações relevantes quando legíveis ou transcritíveis.
3. Aplicar o padrão de nomes adequado ao tipo de documento e à identificação do titular.
4. Localizar a pasta existente do cliente no destino configurado para a unidade; criar a pasta quando necessário.
5. Enviar os arquivos e os textos derivados ao local correto, mantendo referências entre eles.
6. Preparar o contexto consolidado e as pendências para encaminhamento à análise.

Essas etapas descrevem a automação desejada. A pasta de destino deve seguir a estrutura já usada pelo escritório. Ainda não está definido se as unidades possuem pastas em um mesmo Drive compartilhado ou Drives distintos, nem quais subpastas existem por cliente ou tipo de material.

O destino deve vir do cadastro e da configuração da unidade autorizada. A classificação pelo modelo não deve escolher livremente qualquer pasta. Identificação contraditória, documento de outro titular ou conteúdo pouco legível exigem um estado de pendência para conferência, sem enviar silenciosamente à pasta de outra pessoa.

## Identificação e nomes de documentos

O usuário destacou que nomes corretos são essenciais para localizar os arquivos. O padrão real de nome, CPF, tipo de documento, datas e eventuais complementos ainda será apresentado. Não há novo padrão de nomenclatura definido.

Como proposta, guardar a referência do arquivo, seu nome original, o nome organizado e sua origem no atendimento. Evitar sobrescrever documentos diferentes apenas porque receberam o mesmo nome. Materiais novos, novas versões e repetição do mesmo envio precisam ser distinguidos.

Repetir uma tentativa de upload após falha não deve criar outra pasta do mesmo atendimento ou duplicar o material já confirmado. O sistema precisa distinguir recebido, em processamento, enviado e pendente ou com falha, como estados a detalhar, sem informar conclusão antes de confirmar o destino.

## Áudios, vídeos e pontos de interesse

A preferência por ElevenLabs para transcrição, já registrada para as chamadas, pode ser reaproveitada na proposta para áudios da visita. Para vídeos com fala, avaliar a extração e transcrição do áudio, mantendo o vínculo com o material de origem. Não está definido um modelo para interpretar imagens ou processar os demais formatos.

O texto derivado deve reunir os pontos pertinentes à análise: relato da pessoa, acontecimentos, datas mencionadas, dúvidas, condições pessoais declaradas, renda informada, dificuldades relatadas e documentos citados. Esses dados devem ser extraídos da fala ou do conteúdo documental, sem estimar renda, condição de saúde ou dificuldades pela aparência da pessoa ou de fotografias.

Vincular cada síntese ao áudio, vídeo ou documento correspondente e, quando disponível, ao trecho ou tempo de referência. A transcrição completa e o resumo têm finalidades distintas; o texto enviado para análise deve priorizar os pontos relevantes. Formato do anexo textual e retenção dos originais ainda serão detalhados.

## Contexto unificado do cliente

Proposta: reunir os dados autorizados do cadastro, o histórico do online, as observações da visita, o conteúdo extraído dos documentos e os pontos de interesse das transcrições. Um resumo geral apresenta o caso; as fontes continuam disponíveis para conferência.

| Parte do contexto | Conteúdo a explorar |
| --- | --- |
| Identificação e atendimento | Cliente ou lead, unidade, origem e responsável pela visita |
| Relato e acontecimentos | O que foi contado, datas e sequência dos fatos relevantes |
| Situação pessoal informada | Renda, dificuldades e outras informações pertinentes declaradas ou documentadas |
| Documentação | Material recebido, localização e condições de leitura |
| Pendências e divergências | Dados ausentes, informações conflitantes e documentos a complementar |
| Encaminhamento | Pontos que precisam de avaliação e próximos passos informados |

Indicar se uma informação foi relatada, extraída de documento ou conferida por alguém. Informações divergentes, por exemplo rendas referentes a períodos distintos, precisam preservar fonte e data; não escolher um valor sem explicação. Atualizações devem enriquecer o contexto com histórico, sem apagar silenciosamente o relato anterior.

Esse contexto é mais amplo que o cadastro mínimo do lead. Não implica acrescentar esses campos à tabela inicial nem enviar todo o acervo a cada chamada do modelo. Sua representação e consulta ainda serão definidas.

## Preparação de possibilidades para análise

O usuário deseja que esse conjunto ajude a identificar quais tipos de demandas podem ser avaliados para a situação. Como proposta, o agente cruza o contexto documentado com o catálogo de ramos, tipos de ação e orientações aprovadas e vigentes do escritório.

Cada possibilidade pode apresentar o ramo e tipo de ação sugeridos, quais fatos e documentos a sustentam, quais informações faltam e quais critérios precisam de conferência. O resultado é uma triagem para o responsável pela análise, preservando a distinção entre possibilidade sugerida e conclusão validada. Não há catálogo de ações ou critérios jurídicos concretos definido nesta etapa.

## Possibilidades da integração com Drive

A API do Google Drive documenta [criação de pastas](https://developers.google.com/workspace/drive/api/guides/folder), [envio de arquivos](https://developers.google.com/workspace/drive/api/guides/manage-uploads) e [suporte a Drives compartilhados](https://developers.google.com/workspace/drive/api/guides/enable-shareddrives). Esses recursos sustentam a possibilidade de implementar o fluxo; configuração por unidade, credenciais e acesso aos destinos ainda precisam ser estabelecidos.

O histórico textual pode registrar classificação, envio e criação de pasta, sem guardar arquivos binários no log. A integração deve registrar o resultado efetivo: falha de envio e conclusão de upload são acontecimentos distintos. Excluir um cadastro do banco não deve ser interpretado automaticamente como autorização para apagar sua pasta e seus arquivos; essa relação ainda será discutida.

## Próximo detalhe do fluxo

Conhecer a estrutura real por unidade e o padrão de nomes dos documentos. Essas informações permitirão detalhar o destino e a organização automática, antes de definir tabelas ou implementar a integração.
