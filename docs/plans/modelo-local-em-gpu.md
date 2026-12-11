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

### Ligar e desligar o pod sozinho (10/12/2026)

- **Chave:** a API da RunPod (REST v2, `https://api.runpod.io/v2`; a v1 foi desativada em 15/11/2026) usa uma chave própria, com leitura e escrita de pods. Ela fica no secret `RUNPOD_API_KEY`, cadastrado em Configurações → Integrações. A `RUNPOD_VLLM_KEY` continua sendo só a do vLLM.
- **Horário:** dias úteis, das 8h às 20h (São Paulo). Às 7h55, o worker liga o pod (`gpu.opening`) para o modelo estar carregado no começo do dia.
- **Sob demanda:** quando uma leitura encontra o pod parado, ele é ligado. A espera (pod e modelo carregando) vai até 10 min, e a leitura é repetida uma vez. Pedidos ao mesmo tempo compartilham o mesmo início.
- **Desligamento pela própria RunPod (`stopAt`):** ao ligar e durante o uso, a parada é empurrada para o fim do horário ou para 30 min depois do último uso, o que vier depois. Assim o pod desliga mesmo com o Edict fora do ar, e nunca fica ligado a noite toda.
- **Sem a chave**, nada muda: a leitura falha como provedor indisponível, como antes.
- **Código:** `integrations/runpod.ts` (`RunPodControl`), usado pelo `LocalProvider`; as configurações ficam em `settings.integrations.local.pod`.
- **Script manual:** `scripts/gpu-pod.mjs`, com `status`, `start`, `stop`, `ready` e `set-args`.

### Segundo modelo no mesmo pod, para subtarefas de texto (10/12/2026, em teste)

- **Divisão da A40 (48 GB):** o Qwen2.5-VL 7B fica com ~22 GB. O gpt-oss-20b (MXFP4, ~14 GB mais o cache) entra na sobra, num segundo processo do vLLM, na porta 8001. Cada processo leva o próprio `--gpu-memory-utilization`, cerca de 0,47 e 0,45.
- **Servidores:** em `settings.integrations.local.servers`, cada modelo tem a sua porta, e a URL sai de `localModelUrl`.
- **Teste:** `scripts/bench-subtasks.mjs` roda as mesmas subtarefas, com dados fictícios, no gpt-oss-20b e nos níveis `fast` e `balanced` da OpenAI: extração, classificação, titular e parentesco, resumo e título. Ele compara tempo e acerto.
- **Decisão pendente:** depois do teste, decidir quais fluxos passam para o modelo de texto. Alternativa, se ele falhar nas regras: Qwen3-30B-A3B (AWQ), com o VL também em AWQ.

### Pendências para continuar (anotado em 10/12/2026)

1. **Criar a chave da API da RunPod** (usuário, em casa): no painel da RunPod, Settings → API Keys → Create API Key, com leitura e escrita (Read/Write).
   - Ela é diferente da `RUNPOD_VLLM_KEY`, que é a senha do vLLM definida no comando do pod (`--api-key`). Testada na API da RunPod, a `RUNPOD_VLLM_KEY` foi recusada (401).
2. **Cadastrar a chave no Edict:** em Configurações → Integrações, na integração RunPod, adicionar o secret `RUNPOD_API_KEY` ao lado da `RUNPOD_VLLM_KEY`.
3. **Com a chave cadastrada:**
   - conferir o pod com `node /app/gpu-pod.mjs status` (imagem, comando, portas);
   - acrescentar o gpt-oss-20b ao comando de início, com dois processos do vLLM e a porta 8001, usando `set-args`. Isso reinicia o pod;
   - rodar `ready` e depois `bench-subtasks.mjs`;
   - decidir quais fluxos passam para o modelo de texto.
4. **Até lá:** sem a chave, o pod continua sendo ligado e parado à mão no painel. A automação já está no código e só passa a agir quando a chave existir.

### Controle automático desligado (10/12/2026)

Decisão do usuário: o pod volta a ser ligado e desligado à mão até existir o painel de controle na aplicação. A chave `pod.automatic` (em `settings.ts`) fica `false`: o agendamento das 7h55 não liga o pod, a leitura com o pod parado falha como provedor indisponível e o uso não empurra o horário de parada. O código do controle automático continua pronto. Próximo passo: aba RunPod em Configurações, para ligar, desligar e ativar o automático (`controle-dos-pods.md`). Feito em 11/12/2026: a chave saiu de `settings.ts` e passou a ser `runpod.pods.automatic`, ligada pela aba.

### Pod novo na Suécia (11/12/2026)

- A máquina do pod `4aiuw7hmsygvcr` (A40, CA-MTL-1) ficou sem GPU livre. Foi criado o pod `twjzg3pfgy5413` (`edict-vlm-a40-se`): A40 48 GB, nuvem segura, EU-SE-1, US$ 0,59/h, com o mesmo volume global `edict-models` em `/workspace` (volume global não tem restrição de data center) e as mesmas variáveis (`HF_HOME`, `VLLM_API_KEY`). A RTX A6000 escolhida pelo usuário acabou entre a consulta e a criação.
- Os dois modelos no mesmo pod: o Qwen2.5-VL na porta 8000 (`--gpu-memory-utilization 0.47`) e, depois que ele responde, o gpt-oss-20b na 8001 (0.45, `--max-model-len 32768`). O comando de início é `bash -c` com os dois processos.
- No cadastro, o pod novo é o ativo de `runpod.pods`; o antigo ficou inativo no cadastro e não foi excluído no RunPod (decisão do usuário).
- Ainda em 11/12/2026, o cadastro do original foi reativado a pedido do usuário e os dois pods ficaram disponíveis para controle manual no Edict. O pod transitório `edict-vlm-migration` foi excluído a pedido do usuário, com o volume global preservado. O teste de partida do original foi recusado pela RunPod por falta de GPU livre no host.

### L40S no Texas (11/12/2026)

- O Edict lista o pod **Leitura de documentos (L40S Texas)** em Integrações → RunPod, com controle manual. O volume global `edict-models` é montado em `/workspace`.
- Na L40S, o snapshot do Qwen em `.huggingface/hub` apresentava arquivos vazios, apesar de o diretório `blobs` conter os pesos. O [inicializador da L40S](../../edict-backend/scripts/runpod/l40s-launch-v2.sh) reconstrói o snapshot em disco local a partir dos blobs com tamanhos verificados e guarda o GPT-OSS em arquivos regulares em `/workspace/edict-model-cache`. Os arquivos do inicializador e seu manifesto ficam em `/workspace/edict-runtime` no pod. Os dois processos mantêm 32 mil tokens de contexto, usam pré-leitura dos pesos e reservam 52% da GPU para o Qwen e 42% para o GPT-OSS. As APIs anunciam os mesmos nomes de modelo nas portas 8000 e 8001.
- Às 17h06 de Brasília, `GET /v1/models` retornou HTTP 200 e o identificador esperado em ambas as portas do pod L40S.
- Para conferir catálogo e estoque, a `RUNPOD_API_KEY` passou a ter Pods (leitura e escrita), Volumes (leitura e escrita), Templates, Billing, Catalog e Account (leitura). O saldo vem de `GET /v2/billing/balance`; a especificação completa fica em `https://api.runpod.io/v2/openapi.json`.

### Descoberta do modelo por capacidade

- Os fluxos visuais pedem a capacidade de visão. O backend consulta `/v1/models` nos pods ativos do cadastro, com a credencial do Vault, na porta definida para cada capacidade (8000 para visão, 8001 para texto). Cada porta deve anunciar um único modelo. O identificador retornado pelo servidor é usado na inferência e o modelo servido aparece no rastro.
- Se houver vários pods prontos, o backend prefere o que já selecionou no minuto corrente e usa a ordem do cadastro na próxima descoberta. Se o endpoint selecionado ficar indisponível, inclusive com HTTP 404 do proxy, a próxima tentativa consulta o cadastro e os endpoints novamente. Sem modelo disponível, a partida sob demanda só é tentada em pod marcado como automático.

### Perfis de inspeção visual

`DOCUMENT_INSPECTION_PROFILE`, em `edict-backend/src/settings.ts`, seleciona a estratégia da inspeção usada pelo tratamento. `single-4` é o padrão com quatro chamadas simultâneas de uma página. `single-8` e `single-12` aumentam a concorrência para oito e doze. `batch-2` e `batch-4` mantêm quatro chamadas simultâneas e enviam duas ou quatro páginas por chamada. Páginas ausentes ou com numeração duplicada são inspecionadas individualmente. Se a resposta contiver páginas de fora do lote, o Edict inspeciona as páginas do lote separadamente.

O script `edict-backend/scripts/bench-document-inspection.mjs` executa dentro da imagem do backend, com o script montado em `/app/bench-document-inspection.mjs` e o PDF montado para leitura. Recebe caminho do PDF, ID do pod autorizado, `48` ou `all` e, opcionalmente, os perfis a comparar. A amostra padrão usa os mesmos seis blocos de oito páginas para todos os perfis. O script mede tempo, chamadas por tamanho de lote, preenchimento e divergências de tipo, titular e rotação entre cada par de perfis. Quando a camada de texto contém um único valor rotulado como CPF/CNPJ na página, o script mede a concordância do valor retornado com essa referência. Essa evidência confere o número no texto. A titularidade e as demais classificações exigem validação própria. O benchmark mantém o resultado em memória e emite somente contagens e métricas.

Na L40S Texas com Qwen2.5-VL 7B, a mesma amostra de 48 páginas levou 64 s em `single-4`, 39 s em `single-8`, 67 s em `batch-2` e 79 s em `batch-4`. Os lotes de duas e quatro páginas precisaram de seis e oito chamadas individuais adicionais, respectivamente. Na comparação com `single-4`, os documentos de titular (CPF/CNPJ) divergiram em 4 páginas com `single-8`, 18 com `batch-2` e 25 com `batch-4`. A referência também veio do modelo, sem gabarito humano.

No PDF inteiro, a inspeção de 376 páginas levou 5 min 03 s em `single-8`, ante 8 min 35 s no teste anterior de `single-4`. A medição cobre a inspeção visual. Os experimentos rodaram em imagem isolada com o perfil padrão configurado como `single-4`.

### Comparação integral de chamadas individuais

As três rodadas processaram as mesmas 376 páginas na L40S Texas (Secure Cloud) com `Qwen/Qwen2.5-VL-7B-Instruct`. Cada perfil fez 376 chamadas, com uma página por chamada e imagens com até 1.600 px no lado maior. A execução foi sequencial, em um contêiner de diagnóstico com 2 CPUs e 2 GB de RAM, restrita à inspeção visual. Os tempos cobrem o processamento local e a inferência, com o modelo já disponível. Agrupamento, criação de contexto e gravação na pasta do cliente ficaram fora da medição.

| Perfil | Tempo | Páginas por minuto | CPF/CNPJ coincidente no texto | Ausente | Diferente |
| --- | --- | ---: | ---: | ---: | ---: |
| `single-4` | 8 min 23 s | 45 | 3 de 16 | 2 | 11 |
| `single-8` | 5 min 08 s | 73 | 4 de 16 | 1 | 11 |
| `single-12` | 4 min 08 s | 91 | 3 de 16 | 1 | 12 |

| Perfis comparados | Tipo | Rotação | Nome do titular | Documento do titular |
| --- | ---: | ---: | ---: | ---: |
| 4 e 8 | 6 | 3 | 11 | 25 |
| 4 e 12 | 8 | 4 | 14 | 24 |
| 8 e 12 | 8 | 1 | 7 | 18 |

As diferenças são contagens de páginas com respostas distintas. A coincidência de CPF/CNPJ é a comparação com o número rotulado na camada de texto de 16 páginas. O número pode pertencer a outra pessoa citada na página. As medições demonstram ganho de tempo e quantificam variação nas respostas. A avaliação da exatidão por campo precisa de gabarito de titularidade, tipo e rotação.

| Perfil | Tipo preenchido | Rotação definida | Nome do titular preenchido | CPF/CNPJ preenchido | Tokens de entrada | Tokens de saída |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `single-4` | 376 | 374 | 364 | 238 | 1.001.666 | 52.579 |
| `single-8` | 376 | 373 | 366 | 245 | 1.001.666 | 52.666 |
| `single-12` | 376 | 373 | 366 | 243 | 1.001.666 | 52.791 |

### Proposta de comparação com outros modelos (11/12/2026)

O primeiro candidato para visão e entendimento de texto é o **Qwen3.8-27B-FP8**, um modelo multimodal com pesos públicos e opção de desligar o raciocínio na chamada. O checkpoint oficial ocupa 30,9 GB em disco. A L40S tem 48 GB de VRAM, mas o processo visual atual recebe 52% do orçamento, cerca de 25 GB. Para medir o 27B, usar a GPU dedicada ao candidato em ambiente isolado e verificar a memória real de pesos, cache e execução sob concorrência. O tamanho em disco serve de referência para planejar o teste. [Ficha do modelo](https://huggingface.co/Qwen/Qwen3.8-27B-FP8) · [Arquivos do checkpoint](https://huggingface.co/Qwen/Qwen3.8-27B-FP8/tree/main) · [Especificações da L40S](https://www.nvidia.com/en-us/data-center/l40s/)

- **Qwen3.5-9B** como candidato mais leve. O checkpoint ocupa 19,3 GB em disco e o modelo aceita imagem e texto. Medir se consegue melhorar a leitura ou o raciocínio mantendo vazão próxima à do Qwen2.5-VL 7B. [Ficha do modelo](https://huggingface.co/Qwen/Qwen3.5-9B) · [Arquivos do checkpoint](https://huggingface.co/Qwen/Qwen3.5-9B/tree/main)
- **PaddleOCR-VL-1.8** como alternativa especializada para transcrição e estruturas como tabelas. Avaliar sua saída como evidência para um modelo de contexto, junto da camada de texto nativa quando disponível. A tarefa de decidir titular, agrupar páginas e produzir contexto continua sendo avaliada separadamente. [Ficha do modelo](https://huggingface.co/PaddlePaddle/PaddleOCR-VL-1.8)

Para a primeira comparação, manter uma página por chamada, `single-8`, a resolução do teste anterior e o mesmo schema de inspeção. Verificar primeiro, com dados fictícios, que o candidato no vLLM entrega JSON válido no contrato do Edict. Começar com o raciocínio desligado na etapa visual. Comparar em uma amostra anotada com páginas densas, páginas giradas e casos em que o CPF de um terceiro está visível. Medir acerto por campo, atribuição incorreta de titular, abstenções e tempo. Os candidatos que superarem o critério de qualidade seguem para as 376 páginas, com tempo total, falhas e memória medidos.

Para entendimento e geração de contexto, fornecer a mesma transcrição aos candidatos e ao fluxo atual `documentAnalysis`. Conferir se cada fato está sustentado pela página indicada, se o modelo distingue as pessoas citadas, se agrupa corretamente frente e verso e se preserva datas, divergências e incertezas. O mesmo modelo pode atender às duas etapas em chamadas separadas e avançar em apenas uma delas se os resultados justificarem. Esta seção registra a proposta. As medições concluídas deste checkpoint são as do Qwen2.5-VL 7B acima.

### Gabarito privado para a próxima comparação

Foi preparada uma referência local para o PDF de 376 páginas usado na medição. O índice cobre 30 blocos. A amostra anotada, descontadas as cópias, tem 116 páginas com pelo menos um critério validado, 111 rótulos de tipo, 49 rótulos de orientação e 29 referências escalares de CPF/CNPJ verificadas. Há 11 perguntas de contexto com respostas e páginas de evidência. A referência foi produzida com texto incorporado, conferência do PDF renderizado e OCR local complementar.

Medir separadamente transcrição do número, associação do número à pessoa e omissão. Páginas com vários participantes entram na avaliação de papéis quando a saída comportar essa estrutura. Excluir campos incertos, campos sem anotação e ocorrências duplicadas da taxa de exatidão. Medir a deduplicação à parte. O JSON e a leitura comentada ficam na pasta local ignorada `edict-backend/.cache/gabarito-pa/`. Os dados pessoais e os documentos de origem ficam fora do Git. Este registro documenta a referência preparada para os testes de modelos.

### Comparação de modelos na L40S (11/12/2026)

O benchmark dos candidatos usa 48 páginas do PDF real, uma página por chamada, até oito chamadas simultâneas e o contrato visual atual do Edict. Há 29 casos com CPF/CNPJ validado, 24 casos com orientação validada e cinco páginas sem titular individual avaliável. A tabela de titular exige que CPF/CNPJ e nome correspondam juntos. Tipos são comparados por igualdade normalizada do rótulo. A igualdade literal pode divergir de uma classificação semanticamente correta, portanto o número bruto de rótulos coincidentes fica fora da decisão principal. Uma resposta incompleta conta como falha do modelo naquela página, com continuidade das demais. O teste de contexto usa 27 trechos de páginas, um índice técnico de duplicatas e 11 perguntas de alternativas com citação. Mede compreensão guiada e a capacidade de citar as páginas de referência.

Os critérios e os dados reais ficam nos arquivos locais de referência. O script `edict-backend/scripts/bench-document-models.mjs` usa o PDF e o gabarito em montagens de leitura, valida o SHA-256 e exige o ID do pod autorizado. O script confirma Secure Cloud e autenticação no endpoint antes de iniciar a inferência. Registra contagens e tempos. Para visão, executa uma página fictícia para aquecer o caminho e verificar o schema antes de medir as páginas reais.

| Modelo visual | Tempo de 48 páginas | CPF/CNPJ | Nome e número juntos | Orientação |
| --- | ---: | ---: | ---: | ---: |
| Qwen2.5-VL-7B-Instruct | 41,63 s | 19/29 | 18/29 | 12/24 |
| Qwen3.8-27B-FP8 | 140,30 s | 28/29 | 27/29 | 22/24 |
| Qwen3.5-9B | 68,92 s | 5/29 | 5/29 | 14/24 |
| Gemma 4 12B IT | 71,99 s | 3/29 | 1/29 | 12/24 |
| Ministral 3 14B Instruct | 88,30 s | 7/29 | 5/29 | 12/24 |
| Qwen3.6-27B-FP8 | 145,08 s | 26/29 | 25/29 | 13/24 |

| Modelo de contexto | Tempo de inferência | Respostas corretas com citação |
| --- | ---: | ---: |
| gpt-oss-20b | 2,68 s | 11/11 |
| Qwen3.8-27B-FP8 | 21,22 s | 11/11 |
| Qwen3.5-9B | 10,65 s | 11/11 |
| Gemma 4 12B IT | 12,17 s | 11/11 |
| Ministral 3 14B Instruct | 8,00 s | 11/11 |
| Qwen3.6-27B-FP8 | 21,35 s | 11/11 |

O Qwen2.5-VL 7B, o Qwen3.8 27B e o Qwen3.5 9B emitiram um identificador em uma das cinco páginas marcadas como sem titular individual aplicável. O Gemma teve duas respostas visuais incompletas. O Qwen3.5 9B omitiu 23 dos 29 CPF/CNPJ e o Ministral omitiu 20. O Qwen3.6 27B omitiu três e acertou os outros 26. No teste fictício de subtarefas, o GPT-OSS confundiu o emissor com o titular de uma conta e indicou que o cliente era o titular de uma certidão do filho, apesar de extrair o nome do filho. A pontuação de contexto guiado e a extração livre medem trechos diferentes do fluxo.

Os candidatos foram separados do pod ativo em outra L40S Secure Cloud, no Texas, com vLLM `0.35.0` e desligamento programado. A versão `Qwen3.8-27B-FP8` (`c3a462c`) iniciou com contexto configurado para 16.384 tokens e até oito sequências. O vLLM informou cerca de 28,9 GiB de ocupação dos pesos e memória de execução fora do PyTorch, antes da reserva dos contextos. O endpoint exigiu credencial. O tempo de inicialização observado foi cerca de sete minutos. Os tempos da tabela são da inferência com o servidor disponível.

As demais revisões medidas foram `c202236` (Qwen3.5), `43c9d01` (Gemma), `d5c22c8` (Ministral) e `a56219b` (Qwen3.6). Os checkpoints são públicos. A transferência Xet no disco local do pod resolveu o primeiro carregamento do Qwen3.5, que ficou parado no download pelo método anterior. Cada candidato rodou sozinho na GPU. [Arquivos do Qwen3.5](https://huggingface.co/Qwen/Qwen3.5-9B/tree/main) · [Arquivos do Gemma](https://huggingface.co/google/gemma-4-12B-it/tree/main) · [Arquivos do Ministral](https://huggingface.co/mistralai/Ministral-3-14B-Instruct-2512/tree/main) · [Arquivos do Qwen3.6](https://huggingface.co/Qwen/Qwen3.6-27B-FP8/tree/main)

Como as 11 questões guiadas empataram, foi acrescentada a etapa `context-open`, com 12 perguntas factuais sem alternativas. No GPT-OSS-20B, a primeira resposta não pôde ser analisada como JSON. Repetida a chamada com limite de 4.000 tokens de saída, o modelo respondeu em 19,09 s, com 9 respostas certas e 5 que também citaram uma página de referência. A comparação aberta do Qwen3.8 ficou pendente.

O Nemotron Nano 12B v2 VL FP8 (`e9550fd`) encerrou durante a inicialização e ficou sem endpoint disponível. A tentativa de iniciar o pod com a revisão BF16 (`ca9543b`) foi recusada pela RunPod com HTTP 402 por saldo insuficiente. O mesmo bloqueio impediu a rodada integral do Qwen3.8, que ficou validado na amostra de 48 páginas. [Checkpoint FP8](https://huggingface.co/nvidia/NVIDIA-Nemotron-Nano-12B-v2-VL-FP8) · [Checkpoint BF16](https://huggingface.co/nvidia/NVIDIA-Nemotron-Nano-12B-v2-VL-BF16)

Para repetir o teste, montar o script em `/app/bench-document-models.mjs` e disponibilizar o PDF e o diretório com os trechos de OCR. Montar `benchmark-context.json` no mesmo diretório do gabarito JSON. O arquivo de contexto e os dez trechos de OCR ficam em pastas privadas ignoradas do Git. A linha de argumentos é `<pod-autorizado> <vision|vision-full|context|context-open> <pdf> <gabarito.json> <diretório-de-OCR> <porta>`. Os perfis foram medidos em sequência. A convivência dos novos modelos com o GPT-OSS na mesma GPU não fez parte das medições. O pod temporário foi removido ao encerrar o teste.
