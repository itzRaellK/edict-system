# Schema `context`: demandas e movimentações do cliente

Data: 08/12/2026. Estado: **aplicado no Supabase em 08/12/2026**, com aprovação do usuário, numa transação pela conexão administrativa: 5 tabelas, 7 views, 18 triggers, 40 políticas e 4 tipos de movimentação. Conferido como `edict_backend`, numa transação desfeita: criação e ligação de demanda e atendimento, recusa de ligação entre pessoas diferentes, de relato vazio, de registro sem pessoa, de troca de pessoa e de leitura direta das tabelas, leitura pelas views, inativação e exclusão de ligações. As ligações leem as suas duas colunas de ID, para excluir por movimentação ou por demanda.

**Ordem de aplicação:** `01_context_tables` → `03_context_functions` → `02_context_views` → `04_context_triggers` → `05_context_rls` → `06_context_grants` → `07_context_reference_data`. As views não dependem das funções, mas os triggers dependem.

**Validações do banco além do desenho:** `context.check_person` só aceita ligações entre registros da mesma pessoa, identificada pelo CPF/CNPJ do cliente ou pelo CPF do lead. Isso vale para demanda ↔ movimentação, demanda ↔ documento, demanda ↔ processo e cliente ↔ lead do mesmo registro. A pessoa de uma demanda ou movimentação não muda depois de criada: não há grant de UPDATE em `client_id`/`lead_id`.

## Objetivo

Cada trabalho feito pelos usuários com o cliente gera contexto: atendimentos, visitas, ligações, retornos e documentos, e no futuro análises e reanálises. O contexto de cada assunto se acumula separado desde a entrada até o encerramento do processo, positivo ou negativo. A análise e a reanálise partem de um contexto completo e organizado, que traz também os pontos que as pessoas esquecem de anotar.

## Modelo (decisões do usuário em 08/12/2026)

```
Pessoa (lead ou cliente, mesmo CPF)
 ├─ Geral da pessoa: dados pessoais, situação de vida ............ [geral]
 ├─ Demanda A (tipo de ação) ── entrada: lead, atendimento, visita…
 │    ├─ movimentações e documentos ............................. [A]
 │    └─ Processo A ── herda o contexto da demanda A, até o encerramento
 └─ Demanda B ── outra entrada (outro lead ou atendimento de quem já é cliente)
      └─ Processo B ── usa B + geral + A como pano de fundo
```

1. **Pessoa, demandas e processo.** A pessoa tem uma ou mais demandas; cada demanda tem um tipo de ação e pode virar um processo. O lead não é a demanda: é uma das portas de entrada. A pessoa pode virar lead mais de uma vez ou voltar direto num atendimento presencial, já como cliente.
2. **O escopo nasce na entrada.** Cada movimentação e cada documento nascem ligados à demanda certa, a mais de uma ou a nenhuma. Nenhuma ligação significa **geral** da pessoa: dados pessoais, ou assunto ainda sem demanda (por exemplo, "veio tirar dúvidas"). O processo herda o contexto da sua demanda por consulta, sem copiar registros.
3. **Três camadas para os agentes.** Ao trabalhar numa demanda ou processo:
   - **da demanda atual:** fatos do assunto;
   - **geral da pessoa:** vale para todas as demandas;
   - **de outras demandas:** só antecedente, para entender a pessoa (por exemplo, "já tentou LOAS, indeferido"). Aparece sempre citado com a origem e nunca vira prova ou conclusão do assunto atual. Só passa a valer se alguém ligar o item à demanda atual.
4. **Reclassificação com histórico.** Se o trabalho mudar o assunto (LOAS → aposentadoria por incapacidade), a demanda muda de tipo de ação e o histórico é preservado: o motivo fica registrado no trabalho que levou à mudança.
5. **Schema próprio.** Tudo fica em `context`, sem colunas novas em `customers`, `matters` ou `documents`. Leads, clientes, processos, tipos de ação, unidades e documentos são só referenciados.

## Estrutura proposta

Tipos de tabela:

- **`demands`** é relacional, só com FKs (pessoa, tipo de ação, processo), sem texto. É o eixo que separa o contexto de cada assunto.
- **`interactions`** tem conteúdo: o registro do trabalho feito com o cliente, com relato e pendências em texto, além das FKs.
- **`interaction_demands`** e **`demand_documents`** são associações puras entre dois registros.
- **`interaction_kinds`** é catálogo.

Todas recebem o bloco universal (`status`, `created_at`, `created_by`, `updated_at`, `updated_by`, `inactivated_at`, `inactivated_by`), `users.set_record_metadata` e `users.require_active_references` nas referências escolhidas. Pela regra do projeto, também geram eventos em `audit.events`. Esse é só o log técnico do sistema e não é fonte de contexto: o contexto são os próprios registros deste schema.

| Tabela | Colunas próprias | Regras |
| --- | --- | --- |
| `interaction_kinds` | `name` (80, único sem diferenciar maiúsculas), `sort_order` | Catálogo editável. Iniciais propostos: Atendimento presencial, Visita externa, Ligação, Retorno, Análise, Reanálise |
| `demands` | `client_id` (FK `customers.clients`), `lead_id` (FK `customers.leads`), `matter_type_id` (FK `matters.matter_types`, obrigatória), `case_id` (FK `matters.cases`, única) | Pelo menos um entre `client_id` e `lead_id`. `case_id` é o processo em que a demanda virou; um processo vem de no máximo uma demanda |
| `interactions` | `client_id`, `lead_id` (pelo menos um), `kind_id` (FK `interaction_kinds`), `occurred_at` (timestamptz), `unit_id` (FK `users.units`), `report` (relato e o que foi esclarecido), `pending` (pendências e compromissos) | `created_by` é quem registrou. O texto fica nas colunas da própria tabela, nunca no audit |
| `interaction_demands` | `interaction_id` (FK `interactions`), `demand_id` (FK `demands`) | Único por par. Uma movimentação pode servir a várias demandas; sem linha, é geral da pessoa |
| `demand_documents` | `demand_id` (FK `demands`), `document_id` (FK `documents.documents`) | Único por par. Documento ligado à demanda antes de existir processo; depois, a pasta do processo continua em `documents.case_documents`. Só documentos de cliente: o lead não tem documentos, que entram depois da conversão (decisão do usuário em 08/12/2026) |

**Pessoa sem cópia.** Lead e cliente continuam em `customers`. Uma movimentação ou demanda registrada no lead passa a valer para o cliente que veio dele (`customers.clients.lead_id`), por consulta, sem atualizar registros na conversão.

**Exclusões (proposta).** `client_id`, `lead_id`, `kind_id` e `document_id` usam `ON DELETE RESTRICT`, para que o histórico de contexto não suma por exclusão de um cadastro. `case_id` usa `ON DELETE SET NULL`: a demanda continua existindo sem o processo. As tabelas de ligação seguem a exclusão da movimentação ou da demanda (`ON DELETE CASCADE`), com evento em audit.

## Leitura do contexto (proposta)

Views de leitura com `users.session_access`, como as demais:

- **Linha do tempo da demanda:** movimentações ligadas, documentos ligados (à demanda e ao processo) com a anotação do contexto documental, e o andamento do processo (`matters.case_progress`), em ordem cronológica.
- **Contexto em camadas:** para uma demanda ou processo, os itens da demanda, os gerais da pessoa e os das outras demandas da mesma pessoa, cada um marcado com a camada.

A Sophia e Tarefas treinadas consultam essa leitura pelo Administrador de Contexto. Ela inclui a fase e a etapa atuais dos processos ligados às demandas e os processos do cliente que ainda estão sem demanda. Demandas e movimentações usam o contrato universal de registros para as alterações pela Sophia.

## Integração com a Sophia (08/12/2026)

- **Registrar:** movimentações e demandas são cadastros do [contrato universal](../../../application/25-contrato-universal-de-cadastros.md) (`edict-backend/src/context-records.ts`), com proposta, cartão e confirmação no chat. A pessoa é indicada pelo nome completo ou pelo CPF/CNPJ: vale o cliente; se ela só existe como lead, vale o lead. O assunto dito ("salário-maternidade") liga a movimentação à demanda ativa da pessoa daquele tipo ou cria uma nova; o cartão mostra "(existente)" ou "(nova)". Sem assunto, a movimentação fica geral da pessoa. A data e a hora só entram quando foram ditas; senão vale a hora do registro. A unidade é a do solicitante.
- **Ler:** a ferramenta `client_context` (`edict-backend/src/context-read.ts`, somente leitura) monta o contexto da pessoa. Com um assunto em foco, traz `demandaAtual`, `geral` e `antecedentes`, com a regra de que antecedentes só servem para entender a pessoa. Sem assunto, traz a visão geral de todas as demandas. As referências permitem alterar uma movimentação ou demanda pelo chat.
- **Conferido no banco real, numa transação desfeita:** dois atendimentos da mesma demanda (o primeiro a cria, o segundo a reaproveita), uma ligação geral, uma demanda nova de BPC e a leitura em camadas.
- **Documentos nas camadas:** cada documento da pasta entra na camada da sua demanda (ligado por `demand_documents`, pelo processo da demanda ou por `case_documents`) ou no geral, com a leitura: tipo, resumo, pontos com página e incertezas. Documento ainda não lido aparece como tal.
- **Confirmar por voz:** usa o mesmo cartão e o mesmo executor da decisão escrita. [Fluxo de voz](../../../application/23-voz-da-sophia.md#confirmar-propostas-por-voz)

## Linha do tempo e tela (08/12/2026)

- **`context.timeline`:** view aplicada em 08/12/2026, uma linha por evento da pessoa (pelo documento): movimentações (relato, pendências, autor, unidade), demandas abertas (área, processo, fase e etapa) e documentos da pasta com a leitura. Cada evento traz as demandas a que se refere (`[]` = geral). É lida pela tela e pela Sophia (`client_context`).
- **API:** o schema `context` entrou em `pgrst.db_schemas` do papel `authenticator` (com `NOTIFY pgrst`), para a ponte do desktop ler a view.
- **Tela:** em Clientes e em Comercial, a ação "Contexto" de cada linha abre o painel à direita (`src/components/context/ContextPanel.tsx`). A tabela encolhe e a página se alarga para a área livre, com a mesma transição. O painel tem filtros por demanda (Todos, cada assunto, Geral) e cards por dia: movimentação, demanda aberta e documento, com textos longos e listas de pontos que abrem e fecham suavemente. Fecha pelo X ou por Escape. Mostra os 200 eventos mais recentes.

## Leitura dos documentos e painel limpo (08/12/2026)

- **Leitura dos documentos da pasta, pensada no cliente:** o que é o documento; de quem é, com o nome e o CPF do titular quando legíveis; a relação do titular com o cliente, se é ele mesmo ou o grau de parentesco quando o documento mostra (filiação, cônjuge, dependente, responsável), sem presumir sem evidência; e o estado (legível, partes ilegíveis, cortes, reflexos). Nunca cita nomes de arquivo nem de onde o documento veio. Regras em `clientRules` (`edict-backend/src/document-processing/archive.ts`), com o nome e o CPF/CNPJ do cliente da pasta.
- **Documento sem contexto:** enviado direto para a pasta, não é tratado nem lido, e o painel mostra só "Sem contexto: documento não tratado nem lido." (falha de leitura: "Sem contexto: a leitura deste documento falhou."). Abrir o documento não inicia leitura. Ler documentos em segundo plano fica para depois, por decisão do usuário em 08/12/2026.
- **Resumo publicado (13/12/2026):** quando o documento tem manifesto e análise gravados, a linha do tempo apresenta a leitura como pronta mesmo durante a indexação ou após uma falha de indexação. O mesmo recorte preserva o contexto dos PDFs assinados digitalmente.
- **Documento guardado pelo chat (tratado ou como está):** não herda mais a leitura dos anexos, que descrevia os arquivos de origem ("preparado a partir de…"). O próprio arquivo guardado é lido com essas regras, em segundo plano, logo depois de guardado. Se a leitura falhar, acontece na primeira vez que alguém abrir o documento. Documentos já lidos antes da mudança mantêm a leitura antiga até o arquivo mudar.
- **Painel:** linha do tempo sem caixas, com uma linha fina unindo os marcadores. Cada evento começa por quando e quem (data e hora, autor e unidade), depois o tipo e o título, o entendimento e, por último, o assunto em texto ("Assunto: Geral" ou as demandas). Não há cabeçalho por dia, porque cada evento traz a própria data.

## Acesso

Nesta fase, qualquer usuário ativo lê e escreve (RLS com `users.current_actor_id()`, grants por coluna), como no restante do Edict. O papel `edict_backend` recebe políticas `sophia_*` para o executor da Sophia.

## Análise e reanálise (futuro)

Análise e reanálise serão funcionalidades próprias do sistema: o agente responsável, ainda não construído, auxilia o colaborador a analisar a possibilidade do processo e a verificar pendências, e o colaborador pode escrever notas para detalhar. O resultado vira contexto organizado da demanda e do processo. Não são tipos de movimentação nem texto livre: terão estrutura própria neste schema, desenhada junto com esse agente, ligada à demanda e ao processo.

## Fora deste desenho

- Encaminhamentos entre setores (próximo responsável, prazo combinado): assunto próprio, a desenhar depois.
