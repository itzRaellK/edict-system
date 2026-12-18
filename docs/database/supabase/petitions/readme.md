# Schema `petitions`: peças

Data: 18/12/2026. Estado: **proposta em revisão. Nada foi aplicado no Supabase e ainda não há SQL.**

O fluxo, a interface e as diferenças em relação ao RMadv estão em [peças](../../../application/29-pecas.md).

## O que já existe e não se repete aqui

| Necessidade | Onde está |
| --- | --- |
| Processo, cliente, responsável, tipo de ação, estágio | `matters.cases` |
| Provas do cliente, com tipo, resumo e transcrição por página | `documents.documents` e `documents.case_documents` |
| Peça concluída na pasta do processo | `documents.documents`, categoria `process` |
| Movimentações | `audit.events`, por trigger |
| Erros | `failures`, por `recordFailure` |
| Chamadas de modelo, tokens e duração | `traces`, com o ajuste descrito no fim |

## Tabelas

O bloco universal (`status`, criação, atualização e inativação) fica implícito em todas.

### `petitions.playbooks` (roteiro)

Ensina a IA a preparar um tipo de peça. Exemplo: "BPC/LOAS à pessoa com deficiência, petição inicial".

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `name` | `varchar(160)` | Obrigatório; único sem diferenciar maiúsculas |

### `petitions.playbook_matter_types`

Tipos de ação em que o roteiro pode ser usado.

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `playbook_id` | `uuid` | FK para `petitions.playbooks` |
| `matter_type_id` | `uuid` | FK para `matters.matter_types`; único por roteiro |

O mesmo tipo pode ter vários roteiros. O catálogo atual tem um único "Benefício de Prestação Continuada (BPC/LOAS)", que atende pessoa com deficiência e pessoa idosa. Nesse caso, a pessoa escolhe o roteiro ao iniciar a peça.

### `petitions.playbook_versions`

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `playbook_id` | `uuid` | FK para `petitions.playbooks` |
| `number` | `integer` | Sequencial por roteiro |
| `shared_instructions` | `text` | Redação de referência e regras válidas na criação e na revisão |
| `creation_instructions` | `text` | Instruções da criação |
| `review_instructions` | `text` | Instruções da revisão |
| `published_at`, `published_by` | `timestamptz`, `uuid` | Vazios no rascunho |

Há no máximo um rascunho por roteiro. A versão em uso é a publicada de maior número. Depois de publicada, a versão e seus modelos não mudam (trigger); editar cria outro rascunho.

`shared_instructions` existe porque os dois prompts LOAS do RMadv repetem a mesma redação de referência e o mesmo catálogo de modelos. Com o texto em um só lugar, criação e revisão não divergem.

### `petitions.templates` (modelo DOCX)

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `playbook_version_id` | `uuid` | FK para `petitions.playbook_versions` |
| `name` | `varchar(160)` | Exemplo: "Vínculo encerrado e Bolsa Família"; único por versão |
| `usage_guidance` | `text` | Quando usar este modelo; é o que a IA lê para escolher |
| `sort_order` | `integer` | Posição na lista |
| `storage_key` | `text` | `petitions/templates/{id}.docx` no Backblaze; único por versão |
| `file_id` | `text` | Versão exata do arquivo no Backblaze |
| `sha256` | `char(64)` | Hash do arquivo |

Os campos `{{campo}}` são lidos do próprio DOCX, sem cópia no banco. Uma versão nova do roteiro pode apontar para o mesmo arquivo da anterior.

### `petitions.petitions` (peça)

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `case_id` | `uuid` | FK para `matters.cases`, `ON DELETE RESTRICT` |
| `playbook_id` | `uuid` | FK para `petitions.playbooks` |
| `instructions` | `text` | Opcional: orientação da pessoa para este caso |
| `concluded_at`, `concluded_by` | `timestamptz`, `uuid` | Conclusão pela pessoa, após a conferência |
| `document_id` | `uuid` | FK para `documents.documents`: arquivo final na pasta do processo |

Cliente, responsável e tipo de ação vêm do processo. A situação mostrada na tela é calculada na view, sem coluna gravada:

| Situação | Condição |
| --- | --- |
| Gerando | Há geração `queued` ou `running` |
| Falhou | A última geração falhou e não há rascunho |
| Em conferência | Há rascunho e a peça não foi concluída |
| Concluída | `concluded_at` preenchido |

### `petitions.generations` (execução da IA)

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `uuid` | PK; também é o id do job |
| `petition_id` | `uuid` | FK para `petitions.petitions` |
| `kind` | `text` | `creation` ou `correction` |
| `playbook_version_id` | `uuid` | Versão do roteiro usada |
| `template_id` | `uuid` | Modelo escolhido pela IA ou pela pessoa; vazio até a escolha |
| `base_draft_id` | `uuid` | Rascunho corrigido; obrigatório em `correction` |
| `state` | `text` | `queued`, `running`, `completed`, `failed` |
| `run_until` | `timestamptz` | Prazo da execução |
| `finished_at` | `timestamptz` | Fim |
| `error_code` | `varchar(64)` | Só em `failed`; `template_undecided` pede que a pessoa escolha o modelo e gere de novo |

Um índice único parcial garante uma geração em andamento por peça. `state` é estado técnico de execução, como `documents.processing_state`, e não a situação de negócio.

### `petitions.drafts` (rascunho DOCX)

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `petition_id` | `uuid` | FK para `petitions.petitions` |
| `number` | `integer` | Sequencial por peça; o maior é o atual |
| `origin` | `text` | `generated`, `edited` ou `uploaded` |
| `generation_id` | `uuid` | Obrigatório em `generated` |
| `storage_key` | `text` | `clients/{cliente}/petitions/{peça}/{rascunho}.docx`; único |
| `file_id` | `text` | Versão exata do arquivo no Backblaze |
| `sha256` | `char(64)` | Hash do arquivo |

Cada gravação cria um rascunho; nenhum é sobrescrito. Quem salva informa o número que abriu e o banco recusa a gravação se já houver outro mais novo.

### `petitions.generation_sources` (fontes por campo)

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `generation_id` | `uuid` | FK para `petitions.generations` |
| `field` | `varchar(80)` | Campo do modelo, como `der` |
| `document_id` | `uuid` | FK para `documents.documents`; `SET NULL` na exclusão do documento |
| `page` | `integer` | Página, quando houver |

### `petitions.pending_items` (a conferir)

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `petition_id` | `uuid` | FK para `petitions.petitions` |
| `generation_id` | `uuid` | Geração que apontou a pendência |
| `field` | `varchar(80)` | Campo do modelo, quando houver |
| `description` | `text` | O que falta e qual documento ou ação resolve |
| `resolved_at`, `resolved_by` | `timestamptz`, `uuid` | Resolução pela pessoa |

## Cadastros de endereçamento

Todos os modelos LOAS pedem `orgao_julgador`, `subsecao`, `cidade_jurisdicao`, `cidade_agencia_inss` e `endereco_inss`. O RMadv resolve esses campos com três tabelas de referência: agências do INSS, municípios de cada agência e jurisdição por município.

O mesmo conteúdo serviria aqui ligado a `geo` pelo código IBGE. Fica fora da primeira versão do schema até a decisão sobre trazer esses cadastros. Sem eles, os campos saem como `[A conferir: ...]`; a IA não deduz competência.

## Escrita e acesso

- Criar, editar e inativar são escritas diretas, com CHECK, FK, triggers e RLS por `users.current_actor_id()`. O audit vem do trigger comum `audit.log_change()`.
- Gerações, fontes e rascunhos `generated` são gravados pelo backend (`edict_backend`).
- Concluir é fluxo do backend: guarda o DOCX na pasta do processo e só então preenche `concluded_at` e `document_id`.
- Excluir uma peça remove rascunhos, gerações, fontes e pendências em cascata, e o backend apaga os arquivos. O documento concluído continua na pasta do processo.

## Ajuste necessário em `traces`

`traces.runs.conversation_id` é obrigatório, e uma peça iniciada pela tela não tem conversa. Para registrar tokens e duração, a coluna precisa aceitar vazio e a tabela precisa de `generation_id`, com exatamente um dos dois preenchido. Retenção de 30 dias e pseudonimização continuam iguais.

## Dependências de instalação

Depois de `users`, `audit`, `geo`, `customers`, `matters`, `documents` e `traces`.
