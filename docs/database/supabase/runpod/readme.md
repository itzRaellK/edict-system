# Schema `runpod`

**Estado: aplicado e conferido no Supabase em 10/12/2026**, com autorização do usuário. SQLs nas sete categorias desta pasta. Em 11/12/2026, os dois cadastros de pods foram mantidos ativos a pedido do usuário, o original `4aiuw7hmsygvcr` e o `twjzg3pfgy5413` (A40, Suécia), ambos com automático desligado. São cadastros operacionais, fora de reference data.

## Objetivo

Schema próprio da integração com o RunPod, para tudo o que se refere ao site e às suas funcionalidades. `integrations` continua guardando o cadastro da integração e as secrets: um único conjunto "RunPod" com as duas chaves, `RUNPOD_API_KEY` (conta: pods, saldo, gastos) e `RUNPOD_VLLM_KEY` (acesso aos modelos). Um conjunto duplicado com o mesmo nome foi juntado ao original e excluído em 10/12/2026, com audit. Aqui ficam:

- a configuração de cada pod de GPU (controle manual ou automático e horário), editada em Integrações → RunPod;
- o histórico de saldo e de gastos da conta, lido da API do RunPod, para acompanhar custos na própria aplicação.

Outras integrações pagas poderão ter schema próprio no mesmo molde. Uma visão única de custos de todas elas pode vir depois, como view sobre esses schemas.

## Decisões confirmadas

- Schema separado por integração (decisão do usuário em 10/12/2026).
- Controle do pod pelo painel: ligar e desligar à mão, e uma chave para o automático, desligada por padrão.
- Horário do automático editável, sempre em horário de Brasília, padrão das 7h às 19h.
- Sem RPC de CRUD: escrita direta na tabela, com validação por CHECK, campos universais por `set_record_metadata`, audit por trigger e acesso por RLS. Leitura por views paginadas no servidor (100 por página na tabela, 20 opções por página nos filtros). RPC só para contagens.
- Nenhuma variável de ambiente: endereço da API e limites de chamada continuam em `settings.ts`.

## Tabelas propostas

### `runpod.pods`

Um registro por pod que o Edict controla.

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | uuid | Chave interna |
| `pod_id` | text | ID do pod no RunPod (ex.: `4aiuw7hmsygvcr`), único |
| `name` | text | Nome exibido (ex.: "Leitura de documentos") |
| `automatic` | boolean | Automático ligado; padrão `false` |
| `start_time` | time | Hora de ligar, horário de Brasília; padrão 07:00 |
| `stop_time` | time | Hora de desligar, horário de Brasília; padrão 19:00; maior que `start_time` |
| `weekdays` | smallint[] | Dias da semana do automático (1 = segunda … 7 = domingo); padrão segunda a sexta |
| `idle_minutes` | integer | Fora do horário, desliga depois desses minutos sem uso; padrão 30 |
| campos universais | | `status`, `created_at`, `created_by`, `updated_at`, `updated_by`, `inactivated_at`, `inactivated_by` |

O estado do pod (ligado, parado, ligando) e a GPU não são gravados: vêm da API do RunPod na hora em que a aba é aberta.

**Inventário em Integrações → RunPod.** O backend consulta a lista paginada de pods de GPU da conta. A tabela inclui os pods criados por migração e associa os cadastros ativos por `pod_id`. Os controles de edição, ligar e desligar usam o cadastro ativo. A descoberta de um pod na conta não muda o destino usado pela Sophia nem habilita seu agendamento.

**Criação pelo Edict.** O backend consulta o catálogo Secure Cloud e solicita o provisionamento com as credenciais mantidas no Vault. Com o identificador retornado, o Electron grava `integration_id`, `pod_id` e `name` diretamente na tabela pela sessão autenticada. O cadastro usa o padrão manual e o audit pelo trigger existente. A criação não exige alteração na estrutura do banco nem remove um pod anterior.

### `runpod.balances`

Leituras do saldo da conta, gravadas pelo backend na sessão de quem abre ou atualiza Integrações → RunPod. Uma recarga aparece como aumento de saldo entre duas leituras.

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | uuid | Chave interna |
| `read_at` | timestamptz | Momento da leitura |
| `balance` | numeric(18,6) | Saldo |
| `currency` | char(3) | Moeda ISO 4217, padrão `USD` |
| campos universais | | Como acima |

### `runpod.charges`

Gasto por pod e por período, sincronizado da API (`GET /v2/billing/pods`).

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | uuid | Chave interna |
| `pod_id` | uuid | FK para `runpod.pods` |
| `period_start` | timestamptz | Início do período cobrado |
| `period_end` | timestamptz | Fim do período; maior que `period_start` |
| `amount` | numeric(18,6) | Valor cobrado no período, maior ou igual a zero |
| `currency` | char(3) | Moeda ISO 4217, padrão `USD` |
| campos universais | | Como acima |

Único por (`pod_id`, `period_start`): sincronizar de novo atualiza o período em vez de duplicar.

## Views propostas

- `runpod.pods_overview`: pods com configuração e última alteração, para Integrações → RunPod.
- `runpod.balances_overview` e `runpod.charges_overview`: histórico paginado no servidor, com filtros por período e pod.
- Contagens e totais do painel (gasto no dia, no mês) por RPC, como combinado.

## Acesso

- **Desktop (`authenticated`):** lê pelas views, totais por `runpod.charge_totals(de, até)` e escreve direto a configuração em `runpod.pods`, por `id` (grants por coluna: nome, automático, horários, dias, minutos sem uso e status). Não grava saldo nem gastos.
- **Backend (`edict_backend`):** lê a configuração do pod e grava `balances` e `charges` na sessão da pessoa (RLS por `users.current_actor_id()`). Não altera a configuração do pod. Sem pessoa na sessão (agendamento do worker e leitura de documentos), lê os pods ativos por `runpod.backend_pods()`, `SECURITY DEFINER` com EXECUTE só para `edict_backend` (aplicada em 11/12/2026), guardada por um minuto em memória.
- **Inventário, estado e controle:** rotas da API (`GET /v1/runpod/pods`, `GET /v1/runpod/pods/:id`, `POST …/start`, `POST …/stop`), com a chave do RunPod só no backend. Cada ação grava `runpod.pod_start`/`runpod.pod_stop` em `audit.events` (`source runpod.pods`); a abertura pelo automático grava com autor `edict`.
- **Audit:** `runpod.log_change` registra criação, alteração, inativação e exclusão das três tabelas.

## Valores monetários (regra de 10/12/2026)

Valores de uso cobrados por tempo, tokens ou caracteres usam `numeric(18,6)` com a moeda ISO 4217 ao lado (`currency char(3)`, CHECK de três letras maiúsculas); totais são somados sobre os valores completos e arredondados só na tela. Valores em centavos (salários) continuam com 2 casas. A padronização das integrações seguintes segue este schema.

## Pendências e dúvidas

- A chave `RUNPOD_API_KEY` precisa da permissão **Billing → Read** para ler saldo e gastos. Hoje só tem Pods.
- A API v2 do RunPod está em beta. Os campos exatos da resposta de saldo e de gastos serão conferidos antes do SQL.
- A configuração já vem do banco: as constantes `pod.id`, `pod.hours`, `pod.automatic` e `idleMinutes` saíram de `settings.ts` (11/12/2026), onde ficam só o endereço da API e os intervalos técnicos.
- Gravar saldo e gastos sem pessoa na sessão (sincronização pelo worker) ainda vai precisar de uma função própria, junto com a etapa de saldo e gastos.
