# Schema `audit` — regras próprias

Data: 30/11/2026. Regras confirmadas pelo usuário; modelo físico ainda em revisão. Sem SQL gerado e sem alteração no banco.

## Finalidade

Receber os registros produzidos pelos schemas, tabelas e componentes da aplicação para documentar:

- Movimentações dos usuários: criação, atualização, inativação, reativação e exclusão física.
- Erros do banco de dados.
- Erros da aplicação no backend e no frontend.
- Execuções de integrações, incluindo conclusão, falha ou ausência de conclusão.
- Dados de gastos associados às aplicações e funcionalidades.

## Gravação e preservação

`audit` é a exceção explicitamente definida pelo usuário ao padrão de CRUD das tabelas de negócio. Os eventos são acrescentados automaticamente pelas origens autorizadas; não são cadastros para criação manual.

Depois de gravado, um evento não pode ser atualizado, inativado ou excluído, nem por admin pela aplicação. Não aplicar soft delete ou hard delete ao audit. Não copiar para ele o bloco `status = active/inactive`, criação, atualização e inativação das tabelas de negócio. Data, autoria, origem e resultado terão representação própria de evento.

Uma conclusão posterior, correção ou novo resultado gera outro evento, preservando o anterior e mantendo a relação com a operação de origem. Não criar rotina automática de remoção por prazo sem nova decisão do usuário.

## Exclusões físicas na origem

Toda exclusão física concluída em uma tabela de negócio deve produzir um evento no audit. O evento identifica a origem, o registro excluído, quem executou e quando ocorreu, com descrição independente da existência futura do registro.

No banco central, a proposta é confirmar exclusão e evento na mesma transação; se a auditoria obrigatória falhar, a exclusão não deve ser confirmada. Esse mecanismo ainda não foi implementado.

## Erros e gastos

Triggers de alterações confirmadas não cobrem sozinhos erros do banco, backend, frontend ou custos de uso. Os componentes responsáveis devem emitir esses eventos por um caminho de gravação autorizado, com contexto de origem. Eventos recebidos do frontend precisam ser validados pelo serviço; não permitir que o cliente invente a autoria de movimentações confirmadas do banco.

Falhas com rollback precisam de registro independente da transação revertida. Os detalhes de coleta, campos de erro, associação à aplicação/funcionalidade e medição dos gastos ainda serão definidos. Não criar tabelas, campos financeiros adicionais ou processos de coleta por suposição.

O requisito já registrado para o histórico é texto legível, sem FKs, JSON/JSONB/BLOB ou segredos. A estrutura concreta será revisada antes dos SQLs; não usar o audit como fonte operacional para calcular o salário atual ou o estado de uma sincronização.

O [contrato de exclusão e auditoria](../../exclusao-e-log-de-movimentacoes.md) reúne o contexto e a proposta inicial de eventos.
