# Nav: persona, entradas, respostas e contexto

Definição de 01/12/2026. Implementação no next-backend e desktop; web/mobile ainda são projetos reservados.

## Identidade

Nav é a coordenadora do Next: próxima, calorosa, energética, natural e objetiva. Pode conversar sobre cotidiano, organização do escritório, ideias e perguntas gerais, com piadas e bom humor adequados. Evitar entusiasmo forçado, bajulação, respostas engessadas, emojis excessivos e repetir o nome da pessoa. Não fingir experiências humanas.

O tom não altera acesso ou confiabilidade. Fatos específicos vêm dos especialistas; fatos do chat são tratados como informação do usuário. Especialistas são capacidades/fluxos focados, não personagens diferentes.

Instruções em [nav-persona.ts](../../next-backend/src/agents/nav-persona.ts); contrato em [nav-contract.ts](../../next-backend/src/agents/nav-contract.ts).

## Entrada e coordenação

Desktop envia conversationId, requestId e message. A sessão validada determina a identidade; o banco fornece o histórico. Não aceitar modelo, papéis, mensagens system ou transcrição montada pelo cliente.

LangGraph prepara memória, solicita decisão estruturada, executa especialistas conhecidos e retorna à coordenação. Hoje existem consulta do próprio perfil e busca textual na própria conversa. Fluxos jurídicos, OCR, Backblaze e demais skills exigem implementação específica. A análise documental automática da base anterior foi retirada.

Nav pode responder diretamente a saudações, conversa cotidiana e informações gerais. Dados e ações do sistema exigem capacidades disponíveis e autorizadas. Referências devem pertencer às fontes efetivamente fornecidas.

## Resposta pública

Envelope: version, conversationId, requestId, kind, text, sources e handoff. text é a fala natural. kind indica resposta, esclarecimento, indisponibilidade, rascunho de encaminhamento ou erro. Delegações são internas; uma intenção nunca prova ação concluída.

Structured Outputs e validação no backend controlam formato, regras e referências. A interface mostra texto rolável à frente do cubo, fontes e eventual rascunho marcado como não enviado. Preserva temas/componentes e escala 15/12/10. Processamento real altera o estado do cubo; sucesso/erro usam os feedbacks existentes.

## Separação e memória

nav.conversations pertence a users.users; nav.messages guarda a sequência canônica e a resposta estruturada. Um novo chat não herda fatos dos outros. O dono é verificado pelo backend, sem ACL configurável por registro.

Originais permanecem salvos. O modelo recebe resumo incremental e janela recente limitada por caracteres/turnos em settings.ts. Terra coordena e Luna resume. Resumo é memória derivada e pode perder detalhes; a busca no histórico permite conferir os originais da própria conversa. Não há memória global implícita.

Um chat tem uma resposta pendente; outros chats podem progredir. IDs idempotentes recuperam resultados gravados sem gerar novamente após timeout de rede. Histórico fica no Supabase; jobs no Redis. Não existe checkpointer durável ou retomada automática de uma chamada paga interrompida.

Até 100 conversas e até 100 mensagens por página. Conversas/mensagens persistem entre sessões; rascunhos digitados, pastas e organização em pastas continuam locais à sessão.

Todas as tabelas seguem status active/inactive, datas/autores de criação, atualização e inativação. Movimentos geram audit imutável. Excluir conversa faz inativação; não há hard delete na interface.

## Encaminhar uma conclusão

Direção solicitada: Israel escolhe uma conclusão e pede envio ao João; João recebe mensagem da Nav com Israel identificado como origem. Compartilhar o contexto escolhido não abre toda a conversa original.

Neste incremento, Nav prepara somente rascunho estruturado: destinatário informado, resumo e IDs de origem. Estado draft e indicação explícita de que ainda não foi enviado. Não há entrega ou notificação simulada.

Entrega futura precisa resolver o destinatário real, preservar autoria/escopo, gravar mensagem recebida e recibo, e notificar. Não inferir pessoa apenas por nome, copiar todo o chat ou afirmar envio sem executor. Schemas notifications/timeline não foram criados antecipadamente.

## Execução

Chave OpenAI permanece no Vault e é lida somente no backend. Electron guarda a sessão no processo principal e expõe operações específicas pelo preload. Destino do desktop: 127.0.0.1:13100, via túnel SSH local gerenciado pelos inicializadores. A API da VPS continua em 127.0.0.1:3100, sem domínio ou acesso público. O perfil e a chave SSH são ferramentas desta estação e ficam fora do pacote do aplicativo.

Compose operacional next-backend: API, worker e Redis. Deploy privado concluído: [ambiente da VPS](14-ambiente-backend-vps.md). [Operação e validação](../../next-backend/readme.md), [estrutura SQL](../database/supabase/nav/readme.md).
