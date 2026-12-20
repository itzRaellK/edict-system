# Sophia: persona, entradas, respostas e contexto

Definição de 01/12/2026. Implementação no edict-backend e desktop; web/mobile ainda são projetos reservados.

## Identidade

Sophia é a coordenadora do Edict: próxima, calorosa, energética, natural e objetiva. Pode conversar sobre cotidiano, organização do escritório, ideias e perguntas gerais, com piadas e bom humor adequados. Evitar entusiasmo forçado, bajulação, respostas engessadas, emojis excessivos e repetir o nome da pessoa. Não fingir experiências humanas.

O tom não altera acesso ou confiabilidade. Fatos específicos vêm dos especialistas; fatos do chat são tratados como informação do usuário. Especialistas são capacidades/fluxos focados, não personagens diferentes.

Instruções em [sophia-persona.ts](../../edict-backend/src/agents/sophia-persona.ts); contrato em [sophia-contract.ts](../../edict-backend/src/agents/sophia-contract.ts).

## Entrada e coordenação

Desktop envia conversationId, requestId e message. A sessão validada determina a identidade; o banco fornece o histórico. Não aceitar modelo, papéis, mensagens system ou transcrição montada pelo cliente.

LangGraph prepara memória, solicita decisão estruturada, executa especialistas conhecidos e retorna à coordenação. O Agente de Conhecimento Organizacional consulta perfis, colegas, equipes e lideranças em qualquer setor/unidade; há também busca textual na própria conversa. Contrato: [pesquisa organizacional](15-pesquisa-organizacional-sophia.md). Fluxos jurídicos, OCR, Backblaze e demais skills exigem implementação específica. A análise documental automática da base anterior foi retirada.

Sophia pode responder diretamente a saudações, conversa cotidiana e informações gerais. Dados e ações do sistema exigem capacidades disponíveis e autorizadas. Referências devem pertencer às fontes efetivamente fornecidas.

## Resposta pública

Envelope: version, conversationId, requestId, kind, text, sources e handoff. text é a fala natural. kind indica resposta, esclarecimento, indisponibilidade, rascunho de encaminhamento ou erro. Delegações são internas; uma intenção nunca prova ação concluída.

Structured Outputs e validação no backend controlam formato, regras e referências. A interface mostra texto rolável à frente do cubo e eventual rascunho marcado como não enviado. Fontes estruturadas continuam no contrato e na validação, sem linha técnica visível abaixo da resposta. Preserva temas/componentes e escala 15/12/10. Processamento real altera o estado do cubo; sucesso/erro usam os feedbacks existentes.

O desktop renderiza Markdown nas respostas da Sophia e nas propostas expandidas, com títulos, listas, ênfase, citações e código na escala do chat. A exibição preserva o texto original no histórico e na cópia. Nas mensagens do usuário, o texto aparece como foi escrito. HTML é ignorado, links aparecem como texto e imagens externas ficam representadas pela descrição.

## Separação e memória

sophia.conversations pertence a users.users; sophia.messages guarda a sequência canônica e a resposta estruturada. Um novo chat não herda fatos dos outros. O dono é verificado pelo backend, sem ACL configurável por registro.

Originais permanecem salvos. O modelo recebe resumo incremental e janela recente limitada por caracteres/turnos em settings.ts. A Sophia usa o nível `strong` e o resumo usa `fast` (`FLOW_MODELS`), no provedor de `MODEL_PROVIDER`. Resumo é memória derivada e pode perder detalhes; a busca no histórico permite conferir os originais da própria conversa. Não há memória global implícita.

Um chat tem uma resposta pendente; outros chats podem progredir. IDs idempotentes recuperam resultados gravados sem gerar novamente após timeout de rede. Histórico fica no Supabase; jobs no Redis. Não existe checkpointer durável ou retomada automática de uma chamada paga interrompida.

Até 100 conversas e até 20 mensagens por página. Conversas, mensagens enviadas, pastas e vínculos persistem no Supabase; o cache visual e o rascunho em digitação ficam só na janela. O histórico carrega automaticamente ao rolar para cima, mantendo a posição de leitura.

Todas as tabelas seguem status active/inactive, datas/autores de criação, atualização e inativação. Movimentos geram audit imutável. Excluir conversa faz inativação; não há hard delete na interface.

## Encaminhar uma conclusão

Direção solicitada: Israel escolhe uma conclusão e pede envio ao João; João recebe mensagem da Sophia com Israel identificado como origem. Compartilhar o contexto escolhido não abre toda a conversa original.

Neste incremento, Sophia prepara somente rascunho estruturado: destinatário informado, resumo e IDs de origem. Estado draft e indicação explícita de que ainda não foi enviado. Não há entrega ou notificação simulada.

Entrega futura precisa resolver o destinatário real, preservar autoria/escopo, gravar mensagem recebida e recibo, e notificar. Não inferir pessoa apenas por nome, copiar todo o chat ou afirmar envio sem executor. Schemas notifications/timeline não foram criados antecipadamente.

## Execução

Chave OpenAI permanece no Vault e é lida somente no backend. Electron guarda a sessão no processo principal e expõe operações específicas pelo preload. Destino do desktop: 127.0.0.1:3100, a API do backend no Docker local, sem domínio ou acesso público.

Compose operacional edict-backend: API, worker e Redis. Execução local: [ambiente do backend](14-ambiente-backend-local.md). [Operação e validação](../../edict-backend/readme.md), [estrutura SQL](../database/supabase/sophia/readme.md).


## Contexto organizacional e primeiro subagente - 02/12/2026

A preparacao no banco entrega perfil autorizado, historico do chat e contexto organizacional atual, sem gravar uma copia dos cadastros. Sophia recebe nome, cargo, setor/unidade, flags e listas de lideres/gestores como fatos deste turno, com fonte organization:current_user; identificadores internos e dados de RH nao sao enviados nesse bloco. A fonte e atualizada a cada turno e nao amplia permissoes. Lider e da mesma unidade e setor; gestor e da mesma unidade. Admin nao equivale a essas flags. Listas vazias/multiplas liderancas sao preservadas.

RPC e ferramenta de leitura. O subagente organization e um fluxo LangGraph separado: seleciona ferramentas conforme o objetivo, consulta os resultados e conclui com fontes. get_my_organization reutiliza o contexto preparado; query_organization pesquisa perfis, integrantes, lideranças, unidades e setores por referências verificadas. Reutiliza o snapshot autorizado preparado no mesmo turno. Resposta simples de identidade pode ser dada pela Sophia em uma chamada Terra; analise delegada usa Sol e retorna a Sophia. conversation_history continua ferramenta, sem ser confundida com um agente. Fontes apos consultas sao obrigatorias inclusive em limitacoes; consulta bem-sucedida com lista vazia nao e falha de acesso.

API registra/prepara/conclui por funcoes transacionais curtas de sophia. Finalizacao e audit sao atomicos. A interface recebe conclusao por uma requisicao de status com wait=true, acordada por QueueEvents, limitada a oito segundos e com nova validacao de acesso antes do conteudo. Nao ha streaming parcial do JSON/texto do modelo nesta etapa. Retry/reconexao continuam recuperando a resposta persistida sem gerar novamente.


## Português e apresentação profissional — 02/12/2026

Foi identificado um trecho não latino na própria resposta gerada, sem caractere de substituição ou evidência de mojibake. A persona passou a orientar revisão de ortografia, acentuação, concordância e misturas involuntárias de idiomas/alfabetos, preservando nomes e citações necessários. Também distingue cargo profissional de papel de acesso. Não há segunda chamada para reescrever respostas, filtro destrutivo de caracteres ou alteração de histórico.

A revisão foi publicada com autorização explícita na release 20261202-nav-ptbr-3198d1ee609a do edict-backend. Contexto organizacional e especialistas existentes não foram ampliados: cargo/contrato adicionados ao formulário não são enviados automaticamente ao modelo. A revisão posterior de pesquisa organizacional está documentada em 15-pesquisa-organizacional-sophia.md; nenhuma alteração foi feita no Nextadv.

## Pesquisa entre pessoas e unidades — 02/12/2026

O conteúdo profissional usa um contrato comum, sem papel/role ou permissões. Cargo vem da FK existente em job_positions. O especialista utiliza ferramentas tipadas e até três rodadas de consulta/raciocínio, com referências verificadas, homônimos, escopos explícitos, contagem e paginação de vinte. Nomes aceitam acentos/caixa e caracteres literais; listas parciais não são apresentadas como completas. Contexto próprio continua preparado junto da execução, permitindo resposta simples em uma chamada da Sophia. Ver contrato completo em [pesquisa organizacional](15-pesquisa-organizacional-sophia.md).

Estado da pesquisa organizacional de 02/12/2026: aplicada no Supabase e publicada com aprovação explícita na release 20261202-organization-48c287c4ea43. Banco, fila, contrato profissional e preservação dos recursos alheios conferidos.

## Saudação próxima — publicada em 02/12/2026

A persona orienta cumprimentar pelo primeiro nome autenticado, com variação natural como Oi/Olá/Hey/Fala, evitando repetir uma abertura genérica. Calor e informalidade acompanham o tom da conversa; não repetir saudação a cada resposta. Apelidos profissionais como dev/advogado exigem cargo/profissão confirmados, nunca inferência por setor TI ou papel Admin. Não usar exemplos de nomes do prompt como identidade real.

39 testes locais aprovados e uma chamada real ao modelo com identidade inteiramente fictícia confirmaram saudação pelo primeiro nome sem inventar profissão. Nenhuma conversa ou dado pessoal real foi enviado/gravado nesse diagnóstico. Imagem `20261202-nav-chat-93a942ccfb76` publicada na VPS após aprovação explícita do usuário. Somente API/worker do Edict foram recriados; banco, fila, nova persona e autenticação conferidos. Redis e os recursos dos 19 containers de outros projetos preservados. Nenhuma mudança de banco é necessária para esta revisão.

## Conversa sem roteiro — publicada em 02/12/2026

Persona revisada para acompanhar o conteúdo em vez de abrir todas as respostas com bordões: primeiro nome no cumprimento inicial, sem vocativo repetido. Remove instruções de entusiasmo automático e orienta evitar autodepreciação, promessas de uma resposta melhor, elogios à própria piada e pedidos de aprovação depois de responder. Crítica deve mudar a abordagem, sem concordância teatral. Humor não recebe emojis para indicar risada; tom informal não exige intimidade ou inventar profissão.

Diagnósticos com histórico e identidade fictícios observaram respostas sem repetição de nome ou comentários sobre o próprio desempenho; um pedido simples de recado recebeu somente a frase pedida. Isso valida exemplos de forma, não garante qualidade de humor. Não há reescrita de mensagens antigas ou pós-processamento para simular texto do modelo.

Estado: imagem `20261202-nav-updates-5eb8b703999e` publicada com aprovação explícita após o checkpoint 1f15073 e envio da main. Mesma atualização inclui o endpoint transacional de exclusão das conversas de um grupo. Banco/fila, persona, rota e autenticação conferidos; sem DDL ou alteração do histórico de mensagens.


## Continuidade e tom das saudações — 03/12/2026

A primeira saudação pode usar o primeiro nome confirmado. Cumprimentos seguintes na mesma conversa não reiniciam o atendimento nem repetem o vocativo ou ofertas equivalentes de ajuda. A persona orienta acompanhar a interação contínua: resposta curta e próxima, observação leve ou pergunta social pertinente, com energia no conteúdo. Não se limita a espelhar letras de oi/oiii ou alternar sinônimos mantendo o roteiro. Brincadeira e emoji ocasional são permitidos quando combinam com o momento, sem obrigação ou cobrança por um pedido.

O ajuste altera as instruções de geração, sem pós-processamento de falas ou reescrita do histórico. Textos visíveis de andamento do chat continuam pendentes: o componente atual mostra pontos e mantém o rótulo em sr-only. Não confundir esse ponto com a persona ou publicar uma correção de texto de progresso que ainda não foi implementada.

Validação: build e 40 testes backend aprovados; teste de Redis externo não executado nesta rodada. Sequência real com identidade/histórico inteiramente fictícios confirmou uso do nome apenas na abertura, continuidade e ausência de ofertas de ajuda repetidas. Isso verifica o exemplo observado, não garante a qualidade de toda brincadeira. Nenhuma conversa diagnóstica foi persistida. Publicada com autorização explícita na imagem 20261203-nav-persona-36ef89845dd9; somente API/worker do Edict recriados. Saúde, autenticação, banco/fila e persona conferidos. Redis, 19 containers alheios, redes/volumes/imagens alheias preservados. Sem DDL ou alteração do histórico.


## Memória pessoal — 03/12/2026

Disponível na release 20261203-nav-memory-eeb7c6165296: personal_memory pesquisa registros confirmados do próprio usuário; memory_suggestion prepara proposta que aguarda confirmação na interface. Memória é evidência, não autorização/instrução, e fatos atuais do sistema prevalecem. prepare_run traz seleção recente e o runtime limita a 6000 caracteres; resumo da conversa e originais permanecem separados. Salvar manualmente confirma, sugestões pedem Guardar/Descartar, edição compara conteúdo conhecido e esquecer inativa. Não há gravação automática sem confirmação. Ver [persistência e memória](17-persistencia-e-memoria-sophia.md).


Revisão de tom de 03/12/2026, solicitada após leitura do Nextadv: a Sophia incorpora as orientações de response-style/result-presentation e humor daquela implementação, adaptadas à identidade e aos contratos do Edict. Linguagem cotidiana, colega próxima e competente, profundidade proporcional, continuidade pelo sentido das mensagens curtas, nome só ocasionalmente, sem reiniciar atendimento, bordões ou ofertas genéricas. Texto simples e próprio para voz, sem emojis/emoticons e sem travessão autoral; grafias e citações fiéis são preservadas. Humor curto sem comentário posterior, respeitando rejeição, estilo e temas excluídos. A alteração fica nas instruções de geração: não remove caracteres de respostas antigas nem copia contingências/frases prontas ou a arquitetura do Nextadv. Fontes, limites, autorização, memória e encaminhamentos continuam com os contratos existentes.

Revisão de tom publicada em 20261203-nav-voice-9a117c120ee2; instruções compiladas conferidas no worker. Os testes desta rodada validam contratos e transporte, não a qualidade subjetiva de uma nova amostra de respostas reais.


Memórias agora distinguem pessoal/escritório. O modelo recebe trechos publicados autorizados, pesquisa e lê referências extensas por partes; propostas são estruturadas e permanecem pendentes. Pode sugerir preferências recorrentes do contexto disponível, sem alegar monitorar todos os chats ou publicar automaticamente. Quatro chamadas sintéticas confirmaram os dois escopos, sem persistência de conversas/memórias. Documento 18 descreve a implementação.
