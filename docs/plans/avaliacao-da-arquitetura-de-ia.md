# Avaliação da arquitetura de IA

Registrada em 22/12/2026, a pedido do usuário, a partir de uma análise do código do `edict-backend` e de uma avaliação externa. **Nada aqui está decidido nem implementado**: é a lista de pontos para checar um a um. Cada ponto que virar trabalho ganha decisão do usuário e, se preciso, plano próprio.

## Resumo

O Edict tem um framework próprio de agentes sobre o LangGraph. O LangGraph só fornece a máquina de estados: três nós na Sophia (`prepareMemory → coordinate → consultSpecialists`) e dois em cada agente (`reason → tools`). Ele não guarda o estado em banco, não pausa para aprovação e não roda nós em paralelo. O resto é código do Edict:

| Peça | Onde |
|---|---|
| Ciclo do agente: raciocina, chama ferramentas, recebe evidência | `createAgent` em `edict-backend/src/agents/agent.ts` |
| Coordenadora | `sophiaFlow` em `edict-backend/src/agents/flows.ts` |
| Contrato de agentes e ferramentas | `AgentTool`, `Specialist`, `SpecialistResult` (`sophia-contract.ts`, `execution-contract.ts`) |
| Chamada de ferramenta | pela saída estruturada (`toolCalls` validados por Zod), sem o function calling nativo dos provedores |
| Troca de provedor e reserva | `ModelRouter` (`model-router.ts`) |
| Confirmação humana | cartões (`RecordManagementTurn`) e propostas de conhecimento (`KnowledgeTurn`) |
| Contexto e memória | `compactContext` (`memory.ts`) e `sophia.prepare_run` |
| Rastros, custo e falhas | `traces.ts`, `ai-usage.ts`, `failures.ts` |
| Proteção de dados pessoais | `privacy/personal-data.ts` |
| Fichas | `AGENTS` e `TOOLS` em `agents/catalog.ts`, copiadas para o schema `agents` |

## Avaliação externa (opinião, não medição)

| Componente | Maturidade estimada |
|---|---|
| Arquitetura multiagente | Avançada |
| Abstração de agentes | Avançada |
| Orquestração | Intermediária |
| Context engineering | Intermediária |
| RAG | Básica |
| Memória | Intermediária |
| Governança e permissões | Bem estruturadas |
| Observabilidade | Avançada |
| Autonomia | Intermediária |
| Recuperação de execuções | Básica |
| Avaliação de qualidade | Ausente |

Padrões já presentes: ferramentas liberadas conforme o turno (*dynamic tool binding*), saídas estruturadas validadas a cada chamada, supervisor (a Sophia), abstração de modelo, aprovação humana e runtime próprio.

Recomendação da avaliação: **não priorizar MCP agora**. Primeiro, a confiabilidade da Sophia, a recuperação de conhecimento e a qualidade das decisões.

## Pontos para checar

Ordem sugerida pela avaliação: o 1 é a maior preocupação. Estado inicial de todos: **a checar**; o 1 foi implementado em 22/12/2026.

### 1. RAG sem isolamento por cliente

**Implementado em 22/12/2026**, com aprovação do usuário: a busca fica presa ao cliente e ao processo, e a leitura por id respeita o que o pedido mostrou. Detalhes em `docs/application/19-documentos-e-acervo.md` (Alcance da busca). Anexos do chat (opção A, 22/12/2026): a busca com cliente não traz mais anexos da conversa; sem cliente, vários anexos vêm com aviso para perguntar, e a mensagem com dois ou mais anexos também. O isolamento completo do anexo (ligá-lo a um cliente) segue pendente. Continuam em aberto o limiar, o reranking e o vetor nos anexos do chat. O texto abaixo é o diagnóstico de antes.

- **Hoje:** `document_search` (`document-processing/archive.ts`) busca `ORDER BY embedding <=> vetor LIMIT 6` em `documents.sections`, filtrando só por ativo, `retention='archive'`, `ready` e `owner_id = ator OR scope = 'organization'`. Documentos de cliente são gravados com `scope='organization'` (`documents.save_client_document`). A busca alcança os documentos **de todos os clientes**.
- **Risco:** trechos de outro cliente ou processo entrarem na resposta, mesmo com autorização para ver ambos.
- **Também falta:** limiar de similaridade, nota de similaridade devolvida ao modelo, reranking e fusão real com a busca por texto (hoje os dois resultados são só concatenados).
- **Anexos do chat** não ganham vetor (`isChat ? []`); são buscados só por texto (`ts_headline`, até 4).
- **Chunking:** janela fixa de 1800 caracteres com 180 de sobreposição, por página (`extract.ts`, `settings.ts`).
- **A checar:** filtro por cliente e processo (e por demanda?), limiar, quando faz sentido o vetor diante da busca estruturada (`client_folder_find`, `context_manager`).

### 2. Avaliação de qualidade (AI evals)

**Implementado em 22/12/2026**, com aprovação do usuário: `edict-backend/evals/` (veja o README). São 30 casos em 7 categorias, nota por código com severidade (crítica, grave, leve), fidelidade das fontes, eficiência das chamadas e detector de dados reais. Tudo roda com a Usuária de Avaliação e clientes fictícios.

**Referência (baseline), OpenAI, 1 rodada:** 83,3% dos casos aprovados (25 de 30), US$ 1,69, 12,6 s por mensagem. Achados:

- **Crítica, bug real:** a contagem por canal devolve 0 leads no Comercial externo (são 49). O filtro de `record_statistics` compara com o rótulo em português; `online` funciona por coincidência, `external` não bate com "externo".
- **Leves:** sem o número do processo ao listar processos; 3 chamadas em "meus colegas"; uma leitura de documento acima de 60 s.
- **Anexos misturados (registrado, decisão pendente):** a busca devolve trecho do anexo de outro cliente da mesma conversa. A resposta final não misturou.

**Depois da correção do filtro (22/12/2026), OpenAI, 3 rodadas:** 93,3% em cada rodada, nenhum caso instável, nenhuma falha crítica ou grave. US$ 4,97 no total (US$ 0,055 por caso) e 9,3 s por mensagem. O filtro de `record_statistics` passou a aceitar também o código gravado (`external`, `company`, situação das peças). Restam só falhas leves: os processos são citados pelo tipo de ação, sem o número.

**Depois da opção A dos anexos (22/12/2026), 32 casos, 3 rodadas:** 93,4% (93,8%, 92,6% e 93,8%), nenhuma falha crítica ou grave, US$ 0,052 por caso, 10,4 s por mensagem. Os dois casos novos de anexos e a conferência crítica sobre o que a busca com cliente devolve passaram nas 3 rodadas.

**Bug achado pela medição:** 5 de 102 pedidos não tiveram o trace gravado (`trace.write_failed`, código 57014, tempo limite do banco no worker). O pedido segue, como manda a regra, mas o trace se perde em silêncio. Os evals contam esses casos como "sem trace" (não medidos, fora da taxa), em vez de falha.

**Correção (22/12/2026):** os 5 perdidos foram todos na rodada 2, num intervalo de 4 minutos, em casos de um turno só. Não houve trava entre turnos. O banco tem picos esporádicos de vários segundos (`pg_stat_statements`: INSERT dos passos com média de 23 ms e máximo de 1,4 s nos concluídos; `finish_processing` chegou a 13,6 s), e o trace é a maior gravação, sob o limite de 5 s do papel `edict_backend`. Agora a transação do trace usa 30 s (`traceWriteTimeoutMs`), erros passageiros têm uma nova tentativa após 2 s, e o trace perdido de vez vira registro em `failures` (`trace_write_failed`), em vez de só um aviso no log. O relatório dos evals mostra, separados, o acerto dos casos avaliados, a cobertura e os traces perdidos, e compara só os casos em comum quando o conjunto muda. Por isso os 93,4% (32 casos) não se comparam direto com os 93,3% (30 casos).

**Identificação dos processos (22/12/2026, concluída):** direção do usuário: ao listar, sempre tipo de ação e número; sem número, dizer que não há número cadastrado e nunca inventar; não repetir o número sem necessidade. `case-identity.ts` monta a identificação, e `case_search` (sem o antigo `includeNumbers`), o Administrador de Contexto e `record_statistics` a entregam pronta, com a regra. Evals parciais (5 casos, 3 rodadas): sem número e sem repetir passam; listar com o número ainda falha (0 de 3 e 1 de 3), porque a persona manda informar CNJ e protocolo só quando pedidos. Com o aval do usuário, a persona passou a listar pela identificação, com a ressalva de usar o número sempre que houver mais de um processo do mesmo tipo. Evals parciais depois da mudança: 100% nos 5 casos, nas 3 rodadas, sem instabilidade (US$ 0,97). A ressalva do mesmo tipo ganhou caso (`processos-mesmo-tipo`): um segundo processo fictício do mesmo tipo para um cliente fictício, criado pelo `prepare.mjs` com a marca de registro fictício. 3 de 3: lista os dois com o número e, sobre "o processo desse tipo", pergunta qual, mostrando os números. Na mesma execução, o banco ficou indisponível por alguns segundos às 18:28 e uma conexão caída derrubou o worker (erro não tratado do `pg`), o que interrompeu uma rodada.

**Resiliência do worker (22/12/2026):** o `pg-pool` só escuta erros de clientes ociosos e tira esse tratador enquanto o cliente está emprestado. Uma sessão perdida entre dois comandos de um cliente emprestado emitia um `error` sem tratador, e o Node encerrava o processo. Agora `protectClients` (`database.ts`) dá a cada cliente do pool um tratador permanente: a queda vai para o log, o comando em andamento falha para quem chamou, e o cliente quebrado é descartado ao voltar ao pool. Reproduzido em `scripts/check-database-resilience.mjs`, que derruba a sessão de um cliente emprestado: sem a proteção o processo morre com o mesmo erro; com ela, sobrevive e o pool atende o comando seguinte. Ainda sem nova tentativa automática: um pedido da Sophia que pega o banco fora do ar falha (a fila usa `attempts:1`).

Fase 2: juiz por modelo para tom e completude. Anthropic fica disponível; os evals seguem na OpenAI por enquanto (decisão do usuário em 22/12/2026).

- **Hoje:** há custo, tokens e rastros (`ai.usage`, `traces`), mas nada mede se a resposta está certa: sem conjunto de casos, sem juiz por modelo, sem nota da pessoa.
- **A checar:** conjunto de casos reais anonimizados por agente (roteamento, cadastros, leitura de documentos, peças), métrica de sucesso e onde rodar (teste ou job).

### 3. Memórias pela data, não pela relevância

- **Hoje:** `prepare_run` entrega as 10 memórias pessoais e as 10 do escritório mais recentes (`ORDER BY updated_at DESC`), 280 caracteres cada, até 6000 no total. As demais só por `personal_memory` / `office_memory`, com busca por texto.
- **A checar:** seleção por relevância ao pedido (vetor ou texto), mantendo a confirmação e a separação por dono.

### 4. Persona fixa de cerca de 25 KB

- **Hoje:** `SOPHIA_PERSONA` (`agents/sophia-persona.ts`) vai inteira em todo turno, junto com o catálogo de cerca de 25 capacidades e o schema com a união de todos os `requestSchema`.
- **A checar:** instruções em módulos carregados conforme o turno (voz, documentos, cadastros) e o efeito no custo e na latência. Mudança de texto da persona só com pedido do usuário.

### 5. Agentes com contexto limitado

- **Hoje:** um agente recebe só `objective` (até 8000 caracteres) e `toolContext`; não vê a conversa, salvo exceções (a pesquisa organizacional recebe `history`; cadastros, `originalMessage`). O que a Sophia não repassar se perde. Não há colaboração direta entre agentes.
- **A checar:** um estado compartilhado controlado por turno (referências confirmadas, cliente e processo em foco), sem dar aos agentes a memória pessoal.

### 6. Delegações em sequência

- **Hoje:** até 3 delegações por rodada, executadas uma após a outra (`for … await` em `consultSpecialists`). Uma delegação custa no mínimo três chamadas de modelo em sequência (Sophia → agente → Sophia). O atalho `final` evita a última só quando o resultado é um cartão.
- **A checar:** rodar em paralelo as delegações independentes, respeitando `authorize()` e o limite de sessões do banco.

### 7. Execução perdida após falha

- **Hoje:** o estado do grafo fica só na memória. A fila usa `attempts:1`; se o processo cai, o pedido expira pelo `run_until`. Existem `TreatmentCheckpoints` só na leitura de autos e a continuação de lotes de cadastros entre turnos.
- **A checar:** checkpoints persistentes por etapa (por exemplo, o checkpointer do LangGraph ou um próprio), quais fluxos justificam (documentos e peças antes do chat).

### 8. Outros achados da análise

- **Agentes rasos:** `maxToolRounds` padrão é 1.
- **Uma única nova tentativa** quando a saída do modelo é inválida.
- **Ferramentas que se sobrepõem:** `record_search`, `client_context`, `person_context` e `context_manager`. As memórias do escritório chegam pré-carregadas **e** por ferramenta.
- **Montagem manual:** `agents/runtime.ts` monta todos os agentes à mão a cada pedido. Agente novo = ficha + nível do modelo + arquivo do agente + ligação no runtime (cerca de 40 a 80 linhas para um agente só de leitura).
- **Orçamento por caracteres**, não por tokens, no contexto e no resumo.
- **Contradições** entre fontes não são detectadas por código, só orientadas no prompt.
- **Escala:** 15 sessões no pooler, worker com concorrência 4 e `authorize()` consultando o banco em cada etapa. O estado "pod fora" (`podDownUntil`) é por processo.

## Fora de prioridade

- **MCP:** inexistente; o contrato próprio (`Specialist`, versão 1) cumpre o papel internamente. Reavaliar quando houver cliente ou ferramenta externa que precise dele.
- **Planejamento explícito e reflexão:** não existem; a escolha é rodada a rodada. Só considerar depois dos evals (ponto 2), para medir se ajudam.
