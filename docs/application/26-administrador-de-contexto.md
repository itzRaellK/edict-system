# Administrador de contexto

Decisão do usuário em 08/12/2026: um subagente concentra as informações organizadas de uma pessoa e as informa à Sophia, como o controle de qualidade documental faz com os documentos. Estado: **implementado em 08/12/2026** (`edict-backend/src/context-manager.ts`, capacidade `context_manager`).

## Papel

- A Sophia pede ao administrador tudo o que precisa saber sobre uma pessoa (cliente ou lead): quem é, cadastro, situação, demandas, processos, movimentações, documentos e o estado de cada um, pendências.
- Ele só lê. Criar e alterar cadastros continua com o subagente de cadastros, com proposta e confirmação.
- No chat e na voz, ele substitui o `client_context` no nível da Sophia. O `record_search` continua para listas e contagens de vários cadastros, e o subagente de cadastros mantém as próprias consultas.

## Como funciona

1. **Encontrar a pessoa:** nome completo, parte do nome ou CPF/CNPJ (a mesma busca do `record_search`). Clientes e leads são agrupados pelo documento. Com mais de uma pessoa, devolve as opções (nome, documento, tipo) para a Sophia perguntar qual.
2. **Cadastro:** o do cliente, se houver, e o de todos os leads da mesma pessoa.
3. **Contexto em camadas** (o mesmo de `context-read.ts`): com um assunto em foco, `demandaAtual`, `geral` e `antecedentes`; sem foco, a visão geral de todas as demandas. Inclui movimentações (relato, pendências, autor, unidade), documentos com a leitura (tipo, resumo, pontos, incertezas) ou a marca de sem contexto, e processos ligados às demandas.
4. **Pendências:** todas as das movimentações, com data, assunto e autor.
5. **Resumo em números:** demandas, processos, movimentações, documentos, documentos sem contexto e pendências.

A resposta tem sempre o mesmo formato (`pessoa`, `resumo`, `cadastro`, `contexto`, `pendencias`, `instrucao`) e é montada por código, sem chamada de modelo: é mais rápida e sempre igual. Um passo de raciocínio do próprio administrador (análise e reanálise) pode ser acrescentado depois, sem mudar esse formato.

## Escopo inicial e próximos passos

- **Entra:** lead, cliente, demandas, movimentações, documentos da pasta e processos (número, protocolo e situação, pela demanda).
- **Fica de fora, por decisão do usuário:** memórias. Hoje elas são pessoais ou do escritório, não do cliente.
- **Próximos passos:**
  - estágio e atividade do processo, que exigem leitura de `matters` pelo papel `edict_backend`, hoje sem acesso;
  - uso pelos agentes de análise;
  - desempenho, que depende da distância até o banco (cerca de 3 s por consulta com o projeto em `us-west-2`).

## Leitura de documentos (ajuste do mesmo dia)

- `cleanAnalysis` (`document-processing/archive.ts`) separa os pedaços de JSON que o modelo às vezes escreve dentro de um texto ('…"],uncertainties[') e devolve cada parte ao campo certo. Um documento já gravado com esse defeito foi corrigido.
- A leitura do documento compara o titular com o nome e o CPF do cliente, nunca com nomes de arquivos.
