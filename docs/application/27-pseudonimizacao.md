# Pseudonimização de números pessoais

Decisão do usuário em 08/12/2026: números pessoais não devem chegar aos modelos. O código os troca antes do envio e os devolve depois. Estado: **fase 1 implementada em 08/12/2026** (`edict-backend/src/privacy/personal-data.ts`, aplicada em `agents/provider.ts`).

## Fase 1: todo texto enviado aos modelos

- **O que é trocado:** CPF e CNPJ, também conferidos pelos dígitos verificadores, com ou sem máscara; RG com pontos (com ou sem UF); PIS/NIS formatado; telefone (com DDD, ou celular 9xxxx-xxxx); e-mail; CEP formatado.
- **O que não é trocado:** números que não seguem essas regras: datas, valores, número de processo CNJ, protocolos, intervalos de anos, ids e CPF com dígitos inválidos.
- **Como funciona:** cada número vira um marcador, como `[CPF_1]` ou `[TELEFONE_2]`. A tabela que liga marcador e número fica só na memória do backend, durante um pedido da Sophia (`withPersonalData` no runtime). Todas as chamadas de modelo desse pedido compartilham a mesma tabela, então o mesmo número é sempre o mesmo marcador.
- **Onde é aplicada:** no provedor, que é o ponto único por onde passam todas as chamadas, atuais e futuras:
  - o texto da entrada e as instruções;
  - o esquema da resposta estruturada, inclusive listas fechadas de valores;
  - os textos enviados para embeddings, com uma tabela por chamada.
- **Quando há marcadores,** as instruções avisam o modelo para usá-los exatamente como estão.
- **Na volta:** a resposta tem os números de volta antes de qualquer parte do código ler, seja argumento de ferramenta, texto mostrado ou texto gravado. Também volta quando o modelo tira os colchetes (`CPF_1`). CPF e CNPJ voltam sempre na máscara padrão, e as ferramentas aceitam essa forma e convertem para dígitos (`client_folder_find`/`client_folder_save` e os cadastros).
- **Conferido com o modelo real:** uma pergunta com CPF e telefone foi respondida com os números certos, e o modelo só recebeu os marcadores.

## Limites e fase 2

- **Imagens e PDFs** enviados para leitura e tratamento vão como estão: a leitura precisa do original, inclusive para conferir o CPF do documento com o do cliente. Fase 2, opcional: tarja nos números com OCR local, só para a leitura de contexto.
- **Voz:** a transcrição da ElevenLabs ouve o que a pessoa fala, e a fala da Sophia contém os números reais.
- **Nomes e dados de saúde** (laudos, benefícios) continuam no texto. Por isso o ZDR com a OpenAI e o contrato de tratamento de dados com a OpenAI e a ElevenLabs continuam recomendados (LGPD).
