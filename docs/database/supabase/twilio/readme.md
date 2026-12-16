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
| `error_codes` | `code` (único) e `description` em português | Motivo real de cada falha da Twilio (pedido do usuário em 16/12/2026). O histórico das Conversas traz a descrição junto da mensagem (`deliveryReason`). Um código sem cadastro aparece como "erro N da Twilio", para ser incluído. Escrita direta por usuário ativo (RLS e grants por coluna), sem RPC. Os 14 códigos iniciais estão em `07_twilio_reference_data.sql` |
| `usage_records` | `usage_date`, `category`, `description`, `count`/`count_unit`, `usage`/`usage_unit`, `price`, `currency` | Único por dia e categoria. Guarda `totalprice` e as categorias com uso ou custo. Só atualiza quando algum valor muda |

Views: `balances_overview`, `usage_overview`, `messages_overview` e `error_codes_overview`. RPC de totais: `usage_totals(de, até)`, a soma de `totalprice` por moeda.

## Funções do provedor

| Função | Papel | O que faz |
| --- | --- | --- |
| `receive_webhook(url, assinatura, pares)` | `edict_backend` | Confere a assinatura (HMAC-SHA1 do endereço seguido dos pares em ordem de nome, com o Auth Token do Vault) e o Account SID, e entrega a `ingest_event` |
| `ingest_event(params, url, origem)` | interna | Grava o evento e processa: mensagem recebida ou status de entrega. Falha no processamento marca o evento como `failed` e registra em `failures`, sem dados da mensagem |
| `backend_channels()` e `import_inbound(itens)` | `edict_backend` | Remetentes dos canais Twilio e gravação das mensagens recebidas lidas da API, pelo mesmo `ingest_event` |
| `apply_inbound(params)` | interna | Identifica o canal por `To` e `AccountSid`. Cria ou reaproveita contato (`ProfileName`), endereço (`WaId`), conversa e chamado na fila padrão do canal, e grava a mensagem. Sem texto, grava `[Anexo recebido]` até existir tratamento de mídia |
| `claim_outbound(id, forçar)` | `edict_backend` | Reserva a mensagem (`queued` → `sending`) e devolve remetente, destino e texto. Uma segunda chamada não devolve nada. Enquanto uma mensagem anterior da mesma conversa, do último minuto, ainda não chegou a `sent`, devolve `blocked`: o worker espera (250 ms entre conferências, até 15 s) e só então envia, para o cliente receber na ordem escrita |
| `finish_outbound(id, sid, estado, erro)` | `edict_backend` | Com SID, a Twilio aceitou. Sem SID, recusou, e a mensagem fica `failed` com `twilio_<código>` |
| `pending_reconciliation(n)` e `reconcile_messages(itens)` | `edict_backend` | Mensagens dos últimos sete dias sem preço ou sem estado final, conferidas na Twilio e aplicadas como um status |
| `save_balance(saldo, moeda)` e `save_usage(itens)` | `edict_backend` | Gravação do saldo e do uso pelo worker |

O receptor é chamado pela API. Um papel próprio para uma Edge Function (`edict_webhook`) chegou a ser criado e foi removido no mesmo dia, quando o receptor passou para o backend.

## Fluxo

- **Recebimento (decisão do usuário em 16/12/2026):** o webhook fica no nosso backend. A Twilio chama o túnel ngrok, que leva à rota pública `POST /v1/twilio/webhook` da API, sem sessão. A rota repassa endereço público, assinatura e pares a `twilio.receive_webhook`. A resposta é TwiML vazio (200), 403 para assinatura ausente ou inválida e 503 sem túnel ou credenciais. A rota aceita só formulário de até 64 KB, com limite de requisições.
- **Túnel:** a própria API abre o túnel pelo SDK oficial (`@ngrok/ngrok`, versão fixada, `src/integrations/tunnel.ts`), com o authtoken e o domínio estático gratuito do Vault, no conjunto **ngrok** (`NGROK_AUTHTOKEN` e `NGROK_DOMAIN`). A política de tráfego deixa passar só `POST /v1/twilio/webhook`, e o resto recebe 404 no próprio ngrok. Só a API abre o túnel, porque o plano gratuito aceita uma sessão por domínio. Sem as secrets, a API segue sem túnel e tenta de novo a cada minuto. O endereço público é `https://` + domínio, usado na assinatura e no status callback do worker. Na VPS, troca-se só o domínio no Vault.
- **Envio:** a API grava a mensagem `queued` na sessão do colaborador e entrega o id à fila `edict-messaging`. O worker reserva, chama `POST …/Messages.json` com `StatusCallback` = endereço público do túnel + rota do webhook + `?message=<id>`, e grava o resultado. Sem resposta da Twilio, a mensagem fica em `sending` para conferência, nunca é reenviada às cegas.
- **Busca de mensagens recebidas:** o job `twilio.inbound` do worker, a cada 10 s, lê na API as mensagens recebidas desde ontem nos remetentes dos canais e grava pelo mesmo caminho do webhook. As já gravadas são ignoradas pela chave do evento. No trial, é a única entrada; com o webhook, recupera o que se perder com o túnel ou a máquina fora do ar.
- **Custos e conciliação:** o job `twilio.sync` do worker, a cada hora (`syncCron` em `settings.ts`), grava o saldo, o uso diário dos últimos três dias e o estado e o preço das mensagens recentes.

## Na página Conversas

- O compositor fica ativo nas conversas simuladas e nas da Twilio. O rótulo "Simulação" aparece só nas simuladas.
- Enquanto a página está aberta e visível, a lista relê a primeira página a cada 10 s e a conversa aberta relê as 20 mensagens mais recentes a cada 5 s (`messagingRefresh` em `shared/messaging.ts`). Só as conversas novas ou alteradas, as mensagens novas e os estados de entrega são reconciliados, sem recarregar a página e sem mover a leitura. Ao voltar à janela, a página relê na hora.
- A falha de entrega mostra a descrição cadastrada em `twilio.error_codes`, por exemplo "Não enviada: no WhatsApp de teste da Twilio, só é possível enviar mensagens por template aprovado, não texto livre."
- **Ordem (16/12/2026, revisada com a recomendação da Twilio):** a Twilio não garante a ordem de entrega e recomenda só enviar a mensagem seguinte depois que a anterior avançou. A conversa é ordenada pelo **horário real** de cada mensagem (`occurred_at`). Nas nossas, é quando o Edict gravou o envio. Nas do cliente, é o `date_created` da Twilio (quando ela recebeu, em segundos), que vem na busca pela API. No webhook, que não traz horário, vale a chegada. Assim, A (nossa), X (cliente) e B (nossa) ficam nessa ordem mesmo que X chegue ao Edict depois de B. O teste no banco confirmou. Todo horário sai da API em UTC com microssegundos, no mesmo formato. Na tela, as mensagens ainda saindo ficam no fim, na ordem escrita, e uma entrega sai de cada vez. No worker, depois de aceita, a mensagem é acompanhada na API (a cada 500 ms, até 12 s) até `sent`, e a seguinte da conversa só é reservada quando a anterior chegou a `sent` ou falhou. Com uma anterior presa, a seguinte sai após 15 s. Limite: dois horários no mesmo segundo podem trocar de lugar, porque a Twilio informa só segundos.
- O envio é otimista (16/12/2026): a mensagem aparece na hora, com o som `submit` e o estado "Enviando", e o compositor fica livre para a próxima. Os estados exibidos são Enviando (`queued` e `sending`), Enviada, Entregue, Lida e Não enviada. Se a API não responder, o aviso "Não consegui enviar sua mensagem. Tente novamente." aparece abaixo da própria mensagem, com "Tentar novamente", que reusa o mesmo id. Mensagem recebida na conversa aberta toca `reply`, e falha toca `error`.
- Latência medida em 16/12/2026: cada ida e volta ao Supabase (`us-west-2`) leva cerca de 216 ms a partir do backend local, e a Twilio responde em 130 a 200 ms. O envio foi reduzido de 7 para 3 idas ao banco, e passou de cerca de 1,5 s para 675 ms. Desde 16/12/2026, o token é conferido no próprio backend com as chaves públicas do Supabase Auth (ES256), sem uma chamada ao Auth por pedido.

## Canal de teste (conta trial)

Cadastro operacional em `messaging.channels` (16/12/2026): **WhatsApp Twilio (trial)**, `provider` `twilio`, remetente `whatsapp:+17372508034`, fila padrão Atendimento, ligado ao conjunto Twilio. Fica fora do reference data. No número do escritório, troca-se o remetente do canal.

Descobertas do teste real (16/12/2026):
- O "Try out WhatsApp" do trial novo usa o número trial da conta (+1 737 250 8034) e o código `join twilio-trial`, e só aceita o tester verificado. O número não aparece em `IncomingPhoneNumbers`.
- As configurações do sandbox (o campo *When a message comes in*) ficam atrás do upgrade. A Twilio entrega as mensagens a um webhook padrão próprio, que responde com o erro **12300** (Invalid Content-Type). Por isso, no trial, a entrada é a busca pela API.
- As respostas automáticas da própria Twilio saem como `outbound-api`/`delivered`. Uma resposta nossa em texto livre, dentro da janela de 24 h, foi recusada com **21654 (ContentSid Required)**: no trial novo, o WhatsApp só envia por *Content Template* aprovado. O texto livre depende do upgrade.
- **Nono dígito:** o WhatsApp identificou o celular sem o 9 extra (+55 33 9967-6518), e o `join` só foi aceito depois de verificar o tester nesse formato. O Edict identifica a pessoa pelo `WaId` e responde no mesmo formato. Ao ligar uma conversa a lead ou cliente pelo telefone, a comparação precisa aceitar o número com e sem o 9.

## A descobrir

- Retorno real do envio pelo sandbox (`POST …/Messages.json`) e o preço cobrado por mensagem.
- Payload real do webhook de mensagem recebida e do status callback no sandbox.
- Categorias de uso do WhatsApp que valem cartões próprios em Integrações.
- Retenção de `webhook_events`.
- Upgrade da conta: libera o webhook do sandbox e os senders próprios.
