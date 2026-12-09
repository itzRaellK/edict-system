# Plano: tarjas de números pessoais em documentos com OCR local (pseudonimização, fase 2)

Data: 09/12/2026. Estado: **em implementação** (decisões do usuário em 09/12/2026 abaixo); tarjas desligadas até a medição. Fase 1 (texto): `docs/application/27-pseudonimizacao.md`.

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

## Decisões e implementação (09/12/2026)

- **Falha do OCR:** a imagem nunca vai sem tarja. A leitura usa só o texto extraído (já pseudonimizado pela fase 1). Páginas ou fotos sem texto ficam com "leitura sem imagem; tente de novo", e o caso vai para o log (`document.redaction.failed`).
- **Stack de tratamento separado:** Compose próprio `edict-treatment` em `edict-backend/treatment/`, sem porta publicada. A rede `edict-treatment` é dele; a API e o worker do backend entram nela, e o inicializador do desktop sobe o tratamento antes do backend.
  - `ocr`: Python (FastAPI) com **Tesseract 5 (por), PaddleOCR, docTR e EasyOCR**, todos em CPU, com os pesos baixados no build (imagem de ~4,2 GB). `POST /ocr` devolve, por motor, as linhas com a caixa de cada palavra ou trecho.
- **União dos motores:** um número achado por qualquer motor é coberto. Trechos que juntam rótulo e número (PaddleOCR, EasyOCR) são cortados por caractere, e a tarja cobre só o número.
- **Integração:** `redact.ts` (OCR, regras da fase 1 e rótulos, tarjas, marcadores) e a leitura em `archive.ts`, atrás de `settings.privacy.redactDocuments` (desligado).

### Primeiras medições (imagem sintética, CPU, modelos aquecidos)

| Motor | Tempo por página | CPF lido |
| --- | --- | --- |
| Tesseract | 0,25 s | certo |
| PaddleOCR | 0,57 s | certo (rótulo lido como "CPE") |
| docTR | 4,6 s | errado ("16/76686669") |
| EasyOCR | 14,5 s | certo |

Página de PDF de teste com CPF, RG (na linha abaixo do rótulo), telefone e PIS: os quatro números foram tarjados e registrados como `[CPF_1], [RG_1], [TELEFONE_1], [PIS_1]`; rótulos, nome e ano ficaram visíveis. Tempo da página com os quatro motores: ~28 s.

**Modelos visuais de OCR em CPU (09/12/2026), descartados:** Granite-Docling (258M) gerou 3 tokens/s com 6 núcleos (uma página tem 1.500 a 2.500 tokens, ou 8 a 14 min); PaddleOCR-VL 1.5 esgotou a memória do Docker sem ler uma página. OCR visual ou ficha por modelo só com GPU.

### Próximos passos

- **Sem GPU e sem LLM local (decisão do usuário em 09/12/2026):** não haverá GPU para hospedar modelos. O Ollama saiu do stack e do catálogo de modelos. Um teste com `qwen3:4b`/`gemma4:e2b` levou 2 a 3 min por página mesmo na GPU, e o qwen repetiu números em laço.

### Medição com os documentos do usuário (8 fotos de documentos, CPU, 09/12/2026)

| Motor | Tempo por página | Números achados |
| --- | --- | --- |
| Tesseract | 0,7 s | 1 |
| PaddleOCR | 5,0 s | 7 |
| docTR | 15,4 s | 10 |
| EasyOCR | 59,5 s | 4 |
| União | ~80 s | 14 |

Conferência visual das tarjas: ficaram à mostra o NIS de uma tabela (rótulo no cabeçalho da coluna), CEP sem hífen, matrícula e número da declaração de nascido vivo de certidões (fora das regras) e um CPF lido com "O" no lugar de "0".

### Próximos passos

1. ~~Corrigir as regras~~, feito em 09/12/2026, com testes:
   - **Coluna de tabela ou de documento:** um rótulo de cabeçalho (NIS, CPF, RG…) cobre os números das linhas abaixo que ficam sob ele, alinhados pela posição horizontal, até 12 linhas. A coluna termina quando aparece outro rótulo, e datas ficam de fora.
   - **CEP sem hífen**, PIS/NIS sem formatação, **matrícula** de certidão (32 dígitos) e **DNV:** viraram regras da fase 1 (`personal-data.ts`), que valem também para o texto, e rótulos das tarjas. São dois tipos novos de marcador: `[MATRICULA_n]` e `[DNV_n]`.
   - **Letras no lugar de dígitos:** `digitize` troca O/D/Q→0, I/l/i/|→1, S/s→5, B→8 e Z/z→2, só em trechos que já são quase todos dígitos. O texto mantém o tamanho, para as caixas continuarem alinhadas. Nomes e palavras não são alterados.
2. Medir de novo com as 8 fotos de documentos e decidir o conjunto de motores padrão (Paddle + docTR é o candidato). Depois, ligar `redactDocuments`.


### Códigos, texto na vertical e Masp (09/12/2026)

Aprovado pelo usuário e implementado:

- **QR code e código de barras são sempre cobertos, por detecção, sem leitura.** O QR usa `QRCodeDetectorAruco` (o detector clássico não achou o QR da foto da CIN e deu uma caixa falsa do tamanho da página). O código de barras usa uma detecção própria: barras verticais finas, mais altas que o texto, cruzadas nas mesmas colunas em várias linhas (o `BarcodeDetector` do OpenCV não achou nenhum). A tarja inclui os dígitos impressos logo abaixo das barras.
- **Texto na vertical:** o motor `tesseract_rotated` lê a página girada 90° e 270° e devolve só as palavras que estavam de lado. Números com 8 dígitos ou mais lidos assim são cobertos (por exemplo, a série na lateral da CIN).
- **Masp:** o rótulo passou a contar como matrícula.

Medição com 5 documentos do usuário (Tesseract + girado + Paddle, CPU, ~10 s por página): ficaram cobertos o CPF da CIN, o QR e a série lateral do verso, o telefone e o Masp da declaração, os Masp do verso do histórico e o código de barras com seu número. Nenhuma caixa falsa de código apareceu nas 5 páginas.

Ainda à mostra: dois Masp escritos sob assinaturas na frente do histórico, que nenhum motor leu. O docTR, que lê melhor texto sobreposto, ficou fora desta medição pelo limite de 2 GB de memória do Docker Desktop (Settings → Resources → Memory, 8 GB recomendados).
