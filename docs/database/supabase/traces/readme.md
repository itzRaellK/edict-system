# Schema traces

Estado: aprovado pelo usuário em 09/12/2026 e aplicado no Supabase na mesma data. Os SQLs desta pasta refletem a estrutura conferida.

## Finalidade

Entender como a Sophia trabalha em cada pedido:

- o que foi perguntado e respondido;
- quais subagentes, ferramentas e modelos foram usados, e em que ordem;
- tempo e tokens de cada passo;
- onde e por que um pedido falhou.

É o registro interno de execução, no lugar de um serviço externo de traces. Os logs do worker continuam só com metadados.

## Decisões do usuário (09/12/2026)

- **Imutável, como o `audit`.** Um trace é a fotografia de uma execução: nasce gravado pelo backend e não é editado, inativado nem reativado. Por isso `traces` é a segunda exceção à regra dos campos universais (`status`, `created_*`, `updated_*`, `inactivated_*`), com a mesma lógica do `audit`. UPDATE e TRUNCATE são recusados por trigger.
- **Texto pseudonimizado.** Pergunta, resposta e entradas e saídas de cada passo são gravadas como foram ao provedor: CPF, CNPJ, RG, PIS, telefone, e-mail e CEP aparecem como marcadores (`[CPF_1]`). O mapa que desfaz os marcadores fica só em memória e nunca é gravado. Nomes e conteúdo continuam legíveis. Imagens e arquivos não são copiados: aparecem como `[imagem]`/`[arquivo]`.
- **Retenção de 30 dias, apagando junto com a conversa.** Diferente do `audit`, a exclusão existe, por dois caminhos:
  - excluir a conversa (hard delete) apaga os traces dela em cascata;
  - a limpeza diária remove os traces com mais de 30 dias por `traces.purge_expired()`, que grava um evento `traces.purged` em `audit.events` com a quantidade removida.

  Conversas por voz são temporárias e apagadas ao encerrar, então os traces delas também somem. Excluir o usuário (hard delete) também apaga os traces dele.
- **Sem jsonb.** Colunas comuns para filtrar e contar; os textos trocados com o modelo ficam em `text`.

## Tabelas

### traces.runs — um registro por pedido

| Coluna | Tipo | Regra |
|---|---|---|
| id | uuid | PK, gerado pelo backend |
| request_id | uuid | único; o pedido (`sophia.messages.request_id`) |
| conversation_id | uuid | FK `sophia.conversations`, ON DELETE CASCADE |
| actor_id | uuid | FK `users.users`, ON DELETE CASCADE |
| provider | text | provedor escolhido no pedido (`openai`, `anthropic`) |
| started_at | timestamptz | início da execução |
| finished_at | timestamptz | fim; ≥ started_at |
| outcome | text | `completed`, `failed` ou `cancelled` |
| error_code | text | código interno da falha (`invalid_model_response`, `provider_billing_anthropic`…); só com outcome diferente de `completed` |
| question | text | mensagem da pessoa, pseudonimizada |
| answer | text | resposta final, pseudonimizada; nula em falhas |

### traces.steps — cada passo do pedido, em árvore

| Coluna | Tipo | Regra |
|---|---|---|
| id | uuid | PK, gerado pelo backend |
| run_id | uuid | FK `traces.runs`, ON DELETE CASCADE |
| parent_id | uuid | FK `traces.steps`, ON DELETE CASCADE; nulo no primeiro nível |
| sequence | integer | ordem de início dentro do pedido; única por run |
| kind | text | `model_call`, `subagent` ou `tool` |
| name | text | `sophia_response`, `subagent_result`, `record_management`, `context_manager`, `prepare_client_change`… |
| model | text | modelo, só em `model_call` |
| input_tokens / output_tokens | integer | só em `model_call` |
| started_at | timestamptz | início do passo |
| duration_ms | integer | ≥ 0 |
| outcome | text | `completed`, `failed` ou `cancelled` |
| error_code | text | código interno da falha do passo |
| input | text | o que o passo recebeu: instruções e mensagens no `model_call`; o pedido no subagente ou na ferramenta |
| output | text | o que o passo devolveu |

Cada texto é limitado a 200.000 caracteres no backend (o excedente é cortado com `…`).

## Acesso

- `edict_backend` só insere (INSERT por coluna), em uma transação no fim de cada pedido. Não tem SELECT, UPDATE nem DELETE.
- Clientes (`anon`, `authenticated`) não têm acesso. A leitura, por enquanto, é pela conexão administrativa. Uma tela ou view de leitura é proposta futura, não implementada.
- Falha ao gravar o trace nunca derruba o pedido: o backend registra `trace.write_failed` no log e segue.

## Ordem de instalação

Pré-requisitos: `users.users`, `sophia.conversations`, `audit.events` e o papel `edict_backend`. Depois: 01 tables, 03 functions, 04 triggers, 05 rls, 06 grants. 02 e 07 não têm objetos.

## Consultas úteis

```sql
-- Últimos pedidos com falha e o passo que falhou
SELECT r.started_at, r.error_code, s.kind, s.name, s.error_code AS step_error
FROM traces.runs r LEFT JOIN traces.steps s ON s.run_id = r.id AND s.outcome = 'failed'
WHERE r.outcome = 'failed' ORDER BY r.started_at DESC LIMIT 20;

-- Tempo e tokens por subagente/ferramenta nos últimos 7 dias
SELECT kind, name, count(*), round(avg(duration_ms)) AS avg_ms, sum(input_tokens) AS input_tokens, sum(output_tokens) AS output_tokens
FROM traces.steps WHERE started_at > now() - interval '7 days' GROUP BY kind, name ORDER BY count(*) DESC;
```
