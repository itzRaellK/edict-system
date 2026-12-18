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

### `petitions.petition_types` (tipo de peça)

Exemplos: petição inicial, embargos.

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `name` | `varchar(120)` | Obrigatório; único sem diferenciar maiúsculas |

### `petitions.petition_type_versions`

Cada versão reúne o DOCX base e o prompt geral, que mudam juntos.

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `petition_type_id` | `uuid` | FK para `petitions.petition_types` |
| `number` | `integer` | Sequencial por tipo |
| `instructions` | `text` | Prompt geral: seções, redação, negrito e textos fixos |
| `storage_key` | `text` | `petitions/bases/{id}.docx` no Backblaze, da versão em que o arquivo foi enviado |
| `file_id` | `text` | Versão exata do arquivo no Backblaze |
| `sha256` | `char(64)` | Hash do arquivo |
| `published_at`, `published_by` | `timestamptz`, `uuid` | Vazios no rascunho |

Alterar só o prompt cria uma versão que aponta para o mesmo arquivo.

### `petitions.themes` (tema)

Exemplo: "BPC/LOAS à pessoa com deficiência", do tipo petição inicial.

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `petition_type_id` | `uuid` | FK para `petitions.petition_types` |
| `matter_type_id` | `uuid` | FK para `matters.matter_types`; vazio quando serve a qualquer tipo de ação |
| `name` | `varchar(160)` | Obrigatório; único por tipo de peça |

O mesmo tipo de ação pode ter vários temas. O catálogo tem um único "Benefício de Prestação Continuada (BPC/LOAS)", que atende pessoa com deficiência e pessoa idosa; nesse caso, a pessoa escolhe o tema.

### `petitions.theme_versions`

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `theme_id` | `uuid` | FK para `petitions.themes` |
| `number` | `integer` | Sequencial por tema |
| `instructions` | `text` | Prompt do tema |
| `published_at`, `published_by` | `timestamptz`, `uuid` | Vazios no rascunho |

Nas duas tabelas de versão há no máximo um rascunho, e vale a publicada de maior número. Versão publicada não muda (trigger); editar cria outro rascunho. Tipo e tema têm versões separadas, então ajustar um tema não afeta os demais.

### `petitions.petitions` (peça)

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `case_id` | `uuid` | FK para `matters.cases`, `ON DELETE RESTRICT` |
| `theme_id` | `uuid` | FK para `petitions.themes`; o tipo de peça vem do tema |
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
| `petition_type_version_id` | `uuid` | Versão do tipo usada: DOCX base e prompt geral |
| `theme_version_id` | `uuid` | Versão do tema usada |
| `base_draft_id` | `uuid` | Rascunho corrigido; obrigatório em `correction` |
| `state` | `text` | `queued`, `running`, `completed`, `failed` |
| `run_until` | `timestamptz` | Prazo da execução |
| `finished_at` | `timestamptz` | Fim |
| `error_code` | `varchar(64)` | Só em `failed` |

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

### `petitions.generation_sources` (fontes por bloco)

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `generation_id` | `uuid` | FK para `petitions.generations` |
| `block` | `varchar(40)` | Indicador do bloco, gravado no DOCX para localizar o trecho mesmo após edições |
| `document_id` | `uuid` | FK para `documents.documents`; `SET NULL` na exclusão do documento |
| `page` | `integer` | Página, quando houver |

### `petitions.pending_items` (a conferir)

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `petition_id` | `uuid` | FK para `petitions.petitions` |
| `generation_id` | `uuid` | Geração que apontou a pendência |
| `block` | `varchar(40)` | Bloco da pendência, quando houver |
| `description` | `text` | O que falta e qual documento ou ação resolve |
| `resolved_at`, `resolved_by` | `timestamptz`, `uuid` | Resolução pela pessoa |

## Cadastros de endereçamento

As iniciais previdenciárias precisam do juízo, da subseção e da agência do INSS com endereço. O RMadv resolve esses dados com três tabelas de referência: agências do INSS, municípios de cada agência e jurisdição por município.

O mesmo conteúdo serviria aqui ligado a `geo` pelo código IBGE. Fica fora da primeira versão do schema até a decisão sobre trazer esses cadastros. Sem eles, esses dados saem como `[A conferir: ...]`; a IA não deduz competência.

## Escrita e acesso

- Criar, editar e inativar são escritas diretas, com CHECK, FK, triggers e RLS por `users.current_actor_id()`. O audit vem do trigger comum `audit.log_change()`.
- Gerações, fontes e rascunhos `generated` são gravados pelo backend (`edict_backend`).
- Concluir é fluxo do backend: guarda o DOCX na pasta do processo e só então preenche `concluded_at` e `document_id`.
- Excluir uma peça remove rascunhos, gerações, fontes e pendências em cascata, e o backend apaga os arquivos. O documento concluído continua na pasta do processo.

## Ajuste necessário em `traces`

`traces.runs.conversation_id` é obrigatório, e uma peça iniciada pela tela não tem conversa. Para registrar tokens e duração, a coluna precisa aceitar vazio e a tabela precisa de `generation_id`, com exatamente um dos dois preenchido. Retenção de 30 dias e pseudonimização continuam iguais.

## Dependências de instalação

Depois de `users`, `audit`, `geo`, `customers`, `matters`, `documents` e `traces`.
