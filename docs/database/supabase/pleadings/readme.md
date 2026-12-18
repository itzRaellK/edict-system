# Schema `pleadings`: peças

Data: 18/12/2026. Estado: **aplicado e conferido no Supabase em 18/12/2026**, com autorização do usuário, junto com `users.users.oab`. São 10 tabelas com RLS, 6 views e o tipo Petição inicial com as três assinaturas. Ainda não há DOCX base, prompts ligados nem peças.

Fluxo, agentes e interface em [peças](../../../application/29-pecas.md).

## Tabelas

O bloco universal (`status`, criação, atualização e inativação) e o audit por trigger valem para todas.

| Tabela | Guarda |
| --- | --- |
| `pleading_types` | Tipo de peça: petição inicial, embargos, recurso |
| `pleading_bases` | DOCX base do tipo. Cada envio é uma versão e vale a de maior número |
| `signatures` | Quem assina cada tipo, por linha (1 a 6) e posição na linha (1 a 3) |
| `prompts` | Liga uma skill das Memórias aos agentes de peças, por camada |
| `pleadings` | A peça de um processo: tipo, tema, responsável, orientação e conclusão |
| `generations` | Cada execução de um agente: criação ou correção de um rascunho |
| `generation_prompts` | Cópia do texto de cada prompt como estava na execução |
| `drafts` | Versões do DOCX; nenhuma é sobrescrita |
| `generation_sources` | Documento e página que sustentam cada bloco |
| `pending_items` | O que conferir: marcado no texto, aviso do agente ou dado sem prova |

## Assinaturas

Cada lugar é um colaborador (`user_id`, com nome e OAB do cadastro), um nome digitado (`name` e `oab`) ou, sem nenhum dos dois, o responsável pela peça. Há no máximo um lugar de responsável por tipo. Mudar nomes, ordem ou linhas é editar esses registros, sem mexer no DOCX.

A view `pleading_signatures` resolve os nomes de cada peça. O responsável que já assina em outro lugar, pela OAB ou pelo nome, não se repete.

A OAB do colaborador fica em `users.users.oab`, como `MG221911`, opcional e única. Cada pessoa preenche a sua em Meu perfil.

## Responsável e tarefas

`pleadings.responsible_user_id` e `pleadings.instructions` são informados ao iniciar a peça. O sistema de tarefas ainda não existe; quando existir, a tarefa ("criar peça: petição inicial") fornecerá os dois. O responsável é opcional: sem ele, a assinatura sai como `[A conferir: responsável pela peça]`.

## Prompts e Memórias

O texto mora em `sophia.skills` e é gerenciado na página Memórias. `prompts` só diz onde ele se aplica:

| Camada | `practice_area_id` | `matter_type_id` |
| --- | --- | --- |
| Geral do tipo de peça | vazio | vazio |
| Área | preenchido | vazio |
| Tema | vazio | preenchido |

Cada camada aceita várias skills. `agent` restringe a skill à criação (`writer`) ou à correção (`reviewer`); vazio serve aos dois. O tema de uma peça precisa ser do mesmo tipo de peça e de um tipo de ação do processo.

Editar a skill vale para as próximas execuções. O texto exato de cada execução fica em `generation_prompts`.

## Situação

Calculada em `pleadings_overview`, sem coluna gravada: `new`, `generating`, `reviewing`, `failed` ou `concluded`. Um índice garante uma execução em andamento por peça.

## Escrita e acesso

- O app grava direto tipos, assinaturas, ligações de prompts, peças e a resolução de pendências, com grants por coluna e RLS por usuário ativo.
- O backend grava DOCX base, execuções, rascunhos, fontes, pendências e a conclusão, e exclui a peça com os arquivos.
- Excluir um processo com peças é recusado.

## Pendências

- Acrescentar `pleadings` a `pgrst.db_schemas` quando a tela existir.
- `traces.runs` exige conversa; peças iniciadas pela tela precisam de vínculo com a execução.
- Cadastros de agências do INSS e de subseções judiciárias.

## Instalação

Depois de `users`, `audit`, `geo`, `customers`, `matters`, `documents` e `sophia`, na ordem 01, 03, 02, 04, 05, 06 e 07.
