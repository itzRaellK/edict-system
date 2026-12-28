# Esquema documents

Cada documento tem um UUID. O cadastro no Supabase acompanha o arquivo atual, e o Backblaze conserva o original e a extração integral dos arquivos arquivados.

| Tabela | Responsabilidade |
| --- | --- |
| `documents` | Dono, área, escopo, origem, nome, chaves de armazenamento, hash, estado de processamento e cobertura. `extraction` guarda o conteúdo integral de um anexo temporário. `analysis` guarda o entendimento do processamento. `storage_purged_at` registra a conclusão da remoção de objetos de acervo. |
| `knowledge_documents` | Vínculo de um arquivo de referência (área `ai`) com um treinamento (e com as instruções, quando vierem), até 10 ativos por registro. Memórias não têm anexos. Escrita só pelas funções do executor. Ver [o schema sophia](../sophia/readme.md#instruções-e-arquivos-de-referência--em-desenho-22122026). |
| `sections` | Índice de consulta dos arquivos arquivados. Referência ao documento, posição, unidade, offsets, texto e embedding. |
| `message_documents` | Associação entre mensagem e documento, com posição. O vínculo inativa quando a mensagem de um documento arquivado é apagada. A exclusão do chat remove os anexos transitórios exclusivos. |

O acervo pessoal usa `ai/materials/{document_id}/original.ext` e `ai/materials/{document_id}/extracted.json`. O nome de download fica no cadastro. O prefixo `clients/{client_id}/documents/{document_id}/arquivo.pdf` está reservado ao módulo de clientes. Repetir um envio com o mesmo UUID e hash preserva a operação original. Uma colisão com conteúdo diferente retorna conflito.

Uma referência a arquivo em chat ou treinamento usa o UUID do documento. Quando a última referência ativa a uma fonte de conhecimento arquivada é retirada, o worker remove os objetos físicos e registra a conclusão no cadastro. O acervo pessoal independente fica disponível ao dono.

A view `documents.document_overview` reúne os documentos ativos para leitura pelo backend; `client_id` e `case_id` entraram no fim dela em 22/12/2026, para a busca ficar presa ao cliente e ao processo. Funções privadas validam dono, conversa, pedido e integridade. RLS e grants restringem a Data API. Triggers mantêm os metadados universais e registram as movimentações no audit.

A criação deste schema requer `users.users`, `sophia.conversations`, `sophia.messages`, `audit.events`, `extensions.vector` e o papel `edict_backend`. A função `sophia.register_document_run` e as funções da Sophia que consultam os documentos são instaladas após as tabelas documentais.

## Contexto documental do cliente (decisão de 05/12/2026)

Regra de produto em [documentos e acervo](../../../application/19-documentos-e-acervo.md#contexto-documental-do-cliente-decisão-de-05122026-implementada). Não há tabela nova: o contexto de um documento da pasta do cliente usa as mesmas colunas de processamento de `documents.documents`, já usadas pelos anexos do chat e pelo material de IA.

| Coluna | No documento do cliente (`area='client'`) |
|---|---|
| `processing_state` | `stored` antes do processamento, `processing` durante a execução, `ready` após a conclusão e `failed` em caso de erro. O resumo pode ser publicado antes do índice. Uma leitura com indicação de resumo pendente também pode chegar a `ready`. |
| `coverage` | `full` ou `partial` conforme a leitura; `none` para arquivos guardados sem leitura (vídeo, áudio, outros tipos ou acima de 10 MB) |
| `analysis` | Tipo (`kind`), resumo (`summary`), apontamentos (`points`), incertezas e problemas de leitura. Os achados visuais do tratamento entram em `points`. |
| `extracted_key` | Chave do manifesto em `clients/{cliente}/contexts/{documento}.json` no Backblaze, com a transcrição, os localizadores e uma cópia da análise publicada. |
| `unit_count`, `processed_units` | unidades lidas (páginas, abas, blocos) |
| `documents.sections` | trechos da transcrição com embeddings, para a busca semântica. Documento de cliente só entra numa busca presa ao cliente dele (e, se pedido, ao processo), desde 22/12/2026 | Desde 23/12/2026, cada trecho grava o modelo que gerou o embedding (`embedding_model`), preenchido por `finish_processing` e `archive_chat_document`; o reaproveitamento da etapa 8 exige o mesmo texto e o mesmo modelo, e o trecho sem modelo (os 96 anteriores) nunca é reaproveitado. Para desfazer: reaplicar as duas funções do commit anterior e remover a coluna.

**Ligação.** O documento aponta para o cliente (`client_id`) e guarda o hash do arquivo (`sha256`). A ficha e o manifesto usam o ID do documento, preservado ao renomear ou mover. A visão `context.timeline` lê `analysis` do registro da pasta. O hash pode aparecer em mais de um cadastro, porque o contrato da pasta garante a unicidade da chave de armazenamento. [Fluxos de reutilização e nova síntese](../../../plans/limites-e-persistencia-do-contexto-documental.md#uma-ficha-por-documento-e-onde-há-duplicação)

**Funções.**
- `claim_processing` aceita documentos da pasta do cliente para qualquer usuário ativo, além dos próprios documentos do usuário.
- `finish_processing` exige, para documentos do cliente, o manifesto em `clients/{cliente}/contexts/{documento}.json`.
- Em documentos do cliente, `publish_context` grava o resumo e os metadados do manifesto sob a mesma reserva de processamento, antes da indexação. `restore_context` publica um manifesto já verificado e encerra a reserva sem reconstruir o índice. A visão de Contexto e a consulta direta usam o resumo e o manifesto mesmo se a indexação estiver pendente ou falhar.
- `delete_client_document` apaga também as seções e devolve o manifesto para remoção no Backblaze.

**Removido.** O schema `workflows` (contexto de execução e job de qualidade, criados em 04/12/2026 e nunca usados).

## Vínculo de documento com processo (escrita direta, 06/12/2026)

`documents.case_documents` liga um documento de outra pasta do cliente a um processo, sem duplicar o arquivo. O app grava direto: reativa o vínculo existente (`UPDATE status`) ou cria (`INSERT case_id, document_id`); remover inativa. O trigger `documents.check_case_document` exige processo ativo e documento ativo do mesmo cliente, fora da pasta de processo. RLS: usuário logado e ativo; sem DELETE direto (o vínculo sai em cascata quando o processo é excluído). A antiga `set_case_reference` foi removida.

## Pastas do Financeiro · 21/12/2026

`documents.folders` guarda as pastas dentro do Financeiro de cada cliente. Cada uma tem um nome (`name`, único por cliente) ou um processo (`case_id`, um por processo), nunca os dois. `documents.documents.folder_id` só é aceito com `category = 'financial'`, e uma pasta com documentos não é excluída. O caminho no Backblaze usa o ID da pasta, então renomear não move arquivos.

A escrita é direta, com validação em `check_folder` e audit por trigger. A view `documents.client_folders` traz o nome (ou o do processo) e a contagem, e deve ser criada depois de `matters.client_cases`. As funções de envio e mudança de pasta recebem `p_folder`.

## A conferir: `documents.documents.extraction` (anotado em 22/12/2026)

A pedido do usuário, conferir depois o que exatamente essa coluna guarda e para que serve. O que se sabe até agora: é jsonb, está vazia nos registros atuais e guarda a extração dos anexos do chat (`retention='chat'`), que saem quando o chat é excluído. A busca dentro da conversa (`edict-backend/src/document-processing/archive.ts`, consulta com `jsonb_array_elements(v.extraction->'units')`) e a leitura do anexo dependem dela. Nos demais documentos, a extração fica no Backblaze (`extracted_key`). Para retirar o jsonb do banco, seria preciso levar também a extração dos anexos do chat ao Backblaze e mudar a busca.

## Catálogo de tipos de documento (etapa 5 do pipeline documental, 23/12/2026, **aplicado**)

Desenho aprovado e **aplicado no Supabase em 23/12/2026** (banco de testes, decisão do usuário). O catálogo começa vazio. Plano: [pipeline documental integrado](../../../plans/pipeline-documental-integrado.md#etapa-5--catálogo-de-tipos-do-escritório).

### Três responsabilidades, em lugares diferentes

| | O que é | Onde fica | Quem muda |
|---|---|---|---|
| **Tipo de documento** | o que o documento é: nome canônico, descrição, sinônimos e como reconhecê-lo pelo texto | `documents.document_types`, `document_type_aliases`, `document_type_markers` | qualquer usuário ativo |
| **Configuração do escritório** | o que o escritório faz com cada tipo: pasta padrão, padrão de nome, quando reter para conferência | `documents.document_type_settings` (uma linha por tipo, opcional) | qualquer usuário ativo |
| **Regra de processamento** | o que vale sempre, para segurança e integridade | só no código (`edict-backend/src`) | só por mudança de código |

**Regras de processamento que nunca vão para o catálogo:**
- validação de CPF/CNPJ;
- decisão do titular (`documentHolder`);
- isolamento por cliente e processo;
- retenção mínima: página em branco, ilegível ou de rotação incerta;
- tipos de arquivo fora de propósito;
- limpeza do nome do arquivo (caracteres proibidos, tamanho);
- o formato `{CPF/CNPJ} - {título}`, como padrão global;
- o tratamento de tipos desconhecidos.

O catálogo pode acrescentar retenção, mas não tirar a retenção obrigatória.

### Tabelas propostas

Todas com as colunas universais (`status`, criação, alteração e inativação), escrita direta com validação em CHECK/FK/trigger, RLS pela sessão (`users.current_actor_id()`) e audit pelo `audit.log_change()`.

**`documents.document_types`**: o tipo.

| Coluna | Tipo | Regra |
|---|---|---|
| `id` | uuid | identificador estável. Nome e sinônimos podem mudar; o id não. Sem coluna `code` (os catálogos não têm código desde 05/12/2026) |
| `name` | text | nome canônico e título do arquivo (`RG`, `CNH`, `Comprovante de residência`). Único entre os ativos, sem diferenciar maiúsculas e acentos |
| `description` | text, opcional | o que é, para o escritório e para o modelo distinguir tipos parecidos |

**`documents.document_type_aliases`**: os sinônimos.

| Coluna | Tipo | Regra |
|---|---|---|
| `id` | uuid | |
| `type_id` | uuid, FK `document_types` | |
| `alias` | text | outro nome do mesmo tipo (`Carteira de identidade` → `RG`). Único entre os ativos, sem diferenciar maiúsculas e acentos, e diferente de qualquer `name` ativo: um nome leva a um só tipo |

**`documents.document_type_markers`**: reconhecimento pelo texto, sem modelo.

| Coluna | Tipo | Regra |
|---|---|---|
| `id` | uuid | |
| `type_id` | uuid, FK | |
| `phrase` | text | frase que identifica o tipo (`Notificação do indeferimento`), comparada sem maiúsculas e acentos |
| `place` | text: `title` ou `anywhere` | `title`: a frase é o título da página (as primeiras linhas, como a triagem já faz); `anywhere`: em qualquer linha |

O critério é deliberadamente simples (frase e lugar). Um tipo sem marcadores é sempre decidido pelo modelo. Expressões regulares ficam no código, se um dia forem necessárias, porque um padrão mal escrito por uma tela trava a triagem.

**`documents.document_type_settings`**: a configuração do escritório por tipo (opcional; sem linha, vale o padrão do código).

| Coluna | Tipo | Regra |
|---|---|---|
| `type_id` | uuid, PK e FK | uma configuração por tipo |
| `category` | text: `personal`, `office`, `process` ou `financial`, opcional | pasta padrão. Os mesmos valores de `documents.documents.category`. `process` (decisão do usuário em 28/12/2026, aplicado) leva à pasta do processo: o código identifica o processo pelo tipo de ação, protocolo ou CNJ que a pessoa disse, usa o único processo do cliente ou, sem identificação, mostra os processos dele para a pessoa escolher. Sem valor, vale a regra do código (`preparedCategory`) |
| `title_pattern` | text, opcional | padrão de nome com marcadores fixos: `{tipo}`, `{titular}`, `{data}`. O código monta `{CPF/CNPJ} - {título}` e limpa o resultado; sem valor, vale o padrão global |
| `review_back_side` | boolean, padrão false | reter quando só uma face chegar (documento de frente e verso) |
| `review_valid_days` | integer, opcional | reter quando o documento for mais antigo que isso (comprovante de residência de até 90 dias, por exemplo). A data vem da leitura; sem data legível, vira pendência, não retenção |

As colunas de retenção são poucas e de propósito: cada regra nova de retenção é uma coluna nova, discutida antes. Isso evita um campo livre que vire uma linguagem de regras.

### Versionamento e histórico

- **Decisão do usuário:** histórico permanente, com autor, data, valor anterior e valor novo, enquanto o catálogo existir.
- O `audit.log_change()` já grava o autor, a data e a foto do estado novo, mas a foto (`audit.event_snapshots`) dura 90 dias e não guarda o valor anterior.
- **Proposta:**
  - a foto da alteração passa a incluir o valor anterior dos campos alterados (`campo: antes → depois`), no próprio trigger comum;
  - a retenção da foto vira por tabela: as quatro do catálogo ficam permanentes e as outras seguem com 90 dias;
  - as duas mudanças são no `audit`, valem para qualquer tabela e precisam de aprovação própria.
- **A ficha guarda a versão do catálogo que usou:** o id do tipo e a data da alteração mais recente do catálogo. Um documento processado antes de uma mudança continua com o tipo que recebeu. A mudança não reprocessa nada sozinha; reprocessar é pedido explícito (invalidação seletiva da ficha).

### Ativação e inativação

- Tipo inativo não é oferecido ao agrupamento e não reconhece documento pelos marcadores.
- Documentos que já têm o tipo continuam com ele, e a consulta mostra o nome mesmo inativo.
- Inativar um tipo não inativa os documentos.
- Reativar devolve o tipo, os sinônimos e os marcadores ativos.
- Hard delete só sem referência; com referência, a FK recusa.

### Compatibilidade com os documentos existentes

- Os documentos de hoje têm o tipo em texto livre (`analysis.kind`, no manifesto e na coluna `analysis`) e nenhuma ligação com o catálogo.
- **Proposta mínima:** não mudar `documents.documents` agora. A ligação fica na ficha (o id do tipo no campo `type`). A consulta acha o tipo de um documento antigo pelo nome ou pelo sinônimo, sem diferenciar maiúsculas e acentos, na hora da leitura, sem gravar.
- Uma coluna `document_type_id` em `documents.documents` só entra se a tela precisar filtrar por tipo. Seria uma decisão separada, com preenchimento só para quem for reprocessado.
- Nada é convertido em massa.

### Tipos desconhecidos

- O agrupamento recebe os nomes e sinônimos ativos e escolhe um.
- Quando nenhum serve, ele propõe um nome. O documento segue com esse nome, como hoje, mas com o tipo **proposto** na ficha (sem id e com confiança `inferido`) e uma pendência "tipo fora do catálogo".
- A pasta vem da regra do código, e o nome do arquivo, do padrão global.
- A lista de tipos propostos sai das fichas e serve para o escritório decidir o que cadastrar. Não há tabela de propostas e nada é cadastrado sozinho.
- Contestação que afeta a classificação ou o destino (pasta, nome) retém para conferência (decisão do usuário), na etapa 6.

### SQL (23/12/2026), **aplicado**

As seções "Catalogo de tipos de documento" nos sete arquivos (`01` a `07`) foram aprovadas pelo usuário e aplicadas no Supabase, cada uma em transação. O papel `edict_backend` lê só a view `documents.document_catalog`, sem acesso às tabelas.

**Ordem real de criação:**
1. as funções de `03`: `documents.plain_name` e `documents.valid_title_pattern` (usadas pelos índices e CHECKs);
2. as tabelas de `01`;
3. as views de `02`;
4. os triggers de `04` (dependem de `documents.check_document_type_name`, `documents.check_document_type_marker`, `users.set_record_metadata`, `users.require_active_references` e `audit.log_change`);
5. RLS (`05`) e grants (`06`).

`07` carrega os 13 tipos aprovados pelo usuário em 28/12/2026 (Pessoais, Escritório e Processo), com sinônimos e duas frases de título. Foram cadastrados no Supabase na mesma data, pela função `documents.save_document_type`.

**Ressalvas do usuário atendidas no SQL:**
- **Sinônimo ambíguo:** um nome leva a um só tipo ativo. O índice único (sem acento nem maiúscula) cobre o nome repetido e o sinônimo repetido; o trigger `check_name` recusa o sinônimo igual ao nome de outro tipo e vice-versa, serializado por trava da transação.
- **Conflito de marcadores:** a mesma frase no mesmo lugar não reconhece dois tipos ativos. A frase tem no mínimo 6 caracteres. Uma frase contida em outra é resolvida no código: a mais longa vence, e o empate vai para o modelo.
- **Versão do catálogo na ficha:** a view `documents.document_catalog` entrega o catálogo ativo inteiro e a `version` (md5 do conteúdo ativo, ordenado). A versão muda com qualquer inclusão, alteração, inativação ou exclusão.
- **Padrão de nome validado antes de salvar:** `documents.valid_title_pattern` aceita só `{tipo}` (obrigatório), `{titular}` e `{data}`, sem caracteres proibidos em nome de arquivo nem chaves soltas, até 200 caracteres.

**Conferência** (`edict-backend/scripts/check-document-catalog.mjs`): o SQL foi executado no banco real numa única transação, **sempre desfeita**. Foram 23 de 23 conferências:
- a criação na ordem acima;
- nome normalizado;
- o mesmo nome com outro acento ou maiúscula recusado;
- nome igual a sinônimo e sinônimo igual a nome recusados;
- sinônimo repetido recusado;
- marcador repetido recusado; a mesma frase em outro lugar aceita;
- marcador curto recusado;
- padrões de nome válidos e inválidos;
- segunda configuração recusada;
- versão do catálogo, que muda ao inativar;
- nome de tipo inativo reaproveitado;
- sinônimo para tipo inativo recusado;
- eventos de audit na mesma transação;
- exclusão em cascata;
- nada restou no banco.

**Tipos inativos (correção pedida pelo usuário):** a unicidade de sinônimos e marcadores saiu dos índices únicos (um índice não enxerga se o tipo está ativo) e foi para os triggers `check_name` e `check_marker`, que só olham tipos ativos (`documents.document_type_name_taken`, `documents.document_type_marker_taken`, em plpgsql para poderem ser criadas antes das tabelas).
- O sinônimo e o marcador de um tipo inativo não travam outro tipo.
- **Reativar um tipo** confere de novo os sinônimos e marcadores ativos dele contra os tipos ativos e recusa o conflito (`document_type_name_ambiguous`, `document_type_marker_ambiguous`). Para reativar, é preciso inativar antes o que conflita.
- O nome do tipo continua com índice único entre os ativos.

Conferência final: 27 de 27 (`check-document-catalog.mjs`, agora sobre o banco aplicado, sem deixar registro).

### Tela e histórico (23/12/2026, aplicado)

- **`documents.document_types_overview`:** devolve os sinônimos (`[{id,alias}]`), os marcadores (`[{id,phrase,place}]`) e `settings_id`, para a tela editar e remover cada um. Foi recriada (DROP e CREATE) em transação; a definição anterior foi guardada fora do repositório.
- **`documents.document_type_history`** (nova, sessão): eventos do tipo e dos seus sinônimos, marcadores e configuração, com a foto permanente (antes e depois), o autor (`Edict` quando sem pessoa) e `type_id`. O filho é ligado ao tipo pelo `type_id` da foto.
- **Para desfazer:** recriar a view anterior a partir do commit `aa15c67` e apagar a de histórico.

### Fora deste desenho

- Uma configuração global do escritório (padrão de nome geral, pasta padrão geral): continua constante no código até haver pedido.
- Permissões de edição: nenhuma, por decisão do usuário.
- Tela: aba em Configurações com o `CatalogPage`, a desenhar depois da aprovação das tabelas.
