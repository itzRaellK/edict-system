# Schema `pleadings`: peças

Data: 18/12/2026. Estado: **aplicado e conferido no Supabase em 18/12/2026**, com autorização do usuário, junto com `users.users.oab`. O DOCX base da petição inicial foi enviado no mesmo dia. No mesmo dia saiu a ligação fixa entre textos e tipos de peça (decisão do usuário): o agente escolhe os treinamentos. A retenção de 48 horas, o rascunho único e a limpeza automática foram aplicados e conferidos em 21/12/2026.

Fluxo, agentes e interface em [peças](../../../application/29-pecas.md).

## Tabelas

O bloco universal (`status`, criação, atualização e inativação) e o audit por trigger valem para todas.

| Tabela | Guarda |
| --- | --- |
| `pleading_types` | Tipo de peça: petição inicial, embargos, recurso |
| `pleading_bases` | DOCX base do tipo. Cada envio é uma versão e vale a de maior número |
| `signatures` | Quem assina cada tipo, por linha (1 a 6) e posição na linha (1 a 3) |
| `pleadings` | A peça de um processo: tipo, responsável, orientação e conclusão |
| `generations` | Cada execução de um agente: criação ou correção de um rascunho |
| `generation_instructions` | Guias e instruções usados (antes `generation_trainings`, renomeada em 22/12/2026), com a cópia do texto como estava na execução |
| `drafts` | Um DOCX temporário por peça. `origin`: escrita pelos agentes, editada no editor Word ou enviada. A revisão numérica serve para recusar alterações de um arquivo já substituído |
| `generation_sources` | Documento e página que sustentam cada bloco |
| `pending_items` | O que conferir: marcado no texto, aviso do agente ou dado sem prova |

## Assinaturas

Cada lugar é um colaborador (`user_id`, com nome e OAB do cadastro), um nome digitado (`name` e `oab`) ou, sem nenhum dos dois, o responsável pela peça. Há no máximo um lugar de responsável por tipo. Mudar nomes, ordem ou linhas é editar esses registros, sem mexer no DOCX.

A view `pleading_signatures` resolve os nomes de cada peça. O responsável que já assina em outro lugar, pela OAB ou pelo nome, não se repete.

A OAB do colaborador fica em `users.users.oab`, como `MG221911`, opcional e única. Cada pessoa preenche a sua em Meu perfil.

## Responsável e tarefas

`pleadings.responsible_user_id` e `pleadings.instructions` são informados ao iniciar a peça. O sistema de tarefas ainda não existe; quando existir, a tarefa ("criar peça: petição inicial") fornecerá os dois. O responsável é opcional: sem ele, a assinatura sai como `[A conferir: responsável pela peça]`.

## Treinamentos

O conhecimento do escritório fica em `sophia.instructions` (Memórias → Instruções; desde 22/12/2026 os treinamentos não orientam agentes). Nenhuma tabela liga instrução a tipo de peça, área ou ação: o agente escolhe pelo começo do texto e pela ficha de contexto. `generation_instructions` guarda o que foi usado, e o texto continua legível se o treinamento for editado ou excluído.

## Situação

Calculada em `pleadings_overview`, sem coluna gravada: `new`, `generating`, `reviewing`, `failed` ou `concluded`. Um índice garante uma execução em andamento por peça.

## Escrita e acesso

- A tela usa as rotas do backend, que escreve direto nas tabelas na sessão da pessoa. Por isso o schema não está em `pgrst.db_schemas`.
- Os grants permitem ao app gravar direto tipos, assinaturas, peças e a resolução de pendências, com grants por coluna e RLS por usuário ativo.
- O backend grava DOCX base, execuções, rascunho atual, fontes, pendências e a conclusão, e exclui a peça com o arquivo.
- Rascunhos ficam no volume local compartilhado da API e do worker, em uma pasta única `data/documents/pleadings/`, com nome `{id da peça}_{id do arquivo}.docx`. A tabela guarda a referência, a revisão e o hash do único arquivo atual. A edição substitui o arquivo e preserva a data de criação. O rascunho expira 48 horas após a criação. A view oculta o rascunho vencido e o worker remove o arquivo e o registro a cada minuto, com auditoria. A view `local_draft_files` permite limpar arquivos órfãos após falhas de gravação.
- Gerar descarta o rascunho anterior antes de iniciar a nova geração. Corrigir ou editar substitui o rascunho quando o resultado estiver gravado. As execuções continuam registradas para auditoria. Ao concluir, o documento aprovado é arquivado na pasta do processo.
- Excluir um processo com peças é recusado.
- `generation_precedents` guarda os [precedentes](../judiciary/readme.md) entregues ao agente em cada execução e quais foram citados.

## Pendências

- `traces.runs` exige conversa; peças iniciadas pela tela precisam de vínculo com a execução.

## Instalação

Depois de `users`, `audit`, `geo`, `customers`, `matters`, `judiciary`, `documents` e `sophia`, na ordem 01, 03, 02, 04, 05, 06 e 07.

## Orientação da execução e origem (22/12/2026)

Aplicado com autorização do usuário. `pleadings.generations.instructions` guarda a orientação desta execução: a da correção pedida agora, pela tela, pela Sophia ou pela tarefa. O worker usa a orientação da execução e, sem ela, a da peça. A tarefa virou só mais uma origem: seu texto vai para `instructions` ao criar a execução. A correção direta é `POST /v1/pleadings/:id/correct`.

`pleadings` não guarda de onde veio o pedido: cada origem mantém a própria ligação. As tarefas usam `tasks.tasks.pleading_id`, e a Sophia usa `sophia.pleading_requests`. Ver [peças pela Sophia](../../../plans/pecas-pela-sophia.md).
