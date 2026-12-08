# Exclusão e auditoria da aplicação

Revisão em 30/11/2026. O padrão de estado, autoria e exclusão lógica das tabelas de negócio abaixo é uma decisão confirmada do usuário. O usuário esclareceu que `audit` é um schema próprio, com registros imutáveis gerados pelos componentes de origem e regras específicas. Os demais detalhes físicos continuam em revisão, sem SQL novo ou alteração no banco. Esta direção substitui a preferência anterior por hard delete como operação comum. O SQLite implementado continua com o comportamento anterior; este documento não afirma que o novo padrão já esteja aplicado.

## Requisitos informados

- Todas as tabelas de negócio da aplicação, em qualquer banco e schema, seguem `status = active/inactive`, com `created_at`, `created_by`, `updated_at`, `updated_by`, `inactivated_at` e `inactivated_by`. O conjunto inclui associações, históricos e referências geográficas. `audit` é a exceção explicitamente definida pelo usuário: recebe eventos automáticos e não permite edição, exclusão lógica ou exclusão física.
- Somente usuário com papel `admin` pode executar hard delete nos registros de negócio. Toda exclusão física concluída gera evento no schema `audit`. Nem admin pode editar ou excluir os eventos de auditoria pela aplicação.
- Regras de unicidade devem permitir reutilização de valores após inativação onde essa for a regra de negócio.
- O schema `audit` registra movimentações dos usuários, erros de banco, backend e frontend, resultados de integrações e dados de gastos por aplicação e funcionalidade.

O requisito anterior de texto legível, sem JSON/JSONB/BLOB e sem FKs no histórico é mantido como base da proposta, sujeito à revisão. Este é um padrão do produto Edict; ainda não é uma biblioteca implementada para outros projetos.

## Padrão universal de estado, autoria e exclusão lógica

Este conjunto é obrigatório em todas as tabelas de negócio da aplicação, em todos os bancos e schemas atuais e futuros. `audit` possui o regime próprio definido pelo usuário: somente eventos gerados pelas origens autorizadas, sem CRUD manual ou mutação dos eventos persistidos.

| Coluna | Finalidade |
| --- | --- |
| `status` | Estado do registro: somente `active` ou `inactive` |
| `created_at` | Data e hora da criação |
| `created_by` | Identificação de quem criou |
| `updated_at` | Data e hora da última alteração |
| `updated_by` | Identificação de quem realizou a última alteração |
| `inactivated_at` | Data e hora da inativação vigente |
| `inactivated_by` | Identificação de quem realizou a inativação vigente |

Na exclusão lógica, preservar a linha, mudar `status` para `inactive`, preencher `inactivated_at` e `inactivated_by` e atualizar `updated_at` e `updated_by`. Na reativação, mudar para `active`, limpar os dois campos de inativação e atualizar os campos de última alteração. Preservar `created_at` e `created_by` em ambas as operações; os eventos anteriores permanecem no audit.

O padrão vale inclusive para tabelas de associação, salários e outros históricos, contas bancárias e referências de `geo`. Os eventos de `audit` seguem as regras próprias descritas abaixo. Os campos de inativação existem também nas linhas ativas, permanecendo sem valor enquanto não houver inativação vigente. Datas de negócio e resultados de execução não substituem esses metadados. O formato físico de cada banco deve representar os mesmos campos e significados.

Não omitir campos, inventar outras exceções por schema ou trocar o padrão por iniciativa da implementação. A exceção de `audit` foi definida explicitamente pelo usuário; outras alterações exigem nova decisão explícita. Este contrato rege a modelagem daqui para frente; não autoriza alterar automaticamente bancos existentes ou schemas gerenciados pelo provedor.

Consultas operacionais usam ativos por padrão; visualizar inativos, inativar e reativar exigem permissões próprias e escopo autorizado.

Inativação e soft delete são a mesma transição neste padrão. O motivo pode ser registrado no audit. Necessidades futuras de estados de negócio não substituem o conjunto universal.

Inativar não rompe FKs nem transfere vínculos. Cadastros inativos continuam identificáveis no histórico, mas não devem ser oferecidos para novos vínculos. Inativar usuário precisa negar novas operações no serviço, mesmo enquanto houver sessão Auth válida. Não basta removê-lo das listagens.

## Duplicidades e reativação

Alterar `status` não modifica constraints. Para campos reutilizáveis, recomenda-se índice único parcial considerando somente ativos, com normalização e escopo definidos por campo. [Referência do PostgreSQL](https://www.postgresql.org/docs/17/indexes-partial.html).

Não adotar unicidade de `(valor, status)`: ela também limita os inativos e impediria vários históricos com o mesmo valor. PKs e códigos técnicos de autorização mantêm identidade estável; não devem ser reutilizados indiscriminadamente.

Exemplo: A com código X é inativado; B pode usar X se a regra permitir. Reativar A precisa detectar conflito com B, sem substituí-lo ou alterar suas referências. A validação final ocorre no banco para cobrir concorrência.

No cadastro de usuários, CPF e e-mail exigem decisão própria. Recomenda-se reativar a pessoa existente em vez de multiplicar identidades. Soft delete na aplicação não altera a unicidade nem exclui a conta gerenciada pelo Supabase Auth.

## Exclusão física

Contrato proposto: resolver identidade autenticada, conferir cadastro e papel admin ativos, validar registro e dependências e realizar exclusão e auditoria confirmada na mesma transação. Se a auditoria obrigatória falhar, a exclusão também deve falhar.

Uma permissão nominal de hard delete em outro papel não substitui a condição de ser admin. Validar no serviço/banco, inclusive em RPCs e caminhos com credenciais privilegiadas; não depender do botão da interface. Clientes não recebem `TRUNCATE`, acesso de proprietário ou meios de contornar o contrato.

Recomendação inicial: FKs de negócio bloqueiam exclusão de registros referenciados, sem cascatas genéricas. Admin continua sujeito à integridade dos dados. FKs de autoria podem ser anuladas preservando o retrato textual no audit; vínculos operacionais exigem resolução específica. Apagar uma pessoa não deve apagar seu trabalho corporativo.

Excluir cadastro, conta Auth e arquivo externo são operações distintas. Log não autoriza apagar dependências nem funciona como backup recuperável.

## Eventos no schema `audit`

O schema `audit` possui [documentação própria](../database/supabase/audit/readme.md). Os eventos são gerados pelos schemas, tabelas e componentes que executam ou observam cada operação. Não existe formulário ou RPC de CRUD livre para criar, editar, inativar, reativar ou excluir um evento, inclusive para admin. A gravação automática de novos eventos continua necessária para registrar os fatos.

Uma tabela inicial `audit.events` permanece como proposta, sem SQL ou estrutura aplicada. A distribuição física dos eventos e dos dados de gastos será revisada antes da implementação.

| Origem | Registro esperado |
| --- | --- |
| Tabelas de negócio | Criação, atualização, inativação, reativação e exclusão física, com autoria e referência da origem |
| Banco de dados | Erros identificados pelo componente responsável |
| Backend e frontend | Erros da aplicação, com identificação da aplicação/funcionalidade de origem |
| Integrações | Início, conclusão, erro ou execução não finalizada |
| Aplicações e funcionalidades | Dados de gastos associados à origem correspondente; campos e forma de medição ainda a definir |

Abaixo estão campos de evento ainda em proposta. O bloco de metadados de CRUD das tabelas de negócio não é aplicado automaticamente ao audit.

| Coluna proposta | Tipo conceitual | Conteúdo |
| --- | --- | --- |
| `id` | Identificador | Identidade do evento |
| `occurred_at` | Instante | Quando o componente confiável registrou o evento |
| `event_type` | Texto controlado | Criação, alteração, inativação, reativação, exclusão física ou evento de execução |
| `execution_status` | Texto controlado | Resultado da execução: proposta de `started`, `succeeded`, `failed`, `cancelled`, `interrupted`, `unknown`; vocabulário a validar |
| `operation_id` | Identificador textual | Operação lógica, comum a seus eventos e tentativas |
| `attempt_id` | Identificador textual opcional | Tentativa concreta de execução/repetição |
| `actor_type` | Texto controlado | Usuário, agente ou serviço autenticado |
| `actor_id`, `actor_name` | Texto opcional | Executor no momento do evento, sem FK |
| `requested_by_id`, `requested_by_name` | Texto opcional | Solicitante humano, quando diferente do executor |
| `source_schema`, `source_table` | Texto opcional | Origem de movimentação de dados |
| `record_id`, `record_label` | Texto opcional | Referência legível, independente da existência futura do registro |
| `integration` | Texto opcional | Integração relacionada |
| `error_code` | Texto opcional | Falha classificada, sem resposta bruta contendo segredos |
| `notes` | Texto legível | O que foi feito, alterado ou tentado e qual resultado é conhecido |

Eventos persistidos não são atualizados, inativados ou excluídos. Resultados posteriores, correções e conclusões tardias geram novos eventos vinculados à mesma operação. Data, autoria, origem e resultado pertencem ao contrato próprio de auditoria; não adicionar metadados de edição/exclusão das tabelas de negócio por analogia.

Para alterações de dados, uma linha por registro movimentado, reunindo os campos alterados em nota legível. Lotes geram uma movimentação por linha afetada. Eventos de início/fim da execução têm outra finalidade e compartilham `operation_id`; não duplicar a mesma movimentação em trigger e serviço.

### Conteúdo e leitura

Referências e autoria ficam como texto, sem FKs. Descrições representam o instante da movimentação e permitem entender uma exclusão após o desaparecimento da linha original.

Isso não autoriza copiar todos os campos para audit. Recomenda-se definir campos permitidos por domínio e mascarar documentos pessoais e dados financeiros. Exemplos: “Papel alterado de [código] para [código]”; “Remuneração atualizada”; “Registro [referência] excluído por [autor]”. Valores financeiros antigos/novos exigem decisão e acesso correspondente.

Senhas, tokens, credenciais, arquivos e respostas brutas de APIs não entram nas notas. Histórico não substitui estado operacional de filas e sincronizações.

O acesso de leitura ao audit precisa de permissões próprias. Nem admin pode editar ou excluir seus eventos pela aplicação. Não incluir rotina de limpeza, exclusão por prazo ou manutenção que remova eventos sem uma nova decisão explícita do usuário. O mecanismo técnico para manter os eventos protegidos ainda será implementado.

## Alterações confirmadas, falhas e execuções incompletas

Triggers de linha cobrem `INSERT`, `UPDATE` e `DELETE` confirmados; transição de estado é classificada como inativação ou reativação. Compartilhar função quando útil, mantendo descrição e campos permitidos por domínio. A tabela de audit não audita recursivamente suas inserções.

Trigger e movimentação participam da mesma transação. Rollback também desfaz o evento do trigger; ele não resolve sozinho o registro persistente de tentativas com erro. [Referência do PostgreSQL](https://www.postgresql.org/docs/17/trigger-definition.html).

Fluxo proposto para integrações:

1. O serviço autorizado identifica a operação e registra início de uma tentativa em transação própria, antes do trabalho externo.
2. Alterações de dados são auditadas em suas transações confirmadas.
3. O serviço acrescenta resultado: concluída, com erro ou cancelada. Falhas de transação são registradas depois do rollback, por escrita independente.
4. Se o processo cair, o início persistido fica sem encerramento. Um reconciliador verifica pendências e acrescenta interrupção ou resultado desconhecido, conforme conseguir comprovar.
5. Timeout não comprova que a API deixou de executar. Conferir resultado externo antes de repetir gravação, distinguir operação e tentativas e usar idempotência quando suportada. Conclusão tardia gera novo evento, preservando o histórico.

Não se garante registro central quando o próprio banco está indisponível. Entrega posterior ou canal alternativo dependerá do desenho da integração; não apresentar como implementada uma recuperação ainda inexistente.

Consultas, login, downloads, ações externas e falhas de autorização não são cobertos por triggers de alteração. Precisam de eventos no componente responsável. “Todas as movimentações” cobre mudanças de dados; cobertura adicional de leituras e interações será delimitada por evento, sem registrar cada clique por padrão.

## Próximo passo

Validar primeiro o [schema `users`](../database/supabase/users/readme.md), incluindo duplicidades, campos e papéis. Depois detalhar SQLs e dependências de `audit`, sem executar estruturas novas antes da autorização correspondente.


## Exceção explícita: chats da Sophia — 03/12/2026

O usuário determinou hard delete para exclusão de pastas, conversas e mensagens do modelo. O dono autenticado com acesso à Sophia pode excluir seus próprios chats; não depende de papel admin nesse fluxo privado. Manter as colunas universais nas tabelas e gerar eventos imutáveis de exclusão. Não aplicar essa exceção a users, geo, integrações, registros de negócio ou memórias. Memórias ficam em sophia.memories e sobrevivem por FK de origem ON DELETE SET NULL; Esquecer memória continua inativando. Guardas, funções privilegiadas fechadas e testes em docs/database/supabase/sophia/readme.md.
