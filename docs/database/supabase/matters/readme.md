# Schema `matters`: áreas e tipos de processo

> **Atualização de 05/12/2026 (decisão do usuário):** nesta fase de desenvolvimento não há permissões nem travas por papel. Foram removidos `users.permissions`, `users.role_permissions`, `settings.manage`, `sophia.run`, `sophia.train`, `leads.manage`, `commercial_*.access`, `is_admin()`, `admin_access` e `settings_access`. Todo usuário ativo logado usa todas as páginas, vê inativos e exclui; a única checagem é `users.require_session()` / `users.session_access`. Menções a permissões ou admin neste documento são históricas. Regra vigente no AGENTS.md.

Data: 05/12/2026. Estado: **aplicado e conferido no Supabase em 05/12/2026**, com autorização explícita do usuário. Os SQLs contêm as tabelas, as views `practice_areas_overview` e `matter_types_overview`, e as funções `save_catalog`, `set_catalog_status` e `delete_catalog`. A gestão exige `settings.manage`/admin, e o hard delete é exclusivo de admin, com audit. Os dados de referência trazem as três áreas e os 15 tipos de ação da lista sugerida, aprovada pelo usuário em 05/12/2026.

## Nome do schema

**`matters`** é o termo usado na advocacia em inglês para o caso que o escritório conduz. Ele cobre tanto o processo judicial quanto o requerimento administrativo, como um pedido no INSS, comum no previdenciário. As alternativas são mais estreitas:

- `lawsuits` se limita a ações judiciais;
- `cases` é genérico.

**O nome do schema ainda precisa ser confirmado pelo usuário.**

## Decisões confirmadas pelo usuário

1. O escritório trabalha em **três áreas iniciais**: Previdenciário, Trabalhista e Consumidor. São registros de tabela, então novas áreas podem ser criadas.
2. Cada área tem vários **tipos de ação**, e cada tipo pertence a uma área. Por exemplo, Previdenciário → auxílio por incapacidade temporária.
3. Os tipos usam o **nome oficial** usado em tribunais e escritórios, não os apelidos simplificados de hoje.
4. No cadastro do lead, o usuário escolhe a área e depois o tipo dentro dela.

## Tabelas propostas

O bloco universal de estado, autoria e inativação fica implícito nas duas tabelas.

### `matters.practice_areas`

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `name` | `varchar(80)` | Obrigatório; único sem diferenciar maiúsculas |
| `sort_order` | `integer` | Posição na lista |

Dados de referência: Previdenciário (1), Trabalhista (2), Consumidor (3).

### `matters.matter_types`

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `practice_area_id` | `uuid` | FK obrigatória para `matters.practice_areas` |
| `name` | `varchar(160)` | Nome oficial; único por área, sem diferenciar maiúsculas |
| `sort_order` | `integer` | Posição dentro da área |

O lead guarda só `matter_type_id`; a área é lida pelo tipo. Assim, os dois valores nunca se contradizem.

## Tipos de ação iniciais (aprovados em 05/12/2026)

Os nomes oficiais abaixo são uma sugestão. Só entram como dados de referência depois da aprovação do usuário.

**Previdenciário.** Vários benefícios mudaram de nome com a EC 103/2019.

| Nome oficial | Nome popular |
| --- | --- |
| Auxílio por incapacidade temporária | auxílio-doença |
| Aposentadoria por incapacidade permanente | aposentadoria por invalidez |
| Benefício de Prestação Continuada (BPC/LOAS) | — |
| Aposentadoria por idade, aposentadoria por tempo de contribuição, aposentadoria especial | — |
| Pensão por morte, salário-maternidade, auxílio-acidente, auxílio-reclusão | — |

**Trabalhista.** A ação costuma ser a reclamação trabalhista, e o que varia são os pedidos: verbas rescisórias, reconhecimento de vínculo empregatício, horas extras, adicional de insalubridade ou periculosidade. **É preciso definir** se "tipo" aqui é a ação ou o pedido principal.

**Consumidor:**
- ação declaratória de inexistência de débito;
- ação de indenização por danos morais e materiais;
- ação revisional de contrato bancário;
- ação de repetição de indébito.

## Pontos em aberto

1. Confirmar o nome `matters` para o schema.
2. Aprovar ou ajustar a lista inicial de tipos de ação em cada área.
3. Na área Trabalhista, definir se o tipo é a ação ou o pedido principal.
4. Definir quem cria e edita áreas e tipos. Sugestão: a permissão existente `settings.manage`, como os demais catálogos, numa aba de Configurações.
