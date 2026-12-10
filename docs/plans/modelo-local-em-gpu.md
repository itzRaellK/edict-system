# Plano: modelo próprio em GPU para OCR visual, extração e pseudonimização

Data: 09/12/2026. Estado: **proposta em avaliação**. Nada foi implementado nem contratado. O usuário vai testar os modelos numa RX 7600 em casa antes de qualquer decisão de hospedagem.

Relacionados:
- `docs/application/27-pseudonimizacao.md`: fase 1, marcadores no texto;
- `docs/plans/ocr-local-tarjas.md`: fase 2, tarjas por OCR na CPU, desligadas;
- `docs/plans/desempenho-dos-pedidos-da-sophia.md`: medições de tempo.

## Problema

A Sophia e os subagentes leem dados pessoais de clientes: documentos, fichas, contexto. O texto já sai pseudonimizado (`[CPF_1]`), mas imagens e PDFs ainda vão como estão para o provedor (OpenAI ou Anthropic). A tarja por OCR na CPU ainda tem lacunas, e os modelos visuais testados na CPU foram lentos demais:
- Granite-Docling: 3 tokens/s;
- PaddleOCR-VL: travou o Docker.

## Alternativas discutidas

| Caminho | O que resolve | Limite |
| --- | --- | --- |
| Pseudonimização de texto (já existe) | Números pessoais não saem no texto | Imagens e PDFs vão como estão |
| Contrato com o provedor (retenção zero, DPA) | Dados não guardados nem usados para treino | Os dados ainda saem para o provedor |
| Provedor em nuvem contratada (Bedrock, Vertex, Azure) | Dados ficam no contrato com a nuvem, com região escolhida | Disponibilidade de modelos por região a confirmar |
| Recorte do contexto (`context_manager`) | Menos dados por pedido | Não elimina os dados pessoais |
| **Modelo próprio em GPU (este plano)** | Imagem e texto bruto nunca saem para o provedor | Custo fixo, qualidade menor que os modelos de ponta e operação própria |

### Controle com GPU alugada

Com GPU alugada (RunPod, GPU da Hostinger):
- **Você controla** o modelo, a versão e o que é guardado.
- **O operador da máquina** continua tendo acesso físico à memória e ao disco, e segue como operador de dados na LGPD.
- Na RunPod, use só a **Secure Cloud**. A Community Cloud roda em máquinas de terceiros.
- Os data centers ficam principalmente nos EUA e na Europa.

### Substituir o provedor inteiro, descartado por enquanto

Trocar o provedor inteiro por modelo próprio (opção descartada por enquanto):
- **Hardware:** o gpt-oss-120b numa H100 cobriria os níveis `balanced`/`strong`, o gpt-oss-20b o `fast`, e o Qwen3-VL numa L40S a leitura visual.
- **Custo estimado:** US$ 45 a 65 por dia (12 h/dia, dias úteis), ou US$ 1.000 a 1.400 por mês. Os preços variam entre as páginas da RunPod: confirmar no painel.
- **Qualidade:** abaixo do GPT-5.6 e do Opus em raciocínio de várias etapas.
- **Opções maiores:** modelos abertos como GLM 5.2 e Kimi pedem de 4 a 8 H100.
- **Embeddings:** também teriam de ser locais, com os vetores refeitos.

## Proposta

Um modelo visual pequeno, numa GPU própria, faz **só** a leitura e a extração. O raciocínio continua no OpenAI ou no Claude, sobre texto já pseudonimizado.

### Fluxo

1. **PDF com texto digital:** extração direta, sem modelo.
2. **Imagem ou PDF escaneado:** o modelo visual local lê cada página.
3. **Saída estruturada:** JSON com o texto e os dados marcados, por exemplo:
   ```json
   {
     "text": "...",
     "entities": [
       { "type": "name", "role": "mae", "value": "..." },
       { "type": "cpf", "role": "titular", "value": "..." }
     ]
   }
   ```
   O modelo identifica os nomes. O código não depende de NER.
4. **Código** (`privacy/personal-data.ts`):
   - substitui as entidades pelos marcadores;
   - valida os números (dígito verificador de CPF e CNPJ, CEP com 8 dígitos);
   - aplica as regras da fase 1 ao texto restante;
   - usa a lista de nomes conhecidos do banco (clientes, leads, usuários) como rede de segurança.
5. Só esse texto, com marcadores, sobe para o provedor. A imagem nunca sai, e as tarjas visuais deixam de ser necessárias.

### Riscos e mitigação

| Risco | Mitigação |
| --- | --- |
| O modelo troca um dígito ou letra (CPF, número de processo) | Dígito verificador; na falha, conferir o trecho com Paddle/docTR |
| O modelo não marca um nome | Lista de nomes do banco; NER jurídico (LeNER-Br) como reforço opcional, na CPU |
| Lentidão em PDF longo | Roda no worker, em segundo plano, nunca na espera do chat |
| GPU indisponível | Cai no OCR do Paddle ou deixa o documento aguardando leitura; nunca envia a imagem crua ao provedor |

Se o modelo geral errar dígitos com frequência, a alternativa é usar um **especialista em documento**: dots.ocr ou PaddleOCR-VL lê com mais precisão. Os nomes passam então pela lista do banco e pelo NER.

## Modelos candidatos

| Modelo | Tamanho | Ponto forte | RX 7600 (8 GB, Vulkan) | RTX 4090 (24 GB, vLLM) |
| --- | --- | --- | --- | --- |
| Qwen3-VL 8B | 8B | Leitura com JSON de entidades; bom em português | Sim, Q4 (~5 GB), contexto curto | Sim |
| Qwen3-VL 4B | 4B | Igual ao 8B, mais rápido e menos preciso | Sim, com folga | Sim |
| Qwen2.5-VL 7B | 7B | Maduro em OCR | Sim, Q4 | Sim |
| Gemma 3 4B | 4B | Alternativa ao Qwen 4B | Sim | Sim |
| dots.ocr | 1,7B | Especialista: layout e tabelas | Difícil (sem GGUF confiável) | Sim |
| PaddleOCR-VL | 0,9B | Especialista; rápido em GPU | Difícil | Sim |
| olmOCR 2 / Nanonets-OCR2 | 7B / 3B | PDF para texto limpo | Talvez | Sim |

### Teste em casa (RX 7600)

- **Como rodar:** LM Studio ou llama.cpp com Vulkan, que expõem uma API compatível com a OpenAI.
- **Limite:** o Docker Desktop no Windows não repassa GPU AMD para os containers. O modelo roda no Windows, e o backend o chamaria por `host.docker.internal`.
- **Modelos:** os quatro primeiros da tabela. Os especialistas ficam para uma hora alugada de 4090.
- **Comparação:** os mesmos documentos para todos (RG, certidão, comprovante), observando:
  - tempo por página;
  - dígitos errados em CPF e RG;
  - nomes não marcados.
- **Saídas:** sempre mascaradas no log. Documentos reais nunca vão ao Git.

## Hospedagem: RTX 4090 só para esta função

Se um modelo pequeno der conta:
- **Custo:** cerca de US$ 0,35 a 0,70 por hora; preço de memória, confirmar no painel. Em 12 h/dia, 22 dias por mês, dá cerca de **US$ 8 por dia** ou **US$ 180 por mês** na Secure Cloud.
- **Concorrência:** o vLLM agrupa pedidos simultâneos (continuous batching). Vários documentos rodam juntos, mais lentos em paralelo, sem fila de um em um.
- **Horário:**
  - um agendamento liga e desliga a GPU no horário;
  - o modelo leva alguns minutos para carregar;
  - o modo serverless cobra por segundo, mas tem partida a frio.
- **Integração:**
  - provedor `local` no `ModelRouter`, com endpoint OpenAI-compatível;
  - nível próprio do fluxo de leitura, sem fixar o modelo no código (regra de modelos sem trava de provedor);
  - credencial do endpoint no Vault.

## Próximos passos

1. O usuário testa os modelos na RX 7600 com documentos reais, localmente.
2. Com o melhor resultado, alugar uma 4090 por algumas horas para medir com vLLM e testar os especialistas.
3. Decidir entre modelo geral e especialista mais código, e se a hospedagem compensa.
4. Só então implementar o provedor `local` e o fluxo acima. O fluxo atual fica como está até a decisão.

## Implementação inicial (09/12/2026)

- **Teste em casa (RX 7600, Ollama):** nenhum modelo chegou ao OCR atual (8 de 10 números). Qwen2.5-VL 7B achou 5, Gemma 3 4B achou 3 e inventou números; Qwen3-VL travou ou raciocinou até esgotar a resposta; a visão do Gemma 4 E2B não funciona nesta placa.
- **GPU alugada:** RunPod, pod `edict-vlm` com uma A40 (48 GB, US$ 0,59/h) e vLLM; modelos no volume global `edict-models` (100 GB grátis), contexto de 32 mil tokens e até 10 imagens por pedido. A chave do endpoint é o secret `RUNPOD_VLLM_KEY` no Vault. Ligar e parar o pod é manual, no painel.
- **Provedor `local`** (`agents/local-provider.ts`): API de chat do vLLM, com a saída guiada pelo mesmo esquema Zod dos fluxos e conferida de novo. PDFs viram imagens de página na própria máquina; imagens vão com no máximo 1600 px no lado maior. Texto e imagem vão sem marcadores: é o leitor de confiança, e o que ele devolve é pseudonimizado antes de chegar aos outros provedores.
- **Chave `LOCAL_DOCUMENTS`** (`settings.ts`): ligada, os fluxos de documento (leitura, transcrição e inspeção de qualidade) usam o modelo próprio. Com o pod parado, a leitura falha como provedor indisponível. Desligada, voltam ao provedor padrão. O modelo próprio não aparece no seletor de provedor do chat.
- **Primeira leitura pelo backend:** CIN em 11 s, transcrição completa e CPF correto.

### Tempo e laços (10/12/2026)

- **Limite de ~100 s:** é do proxy HTTP do RunPod (Cloudflare), não do Edict. Um pedido sem enviar nada por ~100 s volta como 524. O provedor passou a pedir a resposta em fluxo, então a conexão nunca fica parada.
- **Laço em tabelas:** o Qwen2.5-VL 7B repetia células vazias (`|  |  |`) até o limite de tokens. Uma penalidade de frequência de 0,1 resolve sem cortar texto (valores maiores cortavam). Se o laço aparecer mesmo assim, ele é cortado na hora e o pedido é repetido uma vez com penalidade de 0,4.
- **Medição (A40, 5 documentos de teste, imagens com até 1600 px):** ~30 tokens/s por pedido. Documento simples, de 9 a 15 s. Página densa (histórico), de 42 a 45 s. Os 5 um de cada vez, 119 s. Os 5 ao mesmo tempo, 42 s, ou 76 s quando a frente do histórico precisou da segunda tentativa. Pedidos simultâneos quase não perdem velocidade.
- **Próximos ganhos:** ler os anexos de um pedido em paralelo (hoje vão um por vez); modelo quantizado ou GPU mais rápida para subir os tokens/s.

### Leituras em paralelo (10/12/2026)

- `documents.parallelReadings` (4) limita as leituras simultâneas dentro de uma operação. Cada leitura que termina libera a vez para a próxima (`parallel.ts`).
- **Anexos do chat:** lidos até 4 ao mesmo tempo, em vez de um por vez.
- **Tratamento:** a inspeção passou a ser uma página por chamada, até 4 ao mesmo tempo, em vez de blocos de 8 páginas lidos um depois do outro. O agrupamento (frente e verso) continua esperando todas as páginas. Depois dele, montar, nomear e salvar é feito no código, e a leitura do contexto de cada documento salvo já rodava em segundo plano.
- **Medição:** os 5 documentos de teste num lote, tratados pelo modelo próprio em 16 s (inspeção em 12 s, agrupamento em 4 s), com a CIN frente e verso juntas num documento.
- **Próximo passo:** subir o limite para 8 e medir.

### Leitura e raciocínio separados, titular conferido (10/12/2026)

- **Divisão:** o modelo próprio faz só o que precisa da imagem: transcrição, inspeção de cada página (tipo, lado, problemas, rotação e titular) e leitura de blocos de PDF. O raciocínio sobre texto vai para o fluxo `documentAnalysis`, no provedor padrão, com os números como marcadores: o entendimento da transcrição (o que é, de quem é, parentesco com o cliente, pontos) e o agrupamento das páginas em documentos. No teste, o Qwen 7B não seguia a regra de titular e parentesco e separava frente e verso.
- **Titular no tratamento:** a inspeção lê o titular de cada página (nome e CPF/CNPJ, nunca filiação, emissor ou quem assina). Antes de salvar na pasta do cliente, cada documento é conferido: CPF legível igual ao do cliente, ou, sem CPF, ao menos uma página com o nome do cliente. Documento de outra pessoa fica retido com o motivo e o nome lido, e a Sophia pergunta se deve salvar assim mesmo (`acceptHeld`).
- **CPF e CNPJ com máscara completa ou logo após o rótulo** viram marcador mesmo com dígito inválido (registros de teste, erros de digitação).
- **Pendente:** reaproveitar a leitura do anexo no contexto do documento salvo (hoje ele é lido de novo, com o cliente em vista) e pseudonimizar nomes e endereços.
