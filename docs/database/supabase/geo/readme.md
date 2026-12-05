# Schema `geo` — base oficial e consulta de CEP

Data: 30/11/2026. Estrutura criada no Supabase PostgreSQL 17.12 em `2026-11-30T15:39:10.654118Z` e conferida em `2026-11-30T15:39:59.356318Z`. Carga inicial: **27 UFs e 5.571 entradas da base municipal do IBGE**, exibidas como cidades.

## Escopo confirmado

O usuário escolheu começar somente pela base oficial original, permitindo enriquecimento futuro manual ou por sincronização de outras fontes. Nesta etapa foram criadas duas tabelas: `geo.states` e `geo.cities`.

Não há tabelas separadas para “cidade” e “município”, nem importação de distritos/vilas como cidades adicionais. Na interface, usar **Cidade** e **Endereço**. Nenhuma base nacional de CEPs foi importada.

As fontes usadas são públicas e oficiais para a divisão territorial:

- [UFs do IBGE](https://servicodados.ibge.gov.br/api/v1/localidades/estados?orderBy=id).
- [Base municipal do IBGE, no formato nivelado](https://servicodados.ibge.gov.br/api/v1/localidades/municipios?view=nivelado&orderBy=id).
- [Códigos oficiais dos municípios](https://www.ibge.gov.br/explica/codigos-dos-municipios.php).
- [Definição de distritos e municípios pelo IBGE](https://educa.ibge.gov.br/jovens/materias-especiais/22754-um-pais-com-quase-seis-mil-municipios.html).

A lista importada segue integralmente o endpoint municipal do IBGE, incluindo as unidades equivalentes que ele retorna. Nomes iguais em níveis geográficos diferentes não são motivo para fundir registros. Distritos são divisões vinculadas à cidade de referência, não linhas adicionais em `cities`.

## Colunas das tabelas

### `geo.states`

| Coluna específica | Tipo | Finalidade |
| --- | --- | --- |
| `id` | `uuid` | PK interna estável |
| `ibge_code` | `varchar(2)` | Código oficial da UF; único em todos os estados do registro |
| `abbreviation` | `varchar(2)` | Sigla da UF, única |
| `name` | `text` | Nome oficial |

### `geo.cities`

| Coluna específica | Tipo | Finalidade |
| --- | --- | --- |
| `id` | `uuid` | PK interna estável; referenciada pelo cadastro |
| `ibge_code` | `varchar(7)` | Código oficial da base municipal; único em todos os estados do registro |
| `state_id` | `uuid` | FK obrigatória para `geo.states.id` |
| `name` | `text` | Nome oficial; nomes não são únicos e não determinam identidade |

### Padrão universal nas duas tabelas

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `status` | `text` | `active` ou `inactive`; padrão `active` |
| `created_at` | `timestamptz` | Data/hora da criação, preservada em alterações |
| `created_by` | `uuid`, opcional | FK para `users.users.id`; autor humano quando houver |
| `updated_at` | `timestamptz` | Data/hora da última alteração |
| `updated_by` | `uuid`, opcional | FK para `users.users.id`; último autor humano quando houver |
| `inactivated_at` | `timestamptz`, opcional | Data/hora da inativação vigente |
| `inactivated_by` | `uuid`, opcional | FK para `users.users.id`; autor da inativação quando houver |

As tabelas reutilizam `users.set_record_metadata()` e `users.guard_hard_delete()`, sem duplicar funções genéricas. Inativar preenche a data/autoria da inativação e atualiza a última alteração; reativar limpa a inativação e preserva a criação. Na carga administrativa inicial não foi inventado um usuário: os autores humanos ficaram nulos.

A exclusão física permanece protegida pelo guard existente e não é liberada sem a integração com audit. O schema de auditoria tem regras próprias e continua fora desta entrega.

## Identidade, duplicidades e sincronização

- O código IBGE é a chave de correspondência da fonte; `id` é a identidade interna usada nas FKs.
- Nomes não são usados para deduplicar. Cidades homônimas em UFs diferentes permanecem distintas, assim como códigos oficiais distintos.
- Código de UF tem dois dígitos; código municipal tem sete. Registros de distrito não são aceitos no lugar de município.
- Respostas repetidas com o mesmo código e conteúdo são consolidadas. Conteúdos conflitantes para o mesmo código interrompem a normalização antes de gravar; não escolher silenciosamente o último.
- A cidade precisa apontar para uma UF presente na carga e coerente com seu código oficial. O normalizador também confere a sigla quando recebida.
- A importação usa o retorno nivelado do IBGE. Não depende de microrregião/mesorregião preenchidas; isso evita descartar cidades novas. Boa Esperança do Norte, código `5101837`, veio sem a hierarquia antiga e foi incluída.
- A chave externa permanece única mesmo em registros inativos. Isso impede recriar a mesma cidade com outro UUID. Reimportação encontra a linha existente pelo código.
- A carga usa `ON CONFLICT (ibge_code)` e só atualiza nome, sigla e vínculo oficial quando mudaram. Não substitui IDs, não reativa registros e não escreve campos que não pertencem à fonte.
- Reaplicar a mesma carga preserva contagens, UUIDs, datas e autoria. Ausência em uma resposta não apaga nem inativa automaticamente uma localidade.
- Não existe sincronização periódica, agendamento ou endpoint administrativo de escrita nesta entrega. O módulo de fonte e a carga são reutilizáveis para a implementação posterior desse fluxo.

O módulo [geo-source.mjs](../../../../edict-desktop-app/scripts/database/geo-source.mjs) consulta e normaliza a fonte e gera SQL apenas de referência pública. Não lê credenciais, grava no banco, chama modelos de IA ou consulta CEPs.

## Enriquecimento futuro

Os UUIDs internos e o vínculo estado–cidade permitem acrescentar informações sem trocar as referências dos cadastros. Campos ou entidades adicionais serão definidos quando houver necessidade concreta; não foram criadas tabelas preventivas.

Se distritos, vilas e outras localidades forem incluídos depois, deverão manter seu tipo e vínculo com a cidade de referência. Não inseri-los em `cities` somente por terem um nome popular de cidade. Dados de outras fontes precisarão de correspondência explícita com a identidade oficial; não unir nomes parecidos automaticamente.

Os campos oficiais atualmente existentes são controlados pela fonte IBGE. Enriquecimentos manuais ou de outras fontes deverão ficar fora da lista de campos sobrescritos pelo sincronizador, conforme o contrato que vier a ser aprovado.

## CEP sob demanda

O fluxo definido para a aplicação usa o [ViaCEP](https://viacep.com.br/), cuja resposta inclui o campo `ibge`:

1. A pessoa informa um CEP válido de oito dígitos.
2. A aplicação consulta `https://viacep.com.br/ws/{cep}/json/`.
3. Usa `ibge` para localizar `geo.cities.ibge_code` e confere a UF pelo estado relacionado.
4. Preenche `users.users.city_id` com o UUID encontrado.
5. Usa os dados de endereço disponíveis para ajudar no preenchimento; número e complemento são conferidos pela pessoa.
6. Ao salvar o cadastro, mantém apenas o CEP/endereço daquele usuário, sem criar um catálogo global de CEPs.

A correspondência não usa o texto de `localidade` como identidade da cidade. O campo de endereço retornado pelo provedor é apresentado como **Endereço** na interface.

CEP inexistente, resposta sem código IBGE válido, cidade ainda ausente da base ou falha do serviço não devem criar uma cidade por nome ou associar outra automaticamente. A pessoa poderá conferir/selecionar uma cidade oficial ou solicitar atualização da base; o preenchimento em andamento deve ser preservado.

Foi validado um exemplo público real: CEP `01001000` → IBGE `3550308` → São Paulo/SP em `geo.cities`. A resposta do CEP não foi salva como base de dados. A interface e a chamada de CEP no aplicativo ainda não foram implementadas; não apresentar o exemplo como cobertura integral dos CEPs.

## Acesso e instalação

RLS está habilitada nas duas tabelas. `authenticated` pode apenas consultar referências ativas; cidades de UFs inativas também são ocultadas. `service_role` recebeu somente uso do schema e leitura explícita. Clientes não têm privilégios de inclusão, atualização, exclusão ou truncate. As permissões e operações administrativas serão ligadas ao contrato corporativo depois.

A inspeção de `authenticator` encontrou `pgrst.db_schemas=public,graphql_public,users`. O schema `geo` ainda não foi acrescentado à exposição da Data API. A configuração dessa exposição deverá ser feita ao conectar a consulta na aplicação; criar tabelas e grants não altera essa lista automaticamente.

A ordem de instalação validada é: instalar os sete SQLs de `users` primeiro, depois os sete de `geo` em ordem numérica, em uma transação para este segundo conjunto.

| Arquivo | Conteúdo |
| --- | --- |
| `01_geo_tables.sql` | Schema, tabelas, índices, FKs e ligação de `users.users.city_id` com `geo.cities.id` |
| `02_geo_views.sql` | Sem views adicionais |
| `03_geo_functions.sql` | Sem funções adicionais; documenta o reuso das funções de `users` |
| `04_geo_triggers.sql` | Quatro triggers de metadados e proteção de exclusão |
| `05_geo_rls.sql` | RLS e leitura das referências ativas |
| `06_geo_grants.sql` | Privilégios mínimos e leitura dos catálogos |
| `07_geo_reference_data.sql` | Carga pública autorizada do IBGE, com fonte, data e contagens no cabeçalho |

A FK `users_city_id_fkey` fica em `01_geo_tables.sql` porque só pode ser criada depois de ambos os schemas. Isso resolve a dependência entre os metadados de geo, que referenciam usuários, e o cadastro, que referencia a cidade. Os scripts não são migrations nem atualização destrutiva de banco existente.

## Validação concluída

- `npm run test:core`: onze testes passaram, incluindo seis casos da fonte geográfica.
- Ensaio remoto com rollback verificou a criação, as contagens, os campos padrão e a preservação dos objetos externos, permitindo somente a nova FK de cidade e seus triggers internos necessários.
- Reaplicação da carga preservou UUIDs, contagens e metadados; uma cidade inativa permaneceu inativa.
- Foram verificadas leitura de catálogo, ocultação de cidades de UF inativa e rejeição de escrita por `authenticated`.
- Aplicação definitiva em uma transação, seguida de consulta ao catálogo: duas tabelas, quatorze campos universais, quatro triggers, 27 UFs, 5.571 códigos municipais distintos e FK de usuários validada.
- Nenhum dado pessoal ou cópia de recuperação foi exportado. Não foram alterados registros de usuários ou contas Auth. Somente os dados públicos de referência autorizados foram inseridos.

## Integracao com o formulario de usuario - 02/12/2026

A lupa no CEP consulta ViaCEP pelo main do Electron e resolve geo.cities por IBGE e UF atraves de users.resolve_postal_city, sem exposicao direta de geo ou gravacao de catalogo de CEPs. Rotulos Cidade - UF. A consulta publica 01001000 foi conferida com a cidade oficial correspondente; consulta de UF divergente retorna null.
