# Conversas da Nav

Estrutura para implementação aprovada pelo escopo de conversas separadas em 01/12/2026. Aplicado em transação e conferido no Supabase em 01/12/2026: duas tabelas, seis triggers, RLS habilitada e acesso direto revogado aos clientes. O diagnóstico com modelo real verificou autoria, isolamento, inativação e audit; todas as escritas diagnósticas foram revertidas. Pré-requisitos: users, audit e o backend privado. Sem dados de usuários nos SQLs.

## conversations

| Coluna | Tipo | Uso |
| --- | --- | --- |
| id | uuid | Identificação da conversa |
| owner_id | uuid | Usuário dono; FK users.users |
| title | varchar(120) | Título inicial derivado da primeira mensagem |
| summary | text | Resumo incremental do histórico anterior |
| summarized_through_turn | integer | Último turno coberto pelo resumo; não apaga mensagens |
| active_request_id | uuid, opcional | Pedido pendente; impede respostas simultâneas na mesma conversa |
| active_request_until | timestamptz, opcional | Prazo da execução iniciada; NULL enquanto aguarda o worker |
| status | text | active/inactive |
| created_at / created_by | timestamptz / uuid | Criação e autoria |
| updated_at / updated_by | timestamptz / uuid | Alteração e autoria |
| inactivated_at / inactivated_by | timestamptz / uuid, opcionais | Inativação e autoria |

## messages

| Coluna | Tipo | Uso |
| --- | --- | --- |
| id | uuid | Identificação da mensagem |
| conversation_id | uuid | FK da conversa |
| request_id | uuid | Identificação idempotente do pedido |
| turn_index | integer | Ordem do turno; mensagem user precede assistant no mesmo turno |
| role | text | user/assistant |
| content | text | Texto visível, até 12 mil caracteres |
| response | jsonb, opcional | Resultado estruturado do backend na mensagem assistant; sem raciocínio interno ou credenciais |
| status | text | active/inactive |
| created_at / created_by | timestamptz / uuid | Criação e autoria |
| updated_at / updated_by | timestamptz / uuid | Alteração e autoria |
| inactivated_at / inactivated_by | timestamptz / uuid, opcionais | Inativação e autoria |

Uma linha por papel em cada turno e por papel em cada requestId. Histórico original é mantido; somente a entrada do modelo é compactada. Resumos ficam restritos à conversa e não viram memória global do usuário. Um novo chat começa sem fatos dos demais.

A identidade vem da sessão Supabase validada. O backend filtra pelo dono e verifica o acesso antes de cada leitura/alteração. Não há ACL configurável por registro, acesso pelo modelo a outros chats ou grants diretos aos aplicativos.

Metadados universais usam users.set_record_metadata com identidade transacional do solicitante. Movimentações geram audit automaticamente, sem conteúdo de mensagens. Hard delete exige admin e registra o evento na mesma transação; os endpoints de conversa oferecem apenas inativação. Audit continua imutável.

Instalação: sete SQLs na ordem numérica, em transação e somente quando nav ainda não existir. Não reaplicar sobre schema existente. Não há RPC, view, nova permissão concedida automaticamente ou alteração nos schemas gerenciados.

Encaminhamentos entre colaboradores são rascunhos estruturados neste incremento. Não existe entrega nem notificação implementada, e não é concedido acesso à conversa original do remetente. Uma evolução precisa de destino confirmado, snapshot selecionado, proveniência e recibo real de entrega.


## Executor do backend na VPS

Em 01/12/2026, apos autorizacao explicita, o papel tecnico next_backend recebeu somente os acessos necessarios a execucao. As categorias 05/06 refletem as politicas e grants conferidos no banco. Nao foram alterados dados pessoais, papeis dos colaboradores, grants de clientes ou estruturas das tabelas.

Pre-requisito de instalacao nova: provisionar next_backend antes das categorias de RLS/grants. O papel e global ao banco; senha/LOGIN sao provisionamento privado e nao entram nos SQLs. Nao reaplicar os scripts de criacao sobre a base existente. Escopo, colunas e validacoes em [ambiente do backend](../../../application/14-ambiente-backend-vps.md).


## Execucao agrupada e contexto organizacional - 02/12/2026

Aplicado e conferido no Supabase em 02/12/2026. O schema mantem duas tabelas e seis triggers e agora tem oito funcoes. Funcoes exclusivas do executor next_backend agrupam register_run, prepare_run, finish_run, fail_run, get_run_result e save_run_summary. Identidade Auth e actorId sao derivados da sessao validada/da tarefa do servidor, nunca escolhidos pelo modelo ou renderer. Cada funcao revalida o usuario/papel/permissao atual e o dono da conversa. Idempotencia, bloqueio por conversa, lease, fontes, transacoes curtas e metadados permanecem. Chamadas de modelo ficam fora das transacoes.

prepare_run devolve perfil autorizado, historico e contexto organizacional atual em uma chamada e registra nav.started. finish_run grava resposta e nav.completed atomicamente; fail_run grava falha somente para o pedido pendente. Clientes anon/authenticated/service_role nao recebem EXECUTE. Sem tabelas de conhecimento duplicadas ou alteracoes no ciclo de vida de audit.

Base do primeiro subagente: consultas organizacionais em users retornam nome, papel, setor, unidade, flags e liderancas ativas. Lider de setor corresponde ao mesmo setor e unidade; gestor corresponde a mesma unidade. Ausencia e multiplicidade sao explicitas. Dados adicionais de RH nao fazem parte do retorno. Contexto basico e resolvido na preparacao do turno, enquanto o subagente e um fluxo separado capaz de escolher ferramentas e analisar seus resultados.

Falha tecnica: fail_run confere a correspondencia Auth/perfil e o dono do pedido, mas permite encerrar um pedido cuja permissao tenha sido revogada. Apenas grava erro e libera o lease; nao devolve conteudo. Isso evita conversas presas quando o worker recusa acesso. A funcao e exclusiva do executor, e a API exige permissao atual antes de qualquer rota.

Validacao: 55 conferencias em transacao revertida, incluindo escopo/multiplas liderancas, idempotencia, isolamento, revogacao, recuperacao de falha, autoria e auditoria atomica. As oito funcoes novas (duas em users e seis em nav) foram aplicadas sem alteracao de registros. A API/worker da VPS foram atualizados, e respostas Terra, uso real do subagente Sol e isolamento de chats passaram com rollback integral dos diagnosticos.
