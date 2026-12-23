# Diagnóstico: manifesto no Backblaze × trechos em `documents.sections` (23/12/2026)

Pedido do usuário: comparar os dois armazenamentos do conteúdo dos documentos de cliente, **sem alterar a arquitetura**. Só leitura no banco e no código. Faz parte do [pipeline documental integrado](pipeline-documental-integrado.md) (etapa 8).

## O que cada um guarda [código]

| | Manifesto no Backblaze | `documents.sections` (Supabase) |
|---|---|---|
| Onde | `clients/{cliente}/contexts/{documento}.json`, apontado por `documents.documents.extracted_key` | uma linha por trecho, ligada ao documento |
| Conteúdo | o **texto integral** de cada unidade (página, aba), os localizadores, a análise (tipo, resumo, pontos, incertezas) e as notas de leitura (`version: 1`) | **pedaços do texto** de até 1.800 caracteres, com 180 de sobreposição, a página de origem (`unit_label`), o embedding de 1.536 dimensões e, desde hoje, o modelo do embedding |
| Para quê | ser a fonte do texto: ler o documento inteiro, conferir, preparar Peças | encontrar o trecho certo por semelhança (busca semântica) |
| Quem lê | `document_read` (leitura em partes), `client_folder_open`, as Peças (`archive.sources`), o contexto do cliente | só o `document_search` e, na etapa 8, o reaproveitamento dos embeddings |
| Quem escreve | o processamento e a publicação do contexto (`storeContext`, `linkClientContext`) | a mesma publicação, logo depois do manifesto (`finish_processing`) |
| Se apagar | o documento perde o texto, e a leitura e as Peças param | só a busca por semelhança para; o texto continua no manifesto |

O **anexo do chat** é diferente: a extração fica na coluna `documents.documents.extraction`, no banco e sem trechos, e a busca dentro da conversa é por texto (`ts_headline`). Hoje não há nenhum anexo com extração guardada.

## Números de hoje [medido, banco de testes]

| Medida | Valor |
|---|---|
| Documentos de cliente ativos | 14, todos com manifesto e com trechos |
| Unidades lidas (páginas) | 64 |
| Trechos | 96, com 112 mil caracteres no total (média de 1.169 por trecho e máximo de 1.800) |
| Tamanho de `documents.sections` | **6,5 MB**: 144 kB de linhas, cerca de 1 MB fora da linha (os embeddings) e **5,2 MB do índice HNSW** (`sections_embedding_cosine`) |
| Trechos com o modelo registrado | 0 de 96. Os antigos ficam sem modelo e nunca são reaproveitados; os novos já gravam o modelo |

O tamanho dos manifestos no Backblaze não foi medido: ler cada arquivo exigiria baixá-lo. Pelo código, cada manifesto tem o texto integral mais a análise, ou seja, um pouco mais que os 112 mil caracteres dos trechos, sem a sobreposição.

## Achados

1. **O texto existe duas vezes, de propósito.** O manifesto guarda o texto inteiro, e os trechos guardam o mesmo texto em pedaços, com cerca de 10% de sobreposição. A duplicação é o preço da busca por semelhança: o trecho precisa do seu texto ao lado do embedding para voltar como resposta. Em volume é pequena (112 mil caracteres).
2. **O índice HNSW custa mais que tudo o resto junto** (5,2 MB de 6,5 MB, para 96 trechos), e **a busca de cliente não o usa.** Desde a etapa 1, a busca presa ao cliente calcula a distância exata sobre os trechos desse cliente (`MATERIALIZED`), porque o HNSW filtrado depois podia devolver menos trechos do que existem. O índice só serviria a uma busca sem filtro, que hoje não existe para documentos de cliente. Fica registrado como candidato a revisão, **sem mudança agora**, a pedido do usuário.
3. **O manifesto é a fonte; os trechos são derivados.** Tudo o que precisa do texto integral (leitura, Peças, conferência) lê o manifesto. Os trechos podem ser reconstruídos a partir dele, e é isso que a indexação seletiva da etapa 8 faz sem recalcular o que não mudou.
4. **Ponto de atenção: os dois nascem em passos separados.** O manifesto é gravado no Backblaze e publicado (`publish_context`) antes da indexação. Se a indexação falhar, o documento fica legível e sem busca (`document_context_index_pending`), um estado já tratado e avisado. O contrário não acontece: não há trecho sem manifesto.
5. **A ficha (etapa 4) ainda não está no manifesto.** Por isso a confiança campo a campo ainda não chega à busca nem às Peças. A integração é obrigatória na etapa 10 (decisão do usuário).

## O que não muda

Nada. É só registro. As decisões candidatas (rever o índice HNSW, levar a ficha ao manifesto, medir o tamanho dos manifestos) ficam para a etapa 10, depois da medição paga da etapa 9.
