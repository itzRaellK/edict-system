# Schema `judiciary` — jurisdição e jurisprudência

Aplicado em 21/12/2026. Jurisdição e jurisprudência ficam no mesmo schema, em tabelas próprias, e o INSS em [outro](../inss/readme.md) (decisão do usuário).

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
| `kind`     | `text` | `federal_subsection` (subseção), `state_district` (comarca) ou `labor_court` (vara do trabalho). Só há subseções cadastradas |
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

### `judiciary.expert_specialties` · especialidade da perícia

Regra do escritório, por juízo e condição de saúde: `judicial_unit_id`, `condition` (`orthopedic`, `rheumatologic`, `cardiac`, `ophthalmic`, `psychiatric`, `other`) e `specialty`. Preenchida para Governador Valadares, Ipatinga, Teófilo Otoni e Manhuaçu.

### `judiciary.precedents` · temas dos tribunais

| Coluna | Tipo | Finalidade |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `court_id` | `uuid` | Tribunal |
| `practice_area_id` | `uuid` | Área, de `matters.practice_areas` |
| `number` | `integer` | Número do tema, único por tribunal |
| `subject`, `question` | `text` | Assunto e questão submetida a julgamento |
| `thesis` | `text`, opcional | Tese oficial, literal |
| `summary` | `text`, opcional | Resumo conferido, quando a tese não foi transcrita |
| `situation` | `text` | Situação no tribunal |
| `citable` | `boolean` | Pode fundamentar uma peça. Exige tese ou resumo |
| `notes` | `text`, opcional | O que observar ao aplicar |
| `source_url` | `text` | Página oficial |
| `judged_on`, `published_on`, `final_on` | `date`, opcionais | Julgamento, publicação e trânsito |
| `collected_on` | `date` | Data da coleta |
| `search` | `tsvector` | Busca em português, gerada pelo banco |

### `judiciary.precedent_cases` · processos do tema

`precedent_id`, `case_number`, `is_leading` (paradigma) e `source_url`.

### Views

- `federal_units`: toda cidade com a subseção, o tribunal e a sede; vazios quando falta o vínculo.
- `precedents_overview`: temas ativos com até quatro processos.

## Uso nas peças

Detalhes em [Peças](../../../application/29-pecas.md). Os precedentes entregues ao agente, e quais entraram, ficam em `pleadings.generation_precedents`.

## Carga de 21/12/2026

Minas e os temas vieram do RMdata, em transação somente leitura, sem dado de cliente. Bahia e Espírito Santo vieram direto das fontes oficiais.

| Conteúdo | Registros |
| --- | ---: |
| Minas (TRF6): subseções e cidades | 26 e 852 de 853 |
| Bahia (TRF1): subseções e cidades | 16 e 417 de 417 |
| Espírito Santo (TRF2): subseções e cidades | 6 e 78 de 78 |
| Temas (STF, STJ e TNU) | 323, dos quais 244 citáveis |
| Processos dos temas | 424 |

- Divisa Nova/MG fica sem vínculo, e a peça sai para conferência. O [mapeamento do TRF6](https://portal.trf6.jus.br/wp-content/uploads/2026/04/Compilado-Estudos-e-Mapeamento-Organizacao-Judiciaria-do-TRF6-1.pdf#page=22) indica Poços de Caldas, mas a Portaria Presi nº 170/2026 omitiu a cidade. Confirmar com a subseção antes de cadastrar.
- Os 8 temas correlatos ao previdenciário e o de assistência social entraram em Previdenciário (decisão do usuário). Ficaram de fora 23: tributário, administrativo e penal.
- Fontes das subseções: [SJMG](https://sjmg.trf6.jus.br/jurisdicoes/), [SJBA](https://www.trf1.jus.br/sjba/sjba/jurisdicao) e [Resolução TRF2-RSP-2022/00107, arts. 14 a 17](https://www10.trf2.jus.br/corregedoria/trf2-rsp-2022-00107/).
- As sedes das seções (Belo Horizonte, Salvador e Vitória) usam o nome da cidade.

## O que o RMadv faz e o plano dele previa

- **Já faz:** acha a subseção pelo município e pela UF do cliente e a entrega pronta ao agente. Sem agência vinculada à cidade, usa a da cidade-sede da subseção.
- **Previa:** carga da tabela da SJMG conferida pelo código do IBGE, com grafias diferentes e duplicidades revisadas; município vindo do comprovante de residência; e especialidade da perícia conforme a jurisdição, a partir de uma planilha do setor.
- **Vai para uma pessoa conferir:** endereço divergente, cidade ambígua ou competência excepcional.

## Falta

1. Comarcas, varas do trabalho e especialidade da perícia nas demais subseções.
2. Prazo e regras do comprovante de residência por subseção: hoje são um texto no guia da petição inicial e podem virar tabela.
3. Súmulas e decisões do TRF6 e de turmas recursais.
4. Tela para manter os cadastros. Por enquanto só o backend lê, na sessão da pessoa.
