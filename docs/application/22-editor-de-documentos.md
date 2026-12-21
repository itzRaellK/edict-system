# Editor de documentos (ONLYOFFICE Docs) — proposta

Data: 06/12/2026. Estado: **proposta aprovada para uso futuro, não implementada.**

## Objetivo

Abrir e editar dentro do Edict os documentos da pasta do cliente (contratos, honorários, procurações, planilhas de cálculo), sem baixar e sem depender do Microsoft Office, e permitir que a Sophia gere documentos a partir de modelos do escritório para ajuste no editor.

## Escolha

**ONLYOFFICE Docs Community, versão 9.4 ou mais nova**, em container no mesmo Docker local do backend.

- Gratuito (AGPL v3). Desde a 9.4 a edição Community não tem o limite de 20 conexões simultâneas ([blog oficial](https://www.onlyoffice.com/blog/2026/05/onlyoffice-docs-9-4)).
- Melhor fidelidade com DOCX/XLSX/PPTX entre as opções abertas; interface parecida com o Office.
- Alternativas avaliadas: Collabora CODE (limites de 10 documentos/20 conexões e não recomendado para produção pelo fornecedor), Casual Office (projeto novo), Microsoft 365/Google (nuvem e custo por usuário).

## Licença (uso interno)

- Uso interno no escritório, sem alterar o código do ONLYOFFICE e sem vender o Edict, não exige pagamento.
- A marca ONLYOFFICE (logotipo no cabeçalho do editor, tela de carregamento, painel "Sobre") deve permanecer **na interface do editor**. Os documentos produzidos não recebem marca; só o campo interno "Aplicativo" das propriedades do arquivo registra o programa, como o Word faz.
- Alterar o código do ONLYOFFICE e oferecê-lo pela rede obriga a publicar as alterações (AGPL, seção 13).
- Exigiria a Developer Edition (paga): vender o Edict a outros escritórios com o editor, retirar a marca (white label) ou contratar suporte.
- Antes de produção: revisão jurídica e, se desejado, confirmação por escrito com o comercial do ONLYOFFICE.

## Formatos

| Tipo | Edita | Abre convertendo | Salva/exporta |
| --- | --- | --- | --- |
| Texto | DOCX, ODT, RTF, TXT, DOTX/OTT | DOC (vira DOCX), HTML, EPUB | DOCX, PDF, ODT, RTF, TXT |
| Planilha | XLSX, ODS, CSV, XLTX | XLS (vira XLSX) | XLSX, CSV, ODS, PDF |
| Apresentação | PPTX, ODP, PPSX/POTX | PPT (vira PPTX) | PPTX, ODP, PDF, imagens |
| PDF | Editar, anotar, preencher formulários | — | PDF |

CSV salvo como CSV perde fórmulas e formatação. Macros VBA não rodam. A lista exata é conferida na prova de conceito.

## Integração prevista

1. Container `onlyoffice/documentserver` no projeto Compose do backend, publicado só em `127.0.0.1`, com chave JWT entre backend e editor (a chave fica no Vault, nunca no renderer).
2. Na pasta do cliente, Word/Excel/PowerPoint/CSV/ODF abrem no editor dentro do visualizador do Edict (Modal `viewer`); PDF ganha a ação "Editar".
3. O editor baixa o arquivo por URL temporária do backend; ao salvar, o backend recebe o callback, grava a nova versão no Backblaze pelo mesmo fluxo da pasta (nome `{CPF/CNPJ} - {título}.{ext}`, audit) e só então troca o registro.
4. Depois: modelos do escritório e geração de DOCX/XLSX pela Sophia para ajuste no editor.

## Prova de conceito (primeiro passo)

Subir o container, abrir um DOCX da pasta do cliente no visualizador sem salvar, conferir fidelidade, formatos, consumo de memória (estimado em 2 a 4 GB) e o arquivo final no Word.

## Uso em Peças · 21/12/2026

Decisão do usuário: em Peças, o editor abre dentro da peça, com os documentos do processo ao lado, e não no visualizador. A tela já existe (`src/components/pleadings/PleadingView.tsx`); falta conectar o editor. A pasta do cliente continua com o visualizador.
