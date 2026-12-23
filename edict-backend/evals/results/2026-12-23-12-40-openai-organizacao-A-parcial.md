# Evals da Sophia — openai, 2026-12-23-12-40 (parcial: 14 de 23 casos)

Casos: 14 · rodadas: 1 · acerto dos casos avaliados: 85.7%
Cobertura da avaliação: 100% (14 de 14 execuções medidas) · traces perdidos: 0
Custo: US$ 1.1716 (US$ 0.0837 por caso) · tempo médio: 12.2 s por mensagem · chamadas por caso: 1.9

Falhas por severidade: crítica 0, grave 3, leve 0

| Categoria | Casos | Aprovados |
|---|---|---|
| organizacao | 14 | 85.7% |

| Grupo | Casos | Aprovados |
|---|---|---|
| simples | 4 | 75% |
| complexa | 4 | 75% |
| ambigua | 3 | 100% |
| referencias | 2 | 100% |
| encadeada | 1 | 100% |

| Caso | Resultado | Falhas |
|---|---|---|
| org-meu-setor | ok | — |
| org-lider-setor | falha-grave | grave: rota:organizational_knowledge/query_organization/get_my_organization; grave: fonte-sustenta:Helena Fictícia Prado |
| org-gestor-unidade | ok | — |
| org-cargo | ok | — |
| org-contagem-setor | ok | — |
| org-lideres-e-gestores | falha-grave | grave: rota:organizational_knowledge/query_organization/get_my_organization |
| org-minha-equipe | ok | — |
| org-gestor-e-lider | ok | — |
| org-homonimas | ok | — |
| org-nome-parcial | ok | — |
| org-inexistente | ok | — |
| org-referencia-cargo | ok | — |
| org-referencia-lider | ok | — |
| org-encadeada-lider-de | ok | — |

Primeira execução: esta é a referência (baseline).
