# Plano: tarjas de números pessoais em documentos com OCR local (pseudonimização, fase 2)

Data: 09/12/2026. Estado: **plano**, aguardando aprovação do usuário. Fase 1 (texto): `docs/application/27-pseudonimizacao.md`.

## Objetivo

Imagens e PDFs enviados ao modelo para leitura saem com os números pessoais (CPF, CNPJ, RG, PIS, telefone, e-mail, CEP) cobertos por tarjas pretas. O contexto continua útil: cada número encontrado entra na mesma tabela de marcadores do pedido (`[CPF_1]`), e o modelo continua sabendo, por exemplo, se o CPF do documento é o do cliente.

## Escopo

- **Fase 2a (este plano):** a leitura de documentos que gera contexto: pasta do cliente (`clientContext`) e anexos do chat (`archive.process`).
- **Fase 2b (depois da medição):** o tratamento, ou seja, a inspeção de qualidade e o preparo de PDFs. Ele precisa da imagem para juntar frente e verso e girar; receberia a mesma imagem já tarjada.
- **Fora:** voz e nomes (decisão do usuário: nomes não são trocados).

## Onde roda

No backend, no mesmo container da API e do worker. Os usuários do Edict não instalam nem baixam nada.

| Peça | Situação | Papel |
| --- | --- | --- |
| Tesseract 5 + português (`tesseract-ocr`, `tesseract-ocr-por`) | a instalar no `Dockerfile` (dezenas de MB, só CPU) | encontra o texto e a posição de cada palavra (saída TSV) |
| poppler (`pdftoppm`) | já instalado | transforma cada página de PDF em imagem |
| ffmpeg (`drawbox`) | já instalado | desenha as tarjas |

## Como funciona

1. **Imagem de cada página:** cada página é preparada como imagem, com `pdftoppm` a 200 dpi para PDF; imagens entram direto.
2. **OCR:** o Tesseract devolve as palavras com as caixas. As palavras são montadas em linhas.
3. **Detecção:** as mesmas regras da fase 1 (`personal-data.ts`), com conferência de dígitos de CPF e CNPJ, são aplicadas ao texto de cada linha. O trecho encontrado volta às caixas das palavras correspondentes. Números colados a rótulos como "CPF", "RG", "Registro Geral", "Nº do documento" e "PIS" também são tarjados, mesmo fora do formato, porque fotos tiram pontos e traços.
4. **Tarja:** as caixas são unidas e cobertas com uma folga pequena (`ffmpeg drawbox`, preto sólido).
5. **Marcadores:**
   - cada número tarjado entra na tabela do pedido (`currentPersonalData`);
   - o modelo recebe a imagem tarjada e uma linha de texto: "Números cobertos nesta página: [CPF_1] (rótulo CPF), [RG_1] (rótulo RG)";
   - o CPF do cliente, que já está nas instruções da leitura como marcador, recebe o mesmo `[CPF_1]` quando é o mesmo número.
6. **Instrução ao modelo:** as tarjas pretas são intencionais. Não devem ser apontadas como defeito nem como parte ilegível, e o modelo deve citar os números pelos marcadores.
7. **PDF:** passa a ir ao modelo como imagens das páginas tarjadas, em vez do arquivo PDF, nos mesmos lotes de páginas de hoje.
8. **Interruptor:** `settings.privacy.redactDocuments`, para ligar e desligar sem mudar código.

## Medição antes de ligar para todos

- **Conjunto de teste:** os documentos de teste do usuário (RG frente e verso, CIN, CNH, passaporte, histórico escolar), mais fotos ruins: tortas, com reflexo, borradas.
- **Medidas:**
  - acerto (números pessoais visíveis que foram tarjados);
  - tarjas indevidas (texto comum coberto);
  - tempo por página;
  - qualidade da leitura de contexto em comparação com hoje.
- **Critério:** ligar por padrão quando o acerto for de pelo menos 95% nas fotos boas, sem perda perceptível na leitura. Fotos ruins ficam registradas como limite conhecido.

## Decisão pendente do usuário

- **Se o OCR falhar** (arquivo corrompido ou erro do Tesseract), há duas opções:
  1. ler sem tarja, registrando o ocorrido, para não travar o trabalho;
  2. não ler, e o documento fica sem contexto até tentar de novo.

  Recomendação: a opção 1, com contagem no log para acompanhar.

## Etapas

1. `Dockerfile`: instalar `tesseract-ocr` e `tesseract-ocr-por`. Conferir a versão e o tempo de build.
2. `document-processing/redact.ts`: imagem de página, OCR (TSV), linhas, detecção (regras da fase 1 e rótulos), caixas, tarjas e lista de números encontrados. Testes com imagens sintéticas geradas no próprio teste.
3. `personal-data.ts`: aceitar números vindos do OCR (registro direto na tabela, com o rótulo).
4. `archive.ts`: na leitura (2a), enviar as páginas tarjadas e a linha de marcadores; instrução sobre tarjas; interruptor em `settings.ts`.
5. Script de medição no scratchpad sobre o conjunto de teste, com tabela de resultados neste documento.
6. Documentação (documento 27 e AGENTS.md) e decisão de ligar por padrão.
7. Fase 2b (tratamento), se a medição for boa.

## Riscos

- **Fotos ruins:** um número que o OCR não encontra passa sem tarja. A tarja diminui o risco, mas não o elimina, e o ZDR e o contrato de tratamento de dados continuam recomendados.
- **Tarja indevida:** cobrir texto útil, como datas ou números de protocolo. As regras de formato e a conferência de dígitos reduzem isso, e a medição mostra o quanto acontece.
- **Tempo:** mais 1 a 3 s por página, em segundo plano.
- **Qualidade da leitura:** a leitura deixa de transcrever os números, o que é intencional. O restante deve ficar igual, e a medição confere.
