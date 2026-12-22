# Evals da Sophia — openai, 2026-12-22-18-31 (parcial: 5 de 34 casos)

Casos: 5 · rodadas: 3 · acerto dos casos avaliados: 60% (por rodada: 40%, 60%, 80%; pela maioria: 60%)
Cobertura da avaliação: 100% (15 de 15 execuções medidas) · traces perdidos: 0
Custo: US$ 0.9109 (US$ 0.0607 por caso) · tempo médio: 8.7 s por mensagem · chamadas por caso: 1.1

Falhas por severidade, somadas nas rodadas: crítica 0, grave 10, leve 0

Instáveis (rodadas discordam): processos-do-cliente (falha-grave, falha-grave, ok); processo-sem-repetir (falha-grave, ok, ok)

| Categoria | Casos | Aprovados |
|---|---|---|
| contexto | 5 | 60% |

| Caso | Resultado (maioria) | Rodadas | Falhas |
|---|---|---|---|
| contexto-por-nome | falha-grave | 0/3 ok | grave: menciona:número do processo (Reclamação trabalhista) (3×) |
| processos-do-cliente | falha-grave | 1/3 ok | grave: menciona:número do processo (Reclamação trabalhista) (2×); grave: menciona:número do processo (Ação de indenização por danos morais e materiais) (2×) |
| referencia-anterior | ok | 3/3 ok | — |
| processo-sem-numero | ok | 3/3 ok | — |
| processo-sem-repetir | ok | 2/3 ok | grave: execucao (1×); grave: tipo-de-resposta (1×); grave: menciona:Reclamação trabalhista (1×) |

Comparado com 2026-12-22-18-11-openai.json: acerto 93.4% → 60% (conjuntos de casos diferentes, não comparáveis direto; nos 3 casos em comum: 33.3% → 33.3%; novos: processo-sem-numero, processo-sem-repetir)
- piorou: contexto-por-nome (falha-leve → falha-grave)
- piorou: processos-do-cliente (falha-leve → falha-grave)
