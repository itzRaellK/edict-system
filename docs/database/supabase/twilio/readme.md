# Schema `twilio`

**Estado: aplicado e conferido no Supabase de desenvolvimento em 16/12/2026**, a pedido do usuário. SQLs nas sete categorias desta pasta. A estrutura cresce conforme a descoberta dos endpoints, registrada abaixo.

## Organização (decisão do usuário em 16/12/2026)

Mesmo molde do [RunPod](../runpod/readme.md):

- **Vault:** as credenciais, cadastradas em Configurações → Secrets.
- **`integrations`:** o conjunto **Twilio** agrupa as secrets.
- **`twilio`:** schema próprio para os dados que vêm da Twilio (webhooks, mensagens e seus estados, preços, números e uso da conta).
- **`messaging`:** o domínio das Conversas, sem depender do provedor. O canal e as mensagens apontam para os registros da Twilio, e não o contrário.

A Twilio passa a ser a integração prevista para o WhatsApp das Conversas. Ela pode servir depois para SMS, voz e e-mail. A Meta direta continua documentada em [Conversas](../../../plans/central-de-contatos.md) como alternativa.

## Credenciais

| Secret | Uso |
| --- | --- |
| `TWILIO_ACCOUNT_SID` | Identifica a conta (`AC…`) nos endereços da API |
| `TWILIO_API_KEY_SID` | Usuário da autenticação Basic nas chamadas da API (`SK…`) |
| `TWILIO_API_KEY_SECRET` | Senha da autenticação Basic |
| `TWILIO_AUTH_TOKEN` | Confere a assinatura `X-Twilio-Signature` dos webhooks dentro do banco, porque a Twilio assina com ele e não com a API key, e lê o saldo pelo worker |

A key é **Restricted**, região US1, nome `edict-backend`. As permissões marcadas são:
- Messaging → Messages: Read, List e Create.
- Billing → usage: Read.
- Billing-insights → usage: Read.
- Phone-numbers → active-numbers: Read e List.
- Iam → accounts: Read.

O saldo (`/Balance.json`) não faz parte de nenhuma permissão de key restrita, segundo a [lista oficial](https://docs-resources.prod.twilio.com/documents/Twilio_Restricted_API_Keys_Permissions_-_IAM_Permissons.pdf). Por decisão do usuário em 16/12/2026, o saldo é lido com o Auth Token, só pelo worker e sem pessoa na sessão. Todas as outras chamadas usam a key restrita.

## Retornos conferidos em 16/12/2026 (conta trial)

| Chamada | Resposta | Observação |
| --- | --- | --- |
| `GET /2010-04-01/Accounts/{AC}/Messages.json` | 200 | Página com `messages`, `page`, `page_size`, `next_page_uri`. Vazia, sem envios ainda |
| `GET /2010-04-01/Accounts/{AC}/IncomingPhoneNumbers.json` | 200 | `incoming_phone_numbers` vazio: a conta não tem número próprio |
| `GET /2010-04-01/Accounts/{AC}/Usage/Records/ThisMonth.json` | 200 | Um item por `category`, com `description`, `count`/`count_unit`, `usage`/`usage_unit`, `price`/`price_unit` (`usd`, em texto), `start_date`, `end_date` e `as_of`. Paginado |
| `GET /2010-04-01/Accounts/{AC}/Balance.json` com a key | 401, código 8011 | Nenhuma key restrita alcança o saldo |
| `GET /2010-04-01/Accounts/{AC}/Balance.json` com o Auth Token | 200 | `account_sid`, `balance` (texto, `"0.0"` no trial) e `currency` (`USD`) |
| `GET /2010-04-01/Accounts/{AC}.json` | 200 com Iam → accounts | `friendly_name`, `status` (`active`), `type` (`Trial`), datas. `auth_token` vem vazio |
| `GET https://pricing.twilio.com/v1/Messaging/Countries/BR` | 401, código 20003 | Preço por país não está disponível no trial |
| `GET …/Usage/Records/Daily.json?Category=totalprice` | 200 | Um registro por dia com o gasto total (`usage_unit` = `usd`) |
| `GET https://messaging.twilio.com/v2/Channels/Senders?Channel=whatsapp` | 401, código 20003 | Senders de WhatsApp não estão disponíveis em conta trial. No teste, o WhatsApp usa o **sandbox** |

Valores numéricos da Twilio vêm como texto. Ao gravar, seguir a regra de valores de uso do projeto: `numeric(18,6)` + `currency char(3)` (ISO 4217).

## Tabelas

Todas com os campos universais. Nenhum papel escreve direto: os dados vêm da Twilio pelas funções do receptor e do worker (`SECURITY DEFINER`), e a leitura é pelas views, que exigem `users.session_access`. Audit pelo trigger comum `audit.log_change()`, com autor **Edict**.

| Tabela | Colunas de negócio | Regras |
| --- | --- | --- |
| `messages` | `message_id` (FK única para `messaging.messages`, em cascata), `message_sid` (único, `SM…`/`MM…`), `direction`, `twilio_status` (como a Twilio informa), `error_code`, `price` e `currency` | Dados do provedor de cada mensagem das Conversas. Texto e telefone ficam só em `messaging`. O estado não regride: um `sent` atrasado não desfaz um `read`. O preço vem positivo, mesmo que a Twilio informe custo com sinal negativo |
| `webhook_events` | `event_key` (única: `message:<SID>` ou `status:<SID>:<estado>`), `kind` (`message`, `status`), `message_sid`, `twilio_status`, `error_code`, `processing_state` (`pending`, `processed`, `ignored`, `failed`) | Cada webhook é gravado antes de processar, e o repetido é ignorado. Não guarda corpo, telefone nem nome. Substitui o `messaging.incoming_events` proposto para a Meta |
| `balances` | `read_at`, `balance`, `currency` | Uma leitura nova só quando o saldo muda ou a última tem mais de um dia |
| `usage_records` | `usage_date`, `category`, `description`, `count`/`count_unit`, `usage`/`usage_unit`, `price`, `currency` | Único por dia e categoria. Guarda `totalprice` e as categorias com uso ou custo. Só atualiza quando algum valor muda |

Views: `balances_overview`, `usage_overview` e `messages_overview`. RPC de totais: `usage_totals(de, até)`, a soma de `totalprice` por moeda.

## Funções do provedor

| Função | Papel | O que faz |
| --- | --- | --- |
| `receive_webhook(url, assinatura, pares)` | `edict_webhook` | Confere a assinatura (HMAC-SHA1 do endereço seguido dos pares em ordem de nome, com o Auth Token do Vault) e o Account SID. Grava o evento e processa: mensagem recebida ou status de entrega. Falha no processamento marca o evento como `failed` e registra em `failures`, sem dados da mensagem |
| `apply_inbound(params)` | interna | Identifica o canal por `To` e `AccountSid`. Cria ou reaproveita contato (`ProfileName`), endereço (`WaId`), conversa e chamado na fila padrão do canal, e grava a mensagem. Sem texto, grava `[Anexo recebido]` até existir tratamento de mídia |
| `claim_outbound(id)` | `edict_backend` | Reserva a mensagem (`queued` → `sending`) e devolve remetente, destino e texto. Uma segunda chamada não devolve nada |
| `finish_outbound(id, sid, estado, erro)` | `edict_backend` | Com SID, a Twilio aceitou. Sem SID, recusou, e a mensagem fica `failed` com `twilio_<código>` |
| `pending_reconciliation(n)` e `reconcile_messages(itens)` | `edict_backend` | Mensagens dos últimos sete dias sem preço ou sem estado final, conferidas na Twilio e aplicadas como um status |
| `save_balance(saldo, moeda)` e `save_usage(itens)` | `edict_backend` | Gravação do saldo e do uso pelo worker |

O papel `edict_webhook` (LOGIN, sem herança) foi criado em 16/12/2026 fora destes scripts, como o `edict_backend`. Ele só executa `receive_webhook`, e a senha fica apenas nas secrets da Edge Function.

## Fluxo

- **Recebimento:** Twilio → Edge Function `twilio-webhook` (`edict-backend/supabase/functions`, pública, sem JWT) → `twilio.receive_webhook`. A resposta é TwiML vazio (200), 403 para assinatura inválida e 503 sem credenciais.
- **Envio:** a API grava a mensagem `queued` na sessão do colaborador e entrega o id à fila `edict-messaging`. O worker reserva, chama `POST …/Messages.json` com `StatusCallback` = endereço da função + `?message=<id>`, e grava o resultado. Sem resposta da Twilio, a mensagem fica em `sending` para conferência, nunca é reenviada às cegas.
- **Custos e conciliação:** o job `twilio.sync` do worker, a cada hora (`syncCron` em `settings.ts`), grava o saldo, o uso diário dos últimos três dias e o estado e o preço das mensagens recentes.

## Canal do sandbox

Cadastro operacional em `messaging.channels` (16/12/2026): **WhatsApp Twilio (sandbox)**, `provider` `twilio`, remetente `whatsapp:+14155238886`, fila padrão Atendimento, ligado ao conjunto Twilio. Fica fora do reference data. No número do escritório, troca-se o remetente do canal.

## A descobrir

- Retorno real do envio pelo sandbox (`POST …/Messages.json`) e o preço cobrado por mensagem.
- Payload real do webhook de mensagem recebida e do status callback no sandbox.
- Categorias de uso do WhatsApp que valem cartões próprios em Integrações.
- Retenção de `webhook_events`.
