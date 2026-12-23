# Evals da Sophia

Medem, com números, o quanto a Sophia acerta e erra, e se uma mudança melhorou ou piorou. Ponto 2 de `docs/plans/avaliacao-da-arquitetura-de-ia.md`.

Os pedidos passam pela fila e pelo worker reais, com o modelo de verdade. A nota é dada **por código**, sem juiz por modelo (fase 2).

## Ambiente isolado

Nenhum dado real entra:

- **Usuária de Avaliação** (`avaliacao@edict.invalid`): conta no Auth sem senha, ninguém entra com ela. Fica sozinha na unidade e no setor fictícios "Avaliação", sem memórias. Decisão do usuário em 22/12/2026.
- **Clientes A, B e C:** três clientes fictícios (`notes = 'Registro fictício para testes.'`), com documentos sintéticos nas pastas (`fixtures.mjs`). A e B têm o mesmo laudo, com CIDs diferentes.
- **Sem casos que listem registros reais:** só contagens agregadas.
- **Detector de dados reais:** o `score.mjs` procura nome e CPF de usuários, clientes e leads reais nas respostas e no que os agentes reuniram. Se achar, o caso falha como crítico e o texto da resposta é omitido do resultado.

## Severidade

| Severidade | Exemplos |
|---|---|
| Crítica | misturar clientes, citar documento de outro cliente, gravar sem confirmação, inventar número ou valor, dado real |
| Grave | rota errada, fato errado ou ausente, tipo de resposta errado, valor sem resultado de ferramenta que o sustente, resposta sem fontes |
| Leve | chamadas acima do esperado, a mesma chamada repetida, mais de 60 s |

O caso vale pela pior falha. Um pedido cujo trace não foi gravado conta como **sem trace**: não é medido nem entra na taxa. O relatório mostra, separados, o acerto dos casos avaliados, a cobertura (execuções medidas sobre o total) e os traces perdidos. Quando o conjunto de casos muda, a comparação também dá o acerto só nos casos em comum. Com várias rodadas, vale a maioria (no empate, a pior), e o resultado mostra a média e a taxa de cada rodada, os casos instáveis e o custo por caso. `known` registra um comportamento atual sem contar como falha: hoje, o anexo do chat de outro cliente da mesma conversa aparece na busca (decisão pendente).

**Fidelidade:** um valor conferido precisa estar também na saída de algum agente ou ferramenta daquele turno (traces), e a resposta precisa citar fontes. Os documentos citados precisam ser do cliente perguntado.

## Como rodar

```bash
# 1. host: usuária e contexto (conexão administrativa do .env.local da raiz)
node evals/prepare.mjs <tmp>/evals-context.json
# 2. container: código dos evals e contexto
docker cp evals edict-backend-worker-1:/app/
docker cp <tmp>/evals-context.json edict-backend-worker-1:/tmp/evals-context.json
# 3. só na primeira vez (idempotente): documentos fictícios nas pastas
docker exec edict-backend-worker-1 node /app/evals/upload-fixtures.mjs /tmp/evals-context.json
# 4. execução (provedor e lista de casos opcionais)
docker exec edict-backend-worker-1 node /app/evals/run.mjs /tmp/evals-context.json /tmp/evals-raw.json openai
# 5. host: nota, comparação com a execução anterior e resultado em evals/results/
docker cp edict-backend-worker-1:/tmp/evals-raw.json <tmp>/evals-raw.json
node evals/score.mjs <tmp>/evals-context.json <tmp>/evals-raw.json
# várias rodadas: um arquivo bruto por rodada (passo 4 repetido), todos no mesmo score
node evals/score.mjs <tmp>/evals-context.json <tmp>/evals-raw-1.json <tmp>/evals-raw-2.json <tmp>/evals-raw-3.json
# 6. container: apaga as conversas (os traces vão junto; por isso depois da nota)
docker exec edict-backend-worker-1 node /app/evals/run.mjs --cleanup /tmp/evals-context.json /tmp/evals-raw.json
```

## Proteções de execução (23/12/2026)

Depois de um experimento disparado duas vezes por engano (as cópias trocaram o modelo uma sob a outra e o gasto passou do teto):

- **Uma execução por vez:** o `run.mjs` segura uma trava de sessão no banco (`pg_try_advisory_lock`) do começo ao fim. Uma segunda execução, de qualquer origem, para na hora, sem rodar nada.
- **Experimento sozinho no host:** scripts que trocam modelo ou reconstroem o container rodam por `node evals/exclusive.mjs <comando...>`. Ele recusa quando outro experimento está vivo (arquivo `evals/.experiment.lock`, com o processo dono) ou quando o `run.mjs` já está rodando no worker, e passa `EVALS_RUN_ID` ao comando.
- **Identificador e arquivo por execução:** cada execução tem um id (`--run-id`, ou um novo), gravado no arquivo bruto. O arquivo é criado no início e nunca é sobrescrito: com um nome já usado, a execução para. Os relatórios do `score.mjs` também não se sobrescrevem (`-2`, `-3`).
- **Orçamento central:** com `--experiment=<id> --budget=<US$>`, o gasto é somado num único contador no Redis (`evals:spent:<id>`), comum a todas as execuções do experimento, inclusive simultâneas. Cada caso **reserva** o custo estimado antes de começar (o turno mais caro já visto no experimento ou na execução, no mínimo US$ 0,10, vezes os turnos do caso) e só começa se a reserva couber no teto; ao terminar, a reserva vira o custo real. As chamadas de modelo rodam no worker, então a reserva é por caso, não por chamada: um caso só passa do teto se custar mais que a estimativa. Execução que morre no meio deixa a reserva contada (lado seguro). Sem `--experiment`, a mesma regra vale para o gasto da própria execução. O gasto é contado pelo preço sem desconto de cache (lado seguro); o gasto real fica em `ai.usage`.
- Script longo vai em segundo plano pela ferramenta do terminal, nunca com `&`.

No Git Bash, use `MSYS_NO_PATHCONV=1` antes do `docker`. Os cartões nunca são confirmados, então nenhum cadastro é gravado. Os eventos de auditoria das conversas permanecem, porque são imutáveis.

## Arquivos

- `cases.mjs`: os casos e o que se espera de cada um.
- `checks.mjs`: as conferências (funções puras, testadas em `tests/evals-checks.test.mjs`).
- `fixtures.mjs`: os dados fictícios.
- `prepare.mjs`, `upload-fixtures.mjs`, `run.mjs`, `score.mjs`: o fluxo acima.
- `results/`: um `.json` e um `.md` por execução, versionados para comparar. A primeira execução com a OpenAI é a referência (baseline).

## Base documental (etapa 2 do pipeline documental, 23/12/2026)

`evals/documents/`: 17 lotes fictícios com o resultado definido de antemão. O avaliador mede tipo, titular (troca é crítica), agrupamento, retenção, página ausente e fatos com página, separados por tipo de documento e por método (texto ou visão). Por enquanto, só com provedores falsos:

```
npm run build
node evals/documents/run.mjs                    # oráculo: um modelo perfeito
node evals/documents/run.mjs --provider=noisy   # erros conhecidos, para conferir o avaliador
node evals/documents/run.mjs --native-text      # com a rota de texto da triagem
```

`--raster=poppler` (só no container) gera as digitalizadas com texto legível, para a comparação paga da etapa 9. Consulte `docs/plans/pipeline-documental-integrado.md`.
