# Setores, unidades e permissões

## Onde os catálogos são usados hoje

| Dado | Onde mora | FKs de negócio no espelho |
| --- | --- | --- |
| Setor | `users.sectors` | `users.users.sector_id` e `messaging.queues.sector_id` |
| Unidade | `users.units` | `users.users.unit_id`, `customers.leads.unit_id`, `customers.clients.unit_id` e `context.interactions.unit_id` |
| Papel | `users.roles` | `users.users.role_id` |
| Área de atuação jurídica | `matters.practice_areas` | `matters.matter_types.practice_area_id` e `matters.cases.practice_area_id` |
| Município | `geo.cities` | Usuários, leads, clientes, jurisdição e agências do INSS |

Os FKs de setor e unidade já atravessam schemas. A estrutura organizacional também aparece em `get_my_profile()`, nas projeções e opções de cadastro e na pesquisa organizacional da Sophia. Uma eventual movimentação dos catálogos para outro schema precisa levantar FKs, views, funções, triggers, grants e consumidores antes de trocar o endereço de referência. Os registros e seus UUIDs devem ser considerados separadamente do endereço da tabela.

O histórico registra que um schema de catálogos genéricos já foi considerado e adiado. A revisão atual reabre a discussão para unidades, setores e outras referências com uso compartilhado confirmado. [Histórico](../../application/31-historico-de-decisoes.md#L197) · [Inventário de `users`](users.md) · [Cidades](geo.md)

## Comercial e Conversas usam recortes diferentes

**Comercial.** As abas são definidas no desktop. A lista usa `customers.leads.channel`, com os valores `external` e `online`, já gravados na própria linha. A futura sidebar pode verificar se a pessoa tem permissão de alguma das abas. O banco pode aplicar a mesma regra ao canal do lead, inclusive em chamadas diretas de leitura e escrita. Esse recorte já tem uma chave de negócio no registro. [Abas de Comercial](../../../edict-desktop-app/src/components/commercial/CommercialPage.tsx) · [Leads e Clientes](customers.md)

**Conversas.** O número de WhatsApp está em `messaging.channels`. O fio está em `messaging.conversations`. A divisão de trabalho vem de `messaging.tickets.queue_id` e as abas em `inbox_views` agrupam essas divisões por `inbox_view_queues`. A divisão já pode ter `sector_id`. A carga de referência cria cinco divisões e quatro abas, agrupa as duas comerciais sob Comercial e deixa o `sector_id` sem valor na inserção. O endpoint de abas consulta o agrupamento atual. Esse é o pedaço a revisar para o recorte em cinco abas. [Conversas](messaging.md) · [Carga de referência](../../database/supabase/messaging/07_messaging_reference_data.sql)

## Decisões registradas nesta conversa

- Conversas terá cinco abas ligadas ao ID de setor. O texto mostrado no frontend pertence à apresentação. Renomear preserva o vínculo e as permissões. O vínculo pode aproveitar o caminho existente da divisão ao setor ou ganhar outra organização na revisão do domínio.
- A pessoa ganha a permissão de gerenciar a aba pelo papel a que pertence. O setor identifica o escopo dos dados da aba. A simples lotação da pessoa no setor é um vínculo organizacional.
- `admin` é um papel comum, com acesso pelas permissões atribuídas ao papel. A autorização consulta a permissão requerida pela operação.
- A modelagem das projeções, os catálogos compartilhados e os fluxos de chamado, transferência e recorte comercial por pessoa permanecem em revisão.

## Divergências já localizadas

- O rascunho de permissões menciona `queue_name` e `practice_area_name`. Esses campos aparecem na proposta. Para Conversas, a direção registrada nesta conversa é vincular a aba ao ID do setor. A decisão sobre área jurídica em Peças pertence ao recorte de Peças.
- `settings.manage` e afins continuam propostas. A busca dirigida no código encontrou menções antigas a `admin` em comentários do [Electron](../../../edict-desktop-app/electron/auth.cts#L217), de [Usuários](../../../edict-desktop-app/src/components/settings/UsersPage.tsx#L99), de [Comercial](../../../edict-desktop-app/src/components/commercial/LeadsPage.tsx#L128) e de [Backblaze](../../../edict-backend/src/integrations/backblaze.ts#L172). Nessas ocorrências, o texto do comentário ainda descreve a regra antiga. As condições executadas no trecho usam os resultados das operações ou o caminho de exclusão de arquivos.
- A estrutura confirma que Setores existe e já se relaciona com Conversas. A conferência dos cinco setores e do preenchimento desses vínculos no ambiente depende dos cadastros atuais da instância. O SQL de referência registra o que é criado numa instalação.
