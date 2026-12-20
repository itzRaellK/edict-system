# Administrador de contexto

Decisão do usuário em 08/12/2026. Uma capacidade reúne as informações de uma pessoa e entrega à Sophia o contexto que ela usa para responder. Desde 20/12/2026 é um agente (`context_manager`, em `edict-backend/src/context-manager.ts`): a ferramenta `person_context` reúne os dados por código, e o agente os interpreta para o objetivo recebido. Está disponível no chat e na voz. Ver [agentes do Edict](30-agentes.md).

## Papel

- A Sophia pede ao administrador tudo o que precisa saber sobre uma pessoa (cliente ou lead): quem é, cadastro, situação, demandas, processos, movimentações, documentos e o estado de cada um, pendências.
- Ele só lê. Registros do sistema prepara a criação e a alteração de registros, com proposta e confirmação.
- No chat e na voz, ele substitui o `client_context` no nível da Sophia. O `record_search` continua para listas e contagens de clientes e leads. Registros do sistema também usa essa busca para identificar alvos.

## Como funciona

1. **Encontrar a pessoa:** nome completo, parte do nome ou CPF/CNPJ (a mesma busca do `record_search`). Clientes e leads são agrupados pelo documento. Com mais de uma pessoa, devolve as opções (nome, documento, tipo) para a Sophia perguntar qual.
2. **Cadastro.** Depois de identificar a pessoa, consulta pelo CPF ou CNPJ exato para reunir o cadastro do cliente e os leads do mesmo documento, inclusive sob outra grafia do nome. A consulta retorna até 20 leads e informa o total quando há outros.
3. **Contexto em camadas** (o mesmo de `context-read.ts`): com um assunto em foco, `demandaAtual`, `geral` e `antecedentes`; sem foco, a visão geral de todas as demandas. Inclui movimentações, documentos com a leitura e processos. Cada processo traz número, protocolo, situação, via, estágio e atividade atuais. Processos sem vínculo com demanda aparecem em `processosGerais`.
4. **Pendências:** todas as das movimentações, com data, assunto e autor.
5. **Resumo em números:** demandas, processos, movimentações, documentos, documentos sem contexto e pendências.

O resultado de uma consulta identificada é montado por código e contém `pessoa`, `resumo`, `cadastro`, `contexto` e `pendencias`. O agente acrescenta `analise` e envia à Sophia o JSON inteiro. A Sophia usa a ficha já publicada para responder sobre documentos e abre o arquivo ou a transcrição quando a pergunta exige mais detalhe.

Em **Conversas**, a leitura parte do CPF/CNPJ retornado pelo vínculo da conversa na sessão ativa. O painel usa a mesma leitura do Administrador de Contexto e mostra o cadastro mesmo quando ainda não há documentos, processos, demandas ou movimentações. Os documentos da pasta aparecem com seu estado de leitura, inclusive quando não têm demanda vinculada. O painel mostra até 60 registros recentes por tipo e indica o total quando há outros. **Analisar contexto** usa esses registros como fontes, junto com o recorte recente da conversa para priorizar o assunto. Abrir o painel é somente leitura e não chama o modelo.

Na visão geral, as contagens usam os registros da pessoa. Com assunto em foco, as contagens se referem à demanda atual e ao contexto geral. Um documento, uma movimentação ou um processo ligado a duas demandas conta uma vez. Uma pendência compartilhada aparece uma vez e indica os assuntos do recorte aos quais está ligada.

Perguntas gerais sobre documentos usam `focus: null`. Em uma execução observada em 14/12/2026, o modelo enviou `focus: "documentos"` e a ausência de uma demanda com esse nome zerou o resultado, embora a pasta tivesse seis fichas publicadas. Se o assunto informado não corresponder a uma demanda, a consulta agora informa isso e devolve a visão geral, incluindo os documentos da pasta.

## Escopo inicial e próximos passos

- **Entra:** lead, cliente, demandas, movimentações, documentos da pasta e processos. Tarefas treinadas pode consultar o mesmo contexto ao analisar o caso de uma pessoa identificada e usa a origem de cada informação ao citar outras demandas.
- **Memórias:** o agente lê a memória do escritório e os treinamentos para orientar a análise. Eles não fazem parte do contexto do cliente.
- **Próximos passos:**
  - desempenho, que depende da distância até o banco (cerca de 3 s por consulta com o projeto em `us-west-2`).

## Leitura de documentos (ajuste do mesmo dia)

- `cleanAnalysis` (`document-processing/archive.ts`) separa os pedaços de JSON que o modelo às vezes escreve dentro de um texto ('…"],uncertainties[') e devolve cada parte ao campo certo. Um documento já gravado com esse defeito foi corrigido.
- A leitura do documento compara o titular com o nome e o CPF do cliente, nunca com nomes de arquivos.
