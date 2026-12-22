# Contrato de Registros do sistema pela Sophia

Data: 08/12/2026; clientes em 09/12/2026 e processos em 15/12/2026. Estado: **implementado em leads, clientes, movimentações, demandas e processos**. O agente Registros do sistema é compartilhado pelos tipos de registro da aplicação.

## Objetivo

Os tipos de registro integrados usam um fluxo comum para consultar, criar, atualizar, inativar, reativar e excluir, em um item ou em lote. Cada tipo declara seus campos e suas regras. Proposta, cartão de confirmação, gravação, resultado por item e audit são comuns.

## Regras do contrato

1. **Operações:** `create`, `update`, `inactivate`, `reactivate` e `delete`. O agente usa consultas de leitura para localizar os registros, como `record_search` para clientes e leads e a consulta de contexto para movimentações e demandas.
2. **Tudo em lote:** cada proposta tem de 1 a 50 itens da mesma operação. Dados comuns a todos os itens vão em `shared`.
3. **Proposta antes da escrita:** a Sophia prepara, o cartão mostra cada item e a pessoa confirma ou descarta. Em um cartão com um único item, o nome aparece uma vez. CPF/CNPJ e tipo de ação ficam junto do nome quando há espaço, e os demais dados ficam na expansão. A confirmação pode tirar itens. A [conversa por voz](23-voz-da-sophia.md#confirmar-propostas-por-voz) usa o mesmo cartão e o mesmo executor. Nada é gravado sem confirmação.
4. **Alvo inequívoco:** atualizar, inativar, reativar e excluir apontam o registro por referência (`id`, vinda da consulta). Onde aplicável, também aceitam documento ou nome completo (sem diferença de acento ou maiúsculas). Para processos, use a referência, o CNJ ou o protocolo exato. Nenhum, ou mais de um, bloqueia o item com o motivo e os candidatos. A Sophia nunca escolhe por conta própria.
5. **Itens bloqueados** aparecem no cartão com o motivo e nunca são gravados. **Avisos** informam sem bloquear, por exemplo "CPF já está em 2 leads".
6. **Versão:** cada alvo guarda o `updated_at` lido na proposta. Se o registro mudou até a confirmação, o item não é gravado ("O cadastro mudou desde a proposta").
7. **Gravação:** um lote, uma transação, sob a identidade da sessão (`set_config` local e `users.current_actor_id()`). Cada operação usa uma instrução para o lote inteiro. Se o banco recusar, os itens são regravados em savepoints próprios para dizer qual falhou, sem desfazer os outros.
8. **Banco como garantia:** CHECKs, FKs e triggers (`set_record_metadata`, `require_active_references`, audit e as regras de cada cadastro) valem para a Sophia como valem para a tela. Inativar preenche os campos de inativação; reativar os limpa; excluir é físico e gera evento em `audit`.
9. **Campos de catálogo** (referências) são resolvidos pelo nome visível: sem diferença de acento ou maiúsculas, e, quando o campo permite, com palavras em ordem, cada uma no começo de uma palavra. Um nome ambíguo bloqueia o item listando as opções.
10. **Somente o que a pessoa disse:** a Sophia não inventa nem completa dados. Campos que nunca podem ser supostos (`mustBeStated`) pedem confirmação. Campos só de criação (`createOnly`) não são alterados depois.
11. **Acesso:** papel `edict_backend` com políticas `sophia_<cadastro>_*` e grants por coluna. As leituras usam as mesmas views da tela.

## Cadastros a partir de anexos

Quando a pessoa pede para cadastrar dados de anexos, a Sophia lê a extração em lotes e apresenta um cartão por vez. CSV, Excel e texto são divididos por linhas inteiras. Em PDFs e outros documentos a divisão usa as unidades da extração, como páginas. Cada trecho informa o arquivo, a aba ou seção e, quando aplicável, o intervalo de linhas. A primeira linha de uma aba pode acompanhar os trechos posteriores como referência de colunas.

A divisão usa como alvo até 16 mil caracteres e até 50 linhas. Uma linha ou unidade que passa do alvo vai inteira em um lote próprio. O cartão continua com até 50 cadastros e informa a posição da leitura, as linhas entregues e os itens preparados. Se um arquivo teve extração parcial ou indisponível, a resposta indica quais anexos precisam de atenção. O número de linhas inclui as linhas da fonte, como cabeçalhos, e pode diferir do número de cadastros.

O próximo lote fica disponível após a decisão sobre o cartão atual. Confirmar avança para o próximo trecho. Descartar permite revisar o mesmo trecho. A continuação recupera o pedido original e confere que os anexos são os mesmos, mesmo depois de a conversa ser resumida. Uma confirmação repetida do mesmo lote reaproveita a decisão e propostas concorrentes do mesmo trecho de uma importação não duplicam a gravação.

O executor usa a capacidade de saída do provedor. Os limites de cada campo e a confirmação antes da escrita seguem o contrato do cadastro.

## Definição de um cadastro

No chat, a Sophia consulta o cadastro já no primeiro pedido de criação, mesmo quando faltam dados. A descrição recebida pelo subagente é gerada a partir de `required` e `mustBeStated` da definição. O executor aplica padrões e dados de origem, valida o que foi informado e devolve juntas as pendências de cada item. A Sophia pode pedir essas informações em uma única resposta e retomar o pedido com os dados anteriores.

Cada tipo de registro declara uma `EntityDefinition` (`edict-backend/src/record-contract.ts`) e entra na lista compartilhada em `edict-backend/src/record-adapters.ts`, usada na preparação e na confirmação da proposta.

| Item | Conteúdo |
| --- | --- |
| `entity`, `noun` | identificador e nome no singular e no plural |
| `table`, `overview`, `details`, `options` | tabela de escrita, view de lista, view de formulário (`fields`, `labels`) e view de opções de catálogo |
| `document` | coluna do documento de identificação (CPF, CNPJ) e a sua máscara |
| `fields` | campos aceitos: rótulo, coluna, tipo (texto com limite, dígitos com padrão, referência de catálogo, escolha fixa), obrigatório, só de criação, deve ser dito, exclusões mútuas (cidade do IBGE ou texto livre) |
| `defaults` | padrões de criação (ex.: situação Pendente, unidade do perfil) |
| `checks` | regras próprias por item (ex.: lead com CPF de cliente é bloqueado; CPF repetido em outros leads é aviso) |
| `errors` | tradução de recusas do banco para o motivo do item |

## Tipos de campo

- `text` (com limite), `digits` (padrão e máscara), `reference` (catálogo pelo nome visível), `choice` (opções fixas).
- `person` (08/12/2026): a pessoa pelo nome completo ou pelo CPF/CNPJ, entre clientes e leads ativos. Vale o cliente; sem ele, o lead mais recente com aquele CPF. Grava `client_id` ou `lead_id`. Pessoas diferentes com o mesmo nome bloqueiam o item.
- `datetime`: data e hora ditas (ISO 8601), nunca no futuro.
- `virtual`: resolvido pelo próprio cadastro (`resolveVirtual`) e gravado depois da linha (`afterCreate`), na mesma transação. Exemplo: a demanda da movimentação.

Cadastros no contrato: clientes, leads, movimentações e demandas do cliente (schema [context](../database/supabase/context/readme.md)) e processos (schema [matters](../database/supabase/matters/readme.md)).

## Ganchos opcionais (09/12/2026)

Usados pelos clientes; os demais cadastros não precisam deles.

| Gancho | Uso |
|---|---|
| `derive` + `derivedColumns` | colunas calculadas das outras, com o tipo SQL (tipo de pessoa pelo documento; `lead_id` da conversão) |
| `enrich` | completa a criação com dados já registrados, para o lote inteiro numa consulta (lead convertido em cliente); campos obrigatórios são conferidos depois dele. Se todos os itens foram completados, o cartão leva o nome da ação (`action`, "Converter em cliente"); num lote misto, cada item recebe o aviso |
| `removeOne` | exclusão com o que vai junto, um registro por vez (pasta do cliente: documentos e arquivos) |
| `targetDetails` | linhas extras do alvo em inativar/reativar/excluir ("Apaga também") |
| `summary` | o que os registros são, em poucas palavras; Registros do sistema monta a descrição com `noun` e `summary` de cada definição |

Clientes: nome e CPF/CNPJ obrigatórios, unidade padrão do solicitante, um cliente por documento (índice único `clients_document_key`; inativo pede reativação), RG só para pessoa física, UF só com cidade em texto livre. Criar cliente com o CPF de um lead ativo ainda sem cliente converte o lead.

## Leads (primeira implementação)

- **Campos:** Comercial externo ou Comercial online (`channel`, `createOnly`, `mustBeStated`), nome, CPF, telefone, endereço, bairro, cidade (IBGE ou texto livre), unidade, tipo de processo, situação, guia, origem e anotações.
- **Tipos de processo:** Registros do sistema consulta as opções ativas do mesmo catálogo usado no formulário. A correspondência usa primeiro o nome cadastrado. A busca pelas palavras relevantes aceita outra ordem e variantes como “temporário” e “temporária”. Com várias correspondências, ou quando encontra só semelhanças, a Sophia apresenta opções cadastradas para confirmação.
- **Padrões:** situação Pendente e unidade do perfil.
- **Regras:** CPF de cliente bloqueia a criação e a troca de CPF; CPF repetido em outros leads só gera aviso; a escolha entre Comercial externo e Comercial online fica definida na criação.
- **Acesso:** políticas `sophia_lead_select/insert/update/delete`; grants de leitura das views de lead e de `SELECT (id,status,updated_at)`, `INSERT`/`UPDATE` das colunas do formulário e `DELETE` em `customers.leads`.

## Processos

A criação pede cliente ativo, responsável, área, tipo principal e fase inicial. CNJ, protocolo e tipos secundários são opcionais. O processo começa na primeira etapa da fase. Na edição, a etapa e os tipos secundários acompanham os campos do cadastro.

A Sophia consulta processos por CNJ ou protocolo, ou lista os do cliente pelo nome ou CPF/CNPJ (`case_search`). A lista apresenta o tipo de ação de cada processo e informa o CNJ ou o protocolo quando solicitado. Com homônimos, a Sophia pede o CPF/CNPJ antes de listar. Se a pessoa quer saber de um processo específico e há vários, ela apresenta as opções e pergunta qual é.

## Contagens e listas · 21/12/2026

`record_statistics` (`edict-backend/src/record-statistics.ts`) conta, agrupa, cruza até dois campos e lista clientes, leads, processos e peças, com filtros e período. O banco conta todos os registros; o modelo só escolhe os campos e nunca soma.

| Cadastro | Campos |
| --- | --- |
| Clientes | bairro, cidade, estado, origem, unidade, pessoa física ou jurídica, veio de lead, tem processo, mês |
| Leads | tipo de ação, área, bairro, cidade, estado, unidade, situação, origem, guia, canal, já é cliente, mês |
| Processos | tipo de ação, área, fase, etapa, responsável, cliente, cidade, estado e unidade do cliente, mês |
| Peças | tipo de peça, tipo de ação, responsável, situação, cliente, mês |

O estado vem da cidade do catálogo. Cidade digitada à mão, sem UF, aparece como não informada. Toda resposta diz quantos estão sem cada informação. Clientes e leads não têm responsável; ele é do processo. Campo novo é uma linha na entidade.

## Peças (22/12/2026)

A peça entra no mesmo contrato como tipo `pleading` (`edict-backend/src/pleading-records.ts`): o pedido de escrita (`create`) ou de correção (`update`) de uma peça de um processo vira um cartão com cliente, processo, peça, pedido, responsável e orientação. Confirmar não grava um registro direto: chama o serviço de peças, que coloca a peça na fila dos agentes, e a ligação com a conversa fica em `sophia.pleading_requests`. Para isso o contrato passou a entregar ao preparo o turno (`RecordTurn`: conversa, pedido e anexos da mensagem) e à confirmação quem confirmou e onde (`RecordDecisionContext`). Os tipos existentes ignoram os dois.
