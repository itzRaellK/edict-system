# Comercial online e continuidade com o externo

O usuário descreveu o comercial online como uma parte complementar ao comercial externo. O online entra em contato por chamadas no sistema chamado 3C e frequentemente agenda atendimento presencial para o externo realizar a visita e buscar o fechamento. A proposta é integrar o acompanhamento entre as equipes e oferecer apoio da IA com conhecimento sobre demandas e etapas do escritório.

Esta fase continua sendo de documentação e exploração. Não há integração executada nem novas tabelas ou campos definidos.

## Fluxo informado e continuidade proposta

Um caminho descrito é contato pelo online, conversa com a pessoa, agendamento presencial e continuidade pelo externo. O externo também capta diretamente, como registrado em [comercial externo e captação](03-comercial-externo-e-captacao.md). Não pressupor uma ordem única em que todo atendimento precise começar pelo online.

Proposta: as equipes utilizam o mesmo registro de lead ou cliente, respeitando as permissões, com histórico dos contatos e encaminhamentos. Uma mudança de equipe responsável pela próxima etapa não apaga a origem comercial nem o contexto já obtido. O setor principal dos colaboradores permanece cadastral.

Usar a palavra cliente em uma conversa comercial não deve converter automaticamente um lead. A conversão continua seguindo os critérios informados pelo usuário: enriquecimento cadastral, recebimento de documentos e assinatura dos contratos, podendo haver documentos pendentes.

## Informações para o atendimento presencial

Como possibilidade, o encaminhamento do online ao externo pode reunir identificação da pessoa, relato da conversa, motivo do atendimento, possíveis demandas, dúvidas, documentos já recebidos ou pendentes e acordos feitos durante o contato.

O agendamento pode registrar data, horário, local, responsável pelo atendimento e situação, inclusive alterações ou cancelamento. Esses são elementos para detalhamento posterior; o endereço e a agenda não são novas colunas aprovadas para o lead mínimo. A responsabilidade por marcar, confirmar e reagendar ainda será descrita.

O retorno do externo pode informar realização da visita, documentos recebidos, pendências e próxima atividade. As equipes consultam a continuidade autorizada do atendimento, evitando que o trabalho dependa de repetir verbalmente todo o contexto.

## Escuta e documentação das chamadas

O usuário propôs integrar o aplicativo ao 3C apenas para escutar e documentar sobre o lead ou cliente. Nesse recorte, o colaborador continua conduzindo a ligação; a integração não inclui falar com a pessoa, iniciar ou encerrar chamadas, nem controlar o discador.

O usuário especificou ElevenLabs para transcrição e duas saídas curtas ao final: documentação da conversa e feedback ao colaborador, com pontos fortes e melhorias. A obtenção e transcrição do áudio podem ocorrer durante a chamada ou a partir de gravação posterior, a depender da integração. A saída final solicitada não pressupõe intervenções em tempo real. Ver [transcrição e síntese das chamadas](06-transcricao-e-resumo-de-chamadas.md).

O nome 3C foi informado pelo usuário. Se for o 3C Plus, sua [página oficial para desenvolvedores](https://3cplusnow.com/desenvolvedores/) reúne documentação de APIs. O [guia oficial de webhooks](https://alo.3cplusnow.com/help/integra%C3%A7%C3%A3o-via-webhook-3c-plus-help-center) descreve eventos de conexão e criação do histórico de chamadas. Isso estabelece possibilidades de integração com eventos; não confirma que o áudio esteja disponível por esse mecanismo.

Confirmar o produto, versão, permissões e forma de acesso ao áudio antes de propor o desenho técnico. Disponibilidade de gravação, transcrição ou áudio ao vivo não foi verificada para a conta do escritório. Não fixar webhook, socket, captura local ou MCP como solução nesta etapa.

## Possibilidades de apoio da IA

| Momento | Apoio a explorar |
| --- | --- |
| Antes do contato | Reunir o histórico permitido e apresentar orientações para a etapa |
| Durante o atendimento | Consultar procedimentos e sugerir perguntas ou explicações ao colaborador |
| Após a chamada | Preparar resumo, apontar informações pendentes e sugerir próximos passos |
| No encaminhamento ao externo | Reunir o contexto da conversa e as informações do atendimento agendado |
| Após a visita | Organizar o retorno e as pendências para continuidade pelas equipes |

O conhecimento pode ser organizado por ramo, tipo de ação e etapa, com fontes e versões aprovadas pelo escritório. Sugestões precisam corresponder às informações disponíveis; não transformar suposições sobre a fala em fatos cadastrais ou promessas de resultado. O formato de revisão e registro das notas será detalhado depois.

Transcrições e resumos devem indicar sua origem na chamada e permitir distinguir o que foi dito, o que foi inferido e o que foi conferido pelo colaborador. A correspondência com o cadastro precisa ser validada quando houver dúvida; número de telefone isolado não identifica necessariamente uma única pessoa.

## Registros e histórico de movimentações

Contatos, notas e agendamentos são conceitos operacionais a explorar, separados do log técnico de movimentações. Não ampliar agora os campos mínimos do lead, nem definir tabelas próprias para esses conceitos antes de conhecer suas regras.

O log textual único pode registrar criação, edição ou exclusão de notas e agendamentos, além dos eventos da integração que vierem a ser necessários. O conteúdo do atendimento deve ficar acessível no registro operacional correspondente, sem depender de pesquisar o log de auditoria para continuar o trabalho. Arquivos de áudio não serão guardados como BLOB ou codificados em texto no log.

## Próximo ponto da conversa

O usuário detalhou o resultado desejado: transcrição com ElevenLabs e, ao final, dois textos breves, um sobre a conversa e outro sobre pontos fortes e melhorias do atendimento. Formato, fontes de conhecimento e critérios estão em [transcrição e síntese](06-transcricao-e-resumo-de-chamadas.md). A disponibilidade do áudio no 3C, a modalidade técnica e a organização interna do Drive continuam pendentes para outros momentos.
