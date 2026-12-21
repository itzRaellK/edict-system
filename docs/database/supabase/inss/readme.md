# Schema `inss` — agências do INSS

Aplicado em 21/12/2026, em schema próprio (decisão do usuário).

## Para que serve

A qualificação do INSS na petição inicial pede a cidade e o endereço da agência. O código os encontra pela cidade da parte.

## Tabelas

Todas têm as colunas universais. As cidades são as de `geo.cities`.

### `inss.agencies` · agências

| Coluna | Tipo | Finalidade |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `code` | `varchar(8)`, opcional | Código da APS, único |
| `city_id` | `uuid` | Cidade da agência |
| `address` | `text` | Rua e número |
| `neighborhood` | `text`, opcional | Bairro |
| `postal_code` | `varchar(8)` | CEP, só dígitos |
| `source_url` | `text`, opcional | Página oficial |
| `notes` | `text`, opcional | O que observar |
| `verified_on` | `date`, opcional | Data da conferência. Vazia, o endereço ainda precisa ser conferido |

### `inss.agency_cities` · qual agência atende cada cidade

| Coluna | Tipo | Finalidade |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `agency_id` | `uuid` | Agência |
| `city_id` | `uuid` | Cidade atendida, com uma agência ativa por cidade |
| `origin` | `text` | Origem do vínculo |
| `verified_on` | `date`, opcional | Data da conferência |

A view `agencies_overview` traz a agência com a cidade e as cidades que ela atende.

## Uso nas peças

1. Usa a agência que atende a cidade da parte.
2. Sem ela, usa a da cidade-sede da [subseção](../judiciary/readme.md) e avisa.
3. Entre as duas, o endereço conferido vem primeiro. Só havendo endereço não conferido, ele sai como `[A conferir: endereço]`.
4. Sem nenhuma, a peça sai com `[A conferir: ...]`.

## Carga de 21/12/2026

Oito agências e nove cidades vinculadas, do RMdata. No mesmo dia, as oito foram conferidas na [relação de unidades do INSS de 2026](https://www.gov.br/inss/pt-br/acesso-a-informacao/licitacoes-e-contratos/contratos-termos-aditivos-e-de-rescisao-administracao-central-em-brasilia/outros/2026/Localidades_de_entregas_do_equipamentos.pdf), com correção do CEP de Teófilo Otoni e do endereço de Vitória da Conquista. A mesma relação traz as demais agências do país e serve para ampliar o cadastro.
