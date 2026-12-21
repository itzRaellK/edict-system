# Editor de documentos (ONLYOFFICE Docs)

Estado: **em uso nas Peças desde 21/12/2026**. A pasta do cliente ainda usa só o visualizador.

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

## Integração prevista para a pasta do cliente

1. Container `onlyoffice/documentserver` no projeto Compose do backend, publicado só em `127.0.0.1`, com chave JWT entre backend e editor (a chave fica no Vault, nunca no renderer).
2. Na pasta do cliente, Word/Excel/PowerPoint/CSV/ODF abrem no editor dentro do visualizador do Edict (Modal `viewer`); PDF ganha a ação "Editar".
3. O editor baixa o arquivo por URL temporária do backend; ao salvar, o backend recebe o callback, grava a nova versão no Backblaze pelo mesmo fluxo da pasta (nome `{CPF/CNPJ} - {título}.{ext}`, audit) e só então troca o registro.
4. Depois: modelos do escritório e geração de DOCX/XLSX pela Sophia para ajuste no editor.

## Prova de conceito (primeiro passo)

Subir o container, abrir um DOCX da pasta do cliente no visualizador sem salvar, conferir fidelidade, formatos, consumo de memória (estimado em 2 a 4 GB) e o arquivo final no Word.

## Uso em Peças · 21/12/2026

Decisão do usuário: em Peças, o editor abre dentro da peça, com os documentos do processo ao lado, e não no visualizador. A pasta do cliente continua com o visualizador.

### Quem edita e quem visualiza

Uma pessoa edita por vez. Quem abre a peça livre já entra editando; as outras visualizam. Todos veem quem está na peça e quem edita. Quando o lugar fica livre, quem visualiza escolhe **Editar**. Fechar a peça libera o lugar na hora; sem resposta do aplicativo (queda, computador suspenso), ele fica livre em até 20 segundos.

Quem visualiza acompanha o texto com atraso de alguns segundos. A edição Community não mostra a digitação ao vivo para quem só lê, então o documento é reaberto por trás, na mesma posição de leitura, e trocado quando está pronto.

Gerar, Concluir e Excluir são recusados enquanto outra pessoa edita. Baixar sempre leva o que está aberto no editor.

### Como funciona

| Parte | Onde |
| --- | --- |
| Contêiner `editor` (ONLYOFFICE 10.0.0, `127.0.0.1:3101`) | `edict-backend/compose.yaml`, `edict-backend/editor` |
| Assinatura, configuração, comandos e arquivos | `edict-backend/src/editor.ts` |
| Regras da peça: documento aberto, rascunho atual, conclusão | `edict-backend/src/pleadings/editing.ts` |
| Presença, comum a qualquer tela | `edict-backend/src/presence.ts` (Redis), `edict-desktop-app/electron/presence.cts`, `src/components/presence` |
| Moldura do editor, comum a qualquer tela | `edict-desktop-app/src/components/editor/DocumentEditor.tsx` |

- **Isolamento.** O editor abre numa moldura de outro endereço, sem acesso às funções do Edict. A CSP libera só `http://127.0.0.1:3101`. A tela recebe uma configuração assinada para uma pessoa, um documento e um modo.
- **Chave.** `ONLYOFFICE_JWT_SECRET`, no Vault, conjunto ONLYOFFICE. Ao iniciar, a API a grava num volume privado que só ela e o contêiner do editor montam. Depois de trocar a chave, reinicie a API e o editor.
- **Rascunho temporário.** O que foi editado substitui o arquivo atual (`drafts.origin = 'edited'`) quando a última pessoa que editou sai, cerca de 10 segundos depois, ou na hora ao baixar ou concluir. Conteúdo igual não grava outro arquivo. Cada rascunho expira 48 horas após sua criação. Gerar descarta o rascunho atual antes de enfileirar a nova execução, inclusive alterações abertas no editor. Cada sessão de edição tem sua chave própria e callbacks de uma sessão fechada são descartados.
- **Edição em andamento.** O cache operacional do editor permite recuperar uma edição em caso de falha. A referência do rascunho no backend aponta somente para o DOCX atual e a expiração ou substituição impede novas consultas e gravações daquela sessão.
- **Arquivos.** Baixar e imprimir ficam desligados dentro do editor; o arquivo sai por Baixar.
- **Memória.** Cerca de 1 GB em uso, com limite de 3 GB.

### Tamanho e tema

O editor acompanha a densidade da página: `DocumentEditor` desenha a moldura em 90% e, na densidade compacta, em 80% (`--editor-scale`, por `transform`; a propriedade `zoom` não alcança o conteúdo da moldura). As réguas ficam ocultas e o painel direito começa recolhido. Ao trocar entre claro e escuro, o documento é reaberto atrás do atual, já no tema novo.

O documento abre em 120%, na edição e na visualização. O ONLYOFFICE esmaece cabeçalho e rodapé enquanto se edita o corpo; `edict.html` desliga esse véu, para o timbre aparecer com as cores do arquivo. A função é achada pelo que ela desenha: se uma versão nova mudar isso, o véu volta e nada mais é afetado. Ao alterar `edict.html`, aumente o `?v=` em `DocumentEditor` e reinicie o contêiner `editor`, que recria a cópia compactada da página.
