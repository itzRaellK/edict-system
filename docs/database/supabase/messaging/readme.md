# Schema `messaging` para Conversas

**Primeira versão em 15/12/2026.** O schema `messaging` está aplicado no Supabase de desenvolvimento com os sete espelhos de estrutura. A página usa o canal simulado para receber e responder texto. [Plano da aplicação](../../../plans/central-de-contatos.md)

## Recorte de produto

- A página **Conversas** tem quatro abas iniciais: Atendimento, Financeiro, RH e Comercial. Comercial reúne as filas Externo e Online. Os fluxos de encaminhamento, prospecção e início de contato com colaboradores entram nas próximas fases.
- **Canal** é o número profissional que envia e recebe. **Fila** recebe trabalho. **Etapa** indica o andamento do chamado. **Aba** reúne filas e escolhe a projeção da lista. Um número novo é cadastrado como canal e pode usar uma fila existente.
- A conversa preserva o histórico com a pessoa naquele canal. Um chamado acompanha um assunto da conversa. Encaminhar um chamado muda a atribuição do trabalho. O acompanhamento comercial continua ligado ao lead ou cliente.

## Estrutura comum

Cada tabela abaixo tem `id` UUID e o bloco de negócio do Edict com `status` (`active` ou `inactive`), `created_at`, `created_by`, `updated_at`, `updated_by`, `inactivated_at` e `inactivated_by`. `status` representa a atividade do registro. As etapas dos chamados e os estados de entrega têm campos próprios. As referências usam UUIDs e aceitam registros ativos na seleção de novos vínculos. A leitura preserva o histórico de referências inativas.

### Canais, pessoas e histórico

| Tabela | Colunas de negócio | Regras |
| --- | --- | --- |
| `channels` | `name` texto, `provider` (`simulated`, `meta`, `twilio`), `provider_account_id` texto opcional, `provider_channel_id` texto, `display_number` texto opcional, `integration_id` FK opcional, `default_queue_id` FK opcional | `provider` + `provider_channel_id` identifica o número conectado. `display_number` é o número que a equipe reconhece. Os IDs Meta do número e da conta são distintos. `integration_id` aponta para `integrations.integrations`, que organiza a configuração do Vault. A fila padrão é uma proposta de roteamento inicial. |
| `contacts` | `display_name` texto opcional, `lead_id` FK opcional para `customers.leads`, `client_id` FK opcional para `customers.clients`, `user_id` FK opcional para `users.users` | O contato pode nascer de uma conversa sem vínculo cadastral. Escolhe-se até um vínculo por contato. Na conversão de um lead existente, `customers.clients.lead_id` permite resolver o cliente e preservar a referência ao lead de origem. A confirmação do vínculo com o cadastro é uma ação explícita. |
| `channel_contacts` | `channel_id` FK, `contact_id` FK, `provider_contact_id` texto opcional, `phone_digits` texto opcional | Identifica o interlocutor em um canal. Ao menos um identificador é obrigatório. Cada identificador presente é único no canal. A mesma pessoa pode ter endereços em vários canais. Quando identificadores novos e conhecidos apontarem para contatos diferentes, o conflito exige conferência, pois telefone e nome podem mudar. |
| `conversations` | `channel_contact_id` FK única, `last_message_at` timestamptz | Um histórico por interlocutor no canal. O canal e o contato vêm do vínculo. `last_message_at` acompanha a mensagem mais recente por trigger e permite ordenar e paginar a lista. |
| `messages` | `conversation_id` FK, `ticket_id` FK opcional, `direction` (`inbound`, `outbound`, `internal`), `kind` (`text` no piloto), `body` texto obrigatório, `occurred_at` timestamptz, `provider_message_id` texto opcional, `delivery_status` obrigatório na saída, `delivery_code` texto opcional | A mensagem pertence sempre à conversa. Se indicar um chamado, ele deve pertencer à mesma conversa. Notas internas e outros formatos entram nas próximas etapas. A autoria local vem da sessão. `occurred_at` registra a data da mensagem na origem. |

O identificador externo do interlocutor pode ser um identificador fornecido pela plataforma. A Meta documenta que o número pode faltar em eventos de usuários identificados por BSUID. A seleção do destinatário usa o identificador disponível naquele canal, com a forma de envio apropriada ao provedor. [Identificação nos webhooks da Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/overview)

### Filas, etapas e abas

| Tabela | Colunas de negócio | Regras |
| --- | --- | --- |
| `queues` | `name` texto, `sector_id` FK opcional para `users.sectors` | Destinos de encaminhamento configuráveis. O vínculo com setor serve para organização. |
| `ticket_stages` | `queue_id` FK, `name` texto, `sort_order` inteiro, `category` (`open`, `waiting`, `closed`), `is_initial` booleano | As etapas pertencem à fila. A categoria permite consultas comuns sobre abertos, aguardando e encerrados. A fila habilitada para receber chamados tem uma única etapa inicial ativa e aberta. Nomes e ordem podem mudar pela configuração. |
| `tickets` | `conversation_id` FK, `queue_id` FK, `stage_id` FK, `assignee_user_id` FK opcional para `users.users`, `subject` texto opcional | A etapa escolhida pertence à fila, garantida pela FK composta. Um chamado pode começar sem responsável. A situação atual vem da etapa. A data de abertura vem de `created_at` e a última conclusão pode ser lida no histórico. |
| `ticket_progress` | `ticket_id` FK, `from_stage_id` FK opcional, `to_stage_id` FK, `from_assignee_user_id` e `to_assignee_user_id` FKs opcionais, `reason` texto opcional | Cada evento registra a abertura, mudança de etapa ou troca de responsável. Origem e destino de fila são obtidos pelas etapas. Ao assumir, encaminhar ou encerrar, a mudança e o histórico são gravados na mesma transação, sob autoria da sessão. A etapa pertence à sua fila por toda a vida do cadastro. |
| `inbox_views` | `name` texto, `list_kind` (`tickets`, `commercial`), `sort_order` inteiro | Configuração da aba e da projeção que ela usa. O UUID identifica a aba no endereço. |
| `inbox_view_queues` | `view_id` FK, `queue_id` FK | Uma aba pode reunir várias filas. O par é único e a inativação tira a fila da visão, preservando as referências históricas. |

O desenho suporta vários chamados ligados ao mesmo histórico. Em revisão, a interface pode abrir um novo chamado quando houver outro assunto. Uma transferência do mesmo assunto preserva o chamado e o reposiciona na fila e etapa de destino. Ainda é preciso decidir se duas equipes podem trabalhar em chamados simultâneos e a qual deles uma nova mensagem deve ser associada. Até essa decisão, o vínculo da mensagem com chamado continua opcional.

### Recebimento confiável

**Twilio (16/12/2026):** o recebimento, o envio e os status pela Twilio estão aplicados e são descritos no [schema `twilio`](../twilio/readme.md). Os eventos recebidos ficam em `twilio.webhook_events`, e não na tabela `incoming_events` abaixo, que continua como desenho para a Meta direta. A Twilio exige `provider_account_id` (Account SID) e `integration_id` no canal, como a Meta.

Este fluxo está planejado para o provedor real. O simulador grava, na mesma transação, contato, conversa, chamado na etapa inicial, histórico de abertura e mensagem. Repetir o UUID da mesma solicitação reaproveita o registro. Uma resposta de texto simulada registra `delivered` e é exibida como **Entrega simulada**.

| Tabela | Colunas propostas | Regras |
| --- | --- | --- |
| `incoming_events` | `channel_id` FK, `event_key` texto, `normalized_event` JSONB, `processing_state` (`pending`, `processed`, `failed`) | Entrada privada do worker. Cada item do webhook é identificado no canal pelo evento de origem, incluindo o tipo e o estado quando se tratar de uma atualização de entrega. O material normalizado guarda apenas dados necessários para processar ou retomar o item. A retenção desse conteúdo será decidida antes do uso com dados reais. |

- Ao receber, persistir o evento antes de confirmar o recebimento. O worker usa o UUID da entrada no Redis. Reentrega com a mesma chave reaproveita a entrada. A mensagem recebida é única por conversa e `provider_message_id` quando informado. Para canal com fila padrão, o trabalho novo pode aparecer nela. Canais ainda sem destino configurado precisam ficar visíveis na entrada geral para encaminhamento manual.
- Ao enviar, criar a mensagem em `queued` com um UUID estável antes de enfileirar. Repetir a solicitação recupera a mesma mensagem. O worker registra o ID devolvido pela Meta e aplica os eventos de entrega ao registro do canal correto. Eventos que chegam antes da confirmação do envio aguardam correlação. Uma atualização atrasada de `sent` ou `delivered` preserva um `read` já confirmado.
- A sequência de entrega usa `queued`, `sending`, `sent`, `delivered`, `read` e `failed`. O retorno inicial da API e a confirmação de entrega são exibidos como estados distintos. Depois de um timeout sem confirmação do provedor, a mensagem fica em conferência antes de uma nova tentativa para evitar envio duplicado.

## Identificação do contato (16/12/2026)

Pedido do usuário: identificar com quem se fala e trabalhar com nome, CPF e telefone do cadastro nas conversas.

- **Chave do telefone:** `customers.phone_key(text)` reduz qualquer telefone brasileiro a DDD + 8 últimos dígitos, sem 55, zero de discagem e o 9 adicional do celular. Fixo (8 dígitos começando por 2 a 5) nunca tem o 9, e celular começa por 6 a 9, então a chave não confunde os dois. Leads e clientes têm índice parcial por essa chave. A `clients_overview` passou a expor `phone`, e a busca usa as views oficiais de clientes e leads, sem view duplicada.
- **Dono do número:** `messaging.identify_contact(contato)` procura pela chave entre clientes e leads ativos (lead já convertido conta como cliente, e leads com o mesmo CPF contam uma vez). Um único cliente, ou sem cliente um único lead, vincula sozinho. Mais de um devolve `ambiguous` com os candidatos, e nenhum devolve `unknown`. Um vínculo existente nunca é trocado sozinho. A função roda na chegada da primeira mensagem de um número (`twilio.apply_inbound`) e ao abrir a conversa (`GET …/identity`).
- **Na conversa:** com `unknown`, aparece a faixa "Este número não está nos seus contatos · Adicionar contato", que abre o cadastro de **cliente** com o telefone preenchido (o 9 volta no celular). O componente `AddContact` também cria **lead** pelo `LeadModal` (canal online). A tela usa cliente, por decisão do usuário, e trocar para lead é só mudar o tipo. Com `ambiguous`, a faixa mostra os candidatos para escolher. O cabeçalho mostra o nome do cadastro, o tipo do vínculo e o telefone, e a ação "Trocar contato" vincula outro cadastro (escrita direta em `messaging.contacts`, com RLS e grants por coluna).
- **Mesmo número, outro cliente:** o vínculo é do dono do número, e a mesma conversa serve a quem falar por ele. Um vínculo por chamado (o assunto da vez) fica como evolução, quando o fluxo de chamados for definido.
- **Busca:** a lista e a Nova conversa encontram por nome, CPF/CNPJ ou telefone. Com 8 dígitos ou mais, o telefone compara pelos 8 finais, aceitando com e sem o 9.
- **Nova conversa:** o **+** da página abre o modal com o contato (clientes e leads com telefone válido, 20 por página), o tipo de mensagem (texto livre; templates quando existirem) e a mensagem à direita. `messaging.open_conversation(aba, tipo, pessoa)` usa o canal Twilio cuja fila padrão está na aba (decisão do usuário), reaproveita o endereço do mesmo número pela chave, vincula o contato e abre o chamado. Depois, a primeira mensagem segue pelo envio normal. A simulação saiu da tela e continua só nos testes.
- A contagem de mensagens saiu da lista, por decisão do usuário, e a função `message_counts` foi removida.

## Projeções para a página

O piloto lê `inbox_views_overview`, `conversations_overview` e `conversation_inboxes`. Cada aba retorna conversas distintas das suas filas. A projeção Comercial também considera a fila comercial de abertura. A busca por nome é filtrada no PostgreSQL antes do limite da página. O papel `edict_backend` lê na sessão do colaborador ativo, e o schema fica privado da Data API.

- A lista retorna até 100 conversas por cursor `(last_message_at, id)`. O histórico retorna até 20 mensagens por cursor `(occurred_at, id)` e exibe cada lote do mais antigo ao mais recente. Um registro adicional determina se há próxima página. O cursor conserva a precisão do PostgreSQL.
- Os índices de conversas e mensagens seguem a ordem do cursor. A interface mantém os resultados carregados durante a próxima consulta, e preserva a posição da leitura quando insere mensagens antigas acima.
- Os endpoints de Contexto e análise usam o documento do vínculo explícito com um cliente ou lead ativo, somente no backend. Leem até quatro itens ativos por tipo de `context.timeline` e seis processos ativos. A análise usa até dez mensagens recentes para priorizar o assunto e exige referência a registros do cadastro em cada ponto. O modelo segue o fluxo `messagingBriefing`. O `audit` recebe somente a autoria, o modelo e o consumo, sem texto da análise ou dos registros.

As seguintes projeções adicionais estão planejadas.

| View proposta | Objeto da lista |
| --- | --- |
| `tickets_overview` | Chamados com fila, etapa, categoria, responsável, contato, canal e atividade recente da conversa. Atendimento, Financeiro e RH usam essa projeção com os filtros de suas abas. |
| `commercial_overview` | Contatos e conversas de prospecção, com situação e canal comercial lidos dos cadastros existentes quando houver vínculo. As filas comerciais identificam prospecções pelo histórico de chamados. O vínculo com lead ou cliente mantém o acompanhamento comercial disponível depois de encaminhar um chamado para outra equipe. |
| `conversation_timeline` | Histórico paginado de mensagens e encaminhamentos da conversa selecionada. O histórico mostra o chamado de origem quando houver. |

O vínculo com lead, cliente ou colaborador abre o cadastro de origem. As consultas reutilizam Leads, Clientes, Contexto e Usuários. Para cliente convertido, o histórico permanece no contato e a projeção pode mostrar o cliente pela origem da conversão. A exportação de um trecho relevante para `context.interactions` e a guarda de anexos em `documents` serão desenhadas em sua etapa, com o destino conferido antes de publicar.

O filtro **Meus** das filas usa o responsável atual do chamado. A referência para uma carteira comercial individual, caso seja necessária, será definida com o escritório a partir do acompanhamento comercial. Um encaminhamento operacional tem seu próprio responsável.

## Autoria, acesso e observabilidade

- As projeções usam a sessão ativa e os mesmos limites de leitura do Edict. A aba organiza o trabalho e o acesso é validado no banco. A integração roda no papel restrito `edict_backend`. A entrada de eventos e os segredos ficam em conexões privadas.
- Cadastros usam escrita direta com RLS, grants por coluna, FKs e triggers do Edict. Assumir, encaminhar e encerrar são operações de fluxo que atualizam o chamado e o histórico na mesma transação. Quando duas pessoas tentam assumir o mesmo chamado, a segunda recebe o estado atualizado para decidir novamente.
- O trigger `messaging.audit_change` registra a movimentação no `audit` com a autoria da sessão na transação de origem. A trilha recebe identificadores internos e ação. Corpo, telefone, nome, payload e credenciais ficam nas origens autorizadas.
- Falhas de envio e processamento seguem a captura central de [observabilidade](../../../skills/edict-observability/SKILL.md). O caso `131031` aparece na mensagem como falha de entrega. Só os códigos e os metadados de correlação necessários chegam ao registro de falhas. Eventos sem pessoa têm autoria de **Edict**.

## Pontos em revisão

1. Quais são as filas e etapas iniciais para as quatro abas e quais números profissionais alimentam cada fila.
2. Se o escritório quer chamados simultâneos para a mesma conversa e como atribuir uma nova mensagem se houver mais de um chamado aberto.
3. Se a aba Comercial começa pela lista de prospecções com conversa, pelos leads cadastrados ou oferece as duas listas dentro da aba.
4. Como tratar a retenção de mensagens, recibos pendentes e anexos. Como o histórico se comporta ao excluir um cliente, lead ou colaborador. O rascunho propõe desvincular o cadastro e preservar a conversa enquanto ela estiver na política de retenção.

Dependências de criação incluem `users`, `customers`, `integrations`, `audit` e o papel `edict_backend`. A leitura do contexto e a publicação de documentos entram nas suas respectivas fases.
