# `workflows` · Contexto de execução removido

O readme registra a remoção do schema e do job em 05/12/2026. Não há DDL atual nesta pasta.

## Caminho na aplicação

- **Histórico.** `workflows.contexts` guardava um contexto por execução, com `id` da execução, titular e `contributions`. A lista registrava fatos e referências que seriam passados entre etapas. A documentação registra um job interno que foi removido junto com o schema.
- **Caminho atual.** A leitura reaproveitável é o contexto documental ligado ao arquivo e ao cliente. O fluxo atual usa [documents](documents.md) e o [arquivo documental do backend](../../../edict-backend/src/document-processing/archive.ts).

## Banco

[Descrição do schema](../../database/supabase/workflows/readme.md)

## Pontos de revisão

A existência do diretório em `docs/database` representa o histórico da decisão. O worker e a navegação atuais devem ser revisados a partir do caminho documental ativo.
