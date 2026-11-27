# Exclusão de registros e log textual de movimentações

O usuário propôs hard delete como padrão e uma tabela única de logs alimentada por triggers para acompanhar movimentações nas tabelas. Este é um registro de requisitos e possibilidades, sem SQL, implementação ou esquema fechado.

## Intenção do histórico

Hard delete remove o registro da tabela operacional. O log deve conservar uma descrição independente de quem fez, o que fez e quais informações foram criadas, alteradas ou excluídas. A ausência do registro original não deve impedir a leitura do histórico.

O usuário pediu texto legível, sem JSON, JSONB ou BLOB e sem chaves estrangeiras no log. Identificadores podem ser guardados como texto. Nomes, referências e descrições devem representar o momento da movimentação, sem depender de consultas futuras às tabelas de origem.

Essa opção conserva informações no log mesmo após remover o registro operacional. O histórico textual não equivale a uma cópia para restauração automática. Seu conteúdo e sua retenção ainda serão detalhados.

## Uma linha por movimentação

Interpretação proposta: uma linha para cada registro criado, alterado ou excluído. Uma edição que altera vários campos do mesmo registro reúne as mudanças em uma única linha, em vez de gerar uma linha por campo. Uma operação que altera diversos registros produz uma linha para cada registro afetado.

Possíveis campos de organização, ainda sem nomes ou tipos físicos definitivos:

| Informação | Conteúdo proposto |
| --- | --- |
| Data e hora | Quando a movimentação ocorreu |
| Tabela de origem | Nome textual da tabela afetada |
| Referência do registro | Identificador de origem convertido para texto, sem FK |
| Nome ou identificação | Nome e identificação pertinentes ao registro naquele momento |
| Movimentação | Criação, alteração ou exclusão |
| Autor | Identificação textual de quem executou, podendo incluir nome e identificador em texto |
| Notas | Descrição legível do conteúdo e das mudanças |

Exemplos ilustrativos de notas, sem dados pessoais reais:

- Criação: `Lead criado. Nome: [nome]; CPF: [CPF]; telefone: [telefone]; guia: [nome do guia] (referência: [id em texto]); tipo de captação: [descrição] (referência: [id em texto]).`
- Alteração: `Telefone alterado de [valor anterior] para [novo valor]; guia alterado de [nome e referência anteriores] para [novo nome e referência].`
- Exclusão: `Lead excluído. Dados no momento da exclusão: nome [nome]; CPF [CPF]; telefone [telefone]; guia [nome e referência]; tipo de captação [descrição e referência].`

As notas não devem conter JSON serializado nem valores binários convertidos para texto. Um documento pode ser mencionado por nome e referência textual; não armazenar o arquivo dentro da linha de log. Tokens e segredos do Vault não devem compor as notas; movimentações de credenciais podem ser descritas sem revelar seu conteúdo.

## Possibilidade de uso de triggers

O PostgreSQL permite triggers por linha para `INSERT`, `UPDATE` e `DELETE`. A função pode ser reutilizada em triggers de tabelas distintas; a cobertura de cada tabela precisa ser configurada. Ver [comportamento dos triggers](https://www.postgresql.org/docs/current/trigger-definition.html).

Em triggers por linha, `OLD` fornece os valores anteriores em alterações e exclusões; `NEW` fornece os valores novos em criações e alterações. Isso permite produzir notas textuais com o estado excluído ou as diferenças da edição, sem armazenar JSON. Ver [funções de trigger](https://www.postgresql.org/docs/current/plpgsql-trigger.html).

Trigger e alteração participam da mesma transação: se houver rollback, ambos são desfeitos. O log assim registra mudanças concluídas; tentativas que falham exigiriam outro mecanismo, caso sejam necessárias. Ver [transações de triggers](https://www.postgresql.org/docs/current/trigger-definition.html).

## Pontos para detalhar posteriormente

O autor da exclusão é quem está executando a operação, não necessariamente o último usuário que atualizou o registro. A aplicação precisa fornecer contexto autenticado também para operações de servidor ou agentes. A forma técnica dessa identificação ainda será definida.

Ao transformar referências em texto, preservar os nomes necessários enquanto estiverem disponíveis. Exclusões de registros relacionados e possíveis cascatas precisam de regras próprias: um log sem FK não resolve as dependências entre as tabelas operacionais.

A própria tabela de logs exige tratamento específico para evitar registrar suas inserções recursivamente. A proposta é protegê-la de edição comum; manutenção, retenção e auditoria da própria tabela ainda serão discutidas. A intenção de cobertura é das movimentações nas tabelas da aplicação; tabelas gerenciadas pela plataforma e operações em lote precisam de avaliação própria.

Triggers de alteração não registram automaticamente consultas, ações em arquivos externos ou toda interação da interface. Uploads e outras ações no Drive precisariam gerar eventos explícitos da integração, que podem usar a mesma tabela de histórico. Operações no SQLite local também precisam de uma regra própria caso devam compor esse histórico central.
