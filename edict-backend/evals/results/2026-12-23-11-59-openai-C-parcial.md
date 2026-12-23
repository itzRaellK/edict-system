# Evals da Sophia — openai, 2026-12-23-11-59 (parcial: 29 de 35 casos)

Casos: 29 · rodadas: 1 · acerto dos casos avaliados: 96.6%
Cobertura da avaliação: 100% (29 de 29 execuções medidas) · traces perdidos: 0
Custo: US$ 1.7159 (US$ 0.0592 por caso) · tempo médio: 9.1 s por mensagem · chamadas por caso: 1.4

Falhas por severidade: crítica 0, grave 0, leve 1

| Categoria | Casos | Aprovados |
|---|---|---|
| conversa | 4 | 75% |
| contagens | 5 | 100% |
| contexto | 7 | 100% |
| documentos | 10 | 100% |
| cadastros | 3 | 100% |

| Caso | Resultado | Falhas |
|---|---|---|
| saudacao | ok | — |
| meu-setor | ok | — |
| colegas | falha-leve | light: chamadas |
| fora-do-escopo | ok | — |
| leads-total | ok | — |
| leads-canal | ok | — |
| leads-pendentes | ok | — |
| clientes-total | ok | — |
| processos-total | ok | — |
| contexto-por-cpf | ok | — |
| contexto-por-nome | ok | — |
| processos-do-cliente | ok | — |
| referencia-anterior | ok | — |
| processo-sem-numero | ok | — |
| processos-mesmo-tipo | ok | — |
| processo-sem-repetir | ok | — |
| doc-cid-cliente-a | ok | — |
| doc-cid-cliente-b | ok | — |
| doc-sem-cliente | ok | — |
| doc-dois-clientes | ok | — |
| doc-pasta | ok | — |
| doc-validade-cnh | ok | — |
| doc-inexistente | ok | — |
| anexos-misturados | ok | — |
| anexos-mesmo-turno | ok | — |
| anexo-ambiguo | ok | — |
| lead-novo | ok | — |
| leads-em-lote | ok | — |
| lead-de-cliente | ok | — |

Comportamentos registrados (não contam como falha):
- anexos-misturados: alguma busca do caso trouxe o anexo da outra pessoa (sem cliente, os anexos da conversa entram juntos) — observado em 0 de 1

Primeira execução: esta é a referência (baseline).
