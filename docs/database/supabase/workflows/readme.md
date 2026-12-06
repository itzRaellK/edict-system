# Contexto de execução de fluxos

> **Removido em 05/12/2026:** o schema `workflows`, o contexto de execução e o job `workflows.document-quality` nunca foram acionados (nenhum registro no banco) e foram apagados do Supabase e do código; os SQLs saíram do repositório. Este arquivo fica como registro histórico. O contexto passa a ser um só: o contexto documental do cliente, ligado a cada documento e ao cliente e reaproveitado pelas etapas de trabalho. Ver [documentos e acervo](../../../application/19-documentos-e-acervo.md#contexto-documental-do-cliente-decisão-de-05122026-implementada).

Estrutura aplicada e conferida no Supabase em 04/12/2026.

Uma linha de workflows.contexts pertence ao usuário e identifica a execução pelo UUID que o código atribui a ela. A coluna contributions é uma lista em ordem de gravação. Cada contribuição tem o ID da etapa executada, o identificador do subagente e itens curtos de fato, achado ou pendência. Cada item referencia uma fonte. Para documentos, registra a página quando conhecida e o hash do arquivo lido.

O executor abre o contexto, lê as contribuições e oferece esse estado ao subagente da próxima etapa. Depois valida as fontes que o subagente consultou e salva apenas os itens estruturados. O parecer apresentado na conversa fica na mensagem e acompanha sua retenção. O contexto do fluxo tem ID e vida próprios.

A gravação bloqueia a linha e compara a quantidade de contribuições lidas. Um resultado calculado sobre contexto desatualizado precisa ser reexecutado com os acréscimos mais recentes. Uma repetição com o mesmo ID e conteúdo é idempotente. O banco rejeita campos extras na contribuição, inclusive cópias de pareceres.

As funções privadas de abertura, leitura e escrita exigem ator autenticado com acesso à Sophia e contexto de sua titularidade. A tabela tem RLS e a aplicação usa apenas as funções. As alterações geram eventos no audit sem o conteúdo do contexto. Instalação após users.users, users.resolve_sophia_actor, users.set_record_metadata e audit.events, com o papel edict_backend disponível.

O worker de operações aceita o job interno workflows.document-quality para analisar um documento de acervo autorizado em uma execução. A fila recebe somente os IDs necessários. O retorno do job contém IDs e situação. Outras etapas usam o mesmo executor para ler e acrescentar contexto. A execução no chat continua guardando somente a mensagem da Sophia, segundo a retenção da conversa.
