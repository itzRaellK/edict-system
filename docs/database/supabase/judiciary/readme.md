# Schema `judiciary` — jurisdição e jurisprudência (proposta)

Data: 21/12/2026. **Ainda não existe no banco.** A separação foi decidida pelo usuário: jurisdição e jurisprudência no mesmo schema, em tabelas próprias, e o INSS em [outro schema](../inss/readme.md). As colunas abaixo aguardam aprovação.

## Para que serve

1. A cidade da parte define o juízo. Com ela, o código preenche o endereçamento e a linha de data da peça.
2. A peça cita só precedente cadastrado e conferido. O agente não cita julgado por conta própria.

## Tabelas

Todas têm as colunas universais (`status`, criação, alteração e inativação). As cidades são as de `geo.cities`.

### `judiciary.courts` · tribunais

| Coluna         | Tipo   | Finalidade                              |
| -------------- | ------ | --------------------------------------- |
| `id`           | `uuid` | PK                                      |
| `abbreviation` | `text` | Sigla única, como TRF6, TJMG, STJ e TNU |
| `name`         | `text` | Nome oficial                            |

### `judiciary.judicial_units` · subseções e comarcas

| Coluna     | Tipo   | Finalidade                                                    |
| ---------- | ------ | ------------------------------------------------------------- |
| `id`       | `uuid` | PK                                                            |
| `court_id` | `uuid` | Tribunal                                                      |
| `kind`     | `text` | `federal_subsection` (subseção) ou `state_district` (comarca) |
| `name`     | `text` | Nome usado no endereçamento                                   |
| `city_id`  | `uuid` | Cidade-sede                                                   |

### `judiciary.unit_cities` · qual juízo atende cada cidade

| Coluna             | Tipo   | Finalidade                            |
| ------------------ | ------ | ------------------------------------- |
| `id`               | `uuid` | PK                                    |
| `judicial_unit_id` | `uuid` | Subseção ou comarca                   |
| `city_id`          | `uuid` | Cidade atendida                       |
| `source_url`       | `text` | Página oficial de onde veio o vínculo |
| `verified_on`      | `date` | Data da conferência                   |

Uma cidade tem no máximo uma subseção e uma comarca ativas.

### `judiciary.precedents` · jurisprudência

| Coluna             | Tipo             | Finalidade                                       |
| ------------------ | ---------------- | ------------------------------------------------ |
| `id`               | `uuid`           | PK                                               |
| `court_id`         | `uuid`           | Tribunal                                         |
| `practice_area_id` | `uuid`           | Área, de `matters.practice_areas`                |
| `kind`             | `text`           | `theme` (tema) ou `summary` (súmula)             |
| `number`           | `integer`        | Número, único por tribunal e tipo                |
| `subject`          | `text`           | Assunto                                          |
| `question`         | `text`, opcional | Questão submetida a julgamento                   |
| `thesis`           | `text`, opcional | Tese ou enunciado oficial, literal               |
| `situation`        | `text`           | Situação no tribunal, como julgado ou transitado |
| `citable`          | `boolean`        | Pode ser citado. Exige `thesis`                  |
| `source_url`       | `text`           | Página oficial                                   |
| `judged_on`        | `date`, opcional | Data do julgamento                               |
| `verified_on`      | `date`           | Data da conferência                              |

## Uso nas peças

- O código acha a subseção pela cidade do cliente e a entrega pronta. Sem vínculo, a peça sai com `[A conferir: ...]`.
- O agente recebe os precedentes citáveis da área e escolhe os que servem ao caso. Depois, o código recusa a citação de tema ou súmula fora do cadastro.

## De onde vêm os dados

- O RMadv tem os mesmos cadastros no RMdata: `pecas.jurisdicoes_municipios`, `jurisprudencia_temas` e `jurisprudencia_processos`. Os arquivos do repositório trazem só a estrutura; os registros estão no banco.
- Fonte oficial das subseções de Minas: [jurisdições da SJMG](https://sjmg.trf6.jus.br/jurisdicoes/).

## O que o RMadv faz e o plano dele previa

- **Já faz:** acha a subseção pelo município e pela UF do cliente e a entrega pronta ao agente. Sem agência vinculada à cidade, usa a da cidade-sede da subseção.
- **Previa:** carga da tabela da SJMG conferida pelo código do IBGE, com grafias diferentes e duplicidades revisadas; município vindo do comprovante de residência; e especialidade da perícia conforme a jurisdição, a partir de uma planilha do setor.
- **Vai para uma pessoa conferir:** endereço divergente, cidade ambígua ou competência excepcional.

## A decidir

1. Aprovar as colunas.
2. Importar do RMdata ou carregar das fontes oficiais.
3. Prazo e regras do comprovante de residência por subseção: hoje são um texto no guia da petição inicial e podem virar tabela depois.
4. Especialidade da perícia por jurisdição: depende da planilha do setor.
