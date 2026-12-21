# Schema `inss` — agências do INSS (proposta)

Data: 21/12/2026. **Ainda não existe no banco.** O schema próprio foi decidido pelo usuário. As colunas abaixo aguardam aprovação.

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
| `verified_on` | `date`, opcional | Data da conferência |

### `inss.agency_cities` · qual agência atende cada cidade

| Coluna | Tipo | Finalidade |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `agency_id` | `uuid` | Agência |
| `city_id` | `uuid` | Cidade atendida, com uma agência ativa por cidade |
| `source_url` | `text`, opcional | Origem do vínculo |
| `verified_on` | `date`, opcional | Data da conferência |

## Uso nas peças

1. Usa a agência vinculada à cidade da parte.
2. Sem vínculo, usa a agência da cidade-sede da [subseção](../judiciary/readme.md) e avisa para conferir, como o RMadv faz.
3. Sem nenhuma, a peça sai com `[A conferir: ...]`.

## De onde vêm os dados

O RMadv tem `pecas.agencias_inss` e `pecas.agencias_inss_municipios` no RMdata. Os arquivos do repositório trazem só a estrutura. A fonte oficial é a [rede de atendimento do INSS](https://www.gov.br/inss/pt-br/canais_atendimento/rede-de-atendimento).
