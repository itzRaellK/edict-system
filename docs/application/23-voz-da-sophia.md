# Voz da Sophia (ElevenLabs) — proposta

Na revisão visual de 08/12/2026, a esfera compacta substituiu o cubo no canto inferior direito. A cor acompanha captura de voz, progresso confirmado do pedido em primeiro plano e reprodução de áudio. A oscilação usa o volume local do microfone ou da fala da Sophia. Movimento reduzido preserva a indicação de cor. [Estados da esfera](16-runtime-catalogo-e-feedback.md#esfera-neural-como-representação-da-sophia).

Data: 06/12/2026. Estado: **fase 1 implementada (conversa por voz com botão, pipeline próprio); palavra de ativação e interrupção ainda propostas.** Decisão do usuário: pipeline próprio agora; o agente da ElevenLabs (com a Sophia como ferramenta do cliente) fica para teste posterior.

## Objetivo

Conversar com a Sophia por voz no desktop, em tempo real, inclusive chamando-a por uma palavra de ativação ("Ei Sophia", "Oi Sophia", "Sophia"), com o cubo pequeno no canto direito reagindo ao estado (ouvindo, pensando, falando). Cada conversa por voz é uma **nova conversa de texto**: o que a pessoa fala é transcrito como mensagem, a resposta fica escrita no histórico e também é falada.

## Arquitetura proposta (pipeline próprio)

```
microfone (renderer, echoCancellation) ──► palavra de ativação LOCAL (nada sai do computador)
        │ ativada
        ▼
Scribe v2 Realtime (ElevenLabs, WebSocket, ~150 ms, commit por VAD) ──► texto da fala
        │
        ▼
Sophia (backend atual: mesma persona, ferramentas, histórico e autorização) ──► resposta em texto
        │
        ▼
TTS ElevenLabs em streaming (Flash v2.5, ~75–100 ms) com a voz escolhida ──► áudio tocado no desktop
```

- **Por que pipeline próprio e não o "ElevenLabs Agent":** o agente da ElevenLabs teria o próprio LLM ou chamaria o nosso como "custom LLM", contornando o registro de execuções, ferramentas (pasta do cliente, preparo de documentos), memórias e audit. Com o pipeline, a voz é só entrada e saída da Sophia que já existe.
- **Chave:** `ELEVENLABS_KEY` no Vault (integração ElevenLabs). Nunca vai ao renderer: o backend emite um **token de uso único** para o WebSocket de transcrição e faz o TTS (ou também entrega token de uso único), conforme a recomendação da própria ElevenLabs.
- **Palavra de ativação local:** áudio contínuo não é enviado à nuvem (custo e privacidade). Candidatos: openWakeWord via onnxruntime-web (código aberto; modelo "Ei Sophia" treinado por nós, inclusive com amostras sintéticas das vozes da ElevenLabs) ou Porcupine (Picovoice; palavra personalizada pronta, mas uso comercial é pago). Licenças a confirmar antes da escolha.
- **Permissão de microfone:** hoje o Electron nega todas as permissões; liberar só `media` (áudio) para a própria origem do app, com o consentimento do Windows/da pessoa e indicador visível de microfone ativo.

## Interface

- Botão "Conversar por voz" no chat; ao iniciar, abre uma nova conversa e mostra o **cubo pequeno no canto direito** (sem desfoque, sem véu), com um **brilho suave atrás** na cor do estado: ouvindo, pensando, falando, erro (cores do CubeMotion já existentes). Movimento reduzido respeitado.
- O texto transcrito e a resposta aparecem na conversa como mensagens comuns.
- Encerrar por botão, por "tchau/encerrar" ou por silêncio prolongado.

## Vozes candidatas (amostras geradas em 06/12/2026)

| Nome | Voice ID | Flash v2.5 (tempo real) | Multilingual v2 |
| --- | --- | --- | --- |
| Mayla | NS7yU4WmAouJsg84X3Mg | gerada | gerada |
| Roberta | ohZOfA9iwlZ5nOsoY7LB | gerada | gerada |
| Marianne | PZMcMFpToj1IIYF0QDwX | gerada | gerada |
| Carla | x8FWrDHAK5xiFTJLpnHq | gerada | gerada |

IDs de voz não são segredos; a voz escolhida fica em `edict-backend/src/settings.ts`.

## Fases

1. **Conversa por voz com botão** (sem palavra de ativação): transcrição em tempo real, resposta da Sophia, fala em streaming, cubo no canto com estados.
2. **Palavra de ativação** local, com o microfone aberto enquanto o app estiver ativo e a pessoa permitir.
3. **Interromper a fala** (a pessoa fala por cima e a Sophia para), respostas mais curtas no modo voz e ajustes de latência.

## Custos (a confirmar na página de preços)

Transcrição em tempo real cobrada por tempo de áudio enviado (só depois da ativação); fala cobrada por caracteres (Flash/Turbo consomem menos créditos que Multilingual/v3).

## Fontes

- [Scribe v2 Realtime](https://elevenlabs.io/realtime-speech-to-text) · [Scribe v2 Realtime nos Agents](https://elevenlabs.io/blog/scribe-v2-realtime-in-elevenlabs-agents)
- [Otimização de latência do TTS](https://elevenlabs.io/docs/pt/best-practices/latency-optimization) · [Modelos](https://elevenlabs.io/docs/pt/overview/models) · [Preços da API](https://elevenlabs.io/pt/pricing/api)
- [Custom LLM nos Agents](https://elevenlabs.io/docs/eleven-agents/customization/llm/custom-llm.md) · [WebSockets dos Agents](https://elevenlabs.io/docs/agents-platform/libraries/web-sockets)
- [Porcupine Web](https://picovoice.ai/docs/quick-start/porcupine-web/) · [openWakeWord no navegador](https://www.pkgstats.com/pkg:openwakeword-wasm-browser) · [Howl](https://arxiv.org/abs/2008.09606)

## Fase 1 implementada (06/12/2026)

- **Backend:** `edict-backend/src/voice.ts` e rotas `POST /v1/voice/transcription-token` (token de uso único `realtime_scribe`, sessão de até 900 s) e `POST /v1/voice/speech` (MP3 em fluxo, até 2.500 caracteres por parte, voz do catálogo). Configuração em `settings.ts` (`voice`): Scribe `scribe_v2_realtime`, fala `eleven_multilingual_v2` (entonação mais natural que o Flash) com `speechSettings` (estabilidade 0,55, semelhança 0,75, sem estilo, reforço de voz; estilo e estabilidade baixa faziam a voz tropeçar), cada trecho enviado com o anterior e o seguinte (`previous_text`/`next_text`) para a entonação continuar entre trechos, português, voz padrão **Roberta** desde 06/12/2026 (Mayla, Marianne e Carla no catálogo; a Mayla foi testada e não agradou). A chave `ELEVENLABS_KEY` é lida do Vault só no backend.
- **Processo principal:** `electron/voice.cts` abre o WebSocket da transcrição com o token (VAD, 1,2 s de silêncio encerra a frase), repassa à página só eventos de texto (`partial`, `committed`, códigos de erro) e busca o áudio da fala no backend. Permissão do Electron liberada apenas para microfone (áudio, sem câmera) na página do próprio app.
- **Página:** botão de microfone no compositor do chat. Cada conversa por voz usa uma conversa nova (ou a vazia na tela); a frase transcrita é enviada como mensagem comum e a resposta fica escrita e é falada em partes (a próxima é pedida enquanto a atual toca). Enquanto a Sophia pensa ou fala, o áudio do microfone não é enviado (sem eco; interromper fica para a fase 3).
- **Cubo:** `VoiceCube` do tamanho de um ícone da barra lateral (`--sidebar-width`), desenhado no corpo do documento (presente em todas as páginas enquanto a conversa por voz durar), no canto inferior direito, com brilho discreto, sem desfoque e sem texto: o estado aparece só no movimento do cubo e no brilho atrás dele (ouvindo: acento; pensando: acento com verde; falando: verde), anunciado só para leitores de tela. Um clique encerra a conversa.
- **Modo voz na Sophia:** as mensagens da conversa por voz vão com `purpose:'voice'`; o backend acrescenta à persona uma instrução de fala (uma a três frases curtas, sem listas, títulos, símbolos ou links, números e datas como se fala).

## Fase 2: ativação por voz local (06/12/2026)

- **Motor:** Vosk (código aberto, Apache 2.0) com o modelo pequeno em português (`vosk-model-small-pt-0.3`, cerca de 32 MB), rodando no próprio computador via `vosk-browser` (WebAssembly em segundo plano). Nada da escuta de ativação sai da máquina e não há custo.
- **Isolamento:** o código gerado do Vosk usa `eval`. Para não enfraquecer a página principal, o reconhecedor roda numa **janela oculta isolada** (`edict-desktop-app/wake/wake.html` e `wake.js`, aberta por `electron/wake.cts`), a única com `'unsafe-eval'`/`'wasm-unsafe-eval'` na política de segurança. Ela não tem sessão, dados nem a ponte do app: recebe o modelo e as frases e só devolve "ouvi" com os últimos 3 s de áudio, ou um código de erro. A página principal mantém a política estrita.
- **Lista de frases** em `edict-desktop-app/shared/voice.ts` (`WAKE_PHRASES`): Sophia, Ei Sophia, Oi Sophia, Olá Sophia, Ô Sophia, E aí Sophia. O reconhecimento é limitado a essa lista (gramática), então acrescentar uma frase é só editar a lista, sem treinar modelo. O modelo grafa o nome como "sofia".
- **Modelo:** baixado pelo próprio Edict na primeira vez que a ativação é ligada (`electron/wake-model.cts`), para `edict-desktop-app/.cache/voice/` (fora do Git), conferido por SHA-256; o progresso aparece no painel de movimentações. Sem internet nessa primeira vez, a ativação avisa e fica desligada. O processo principal entrega os bytes à janela isolada.
- **Regra de ativação:** só resultados finais (os parciais transformavam frases comuns em "sofia"); o nome precisa ter confiança de pelo menos 0,90 e estar no início do que foi dito — sozinho, depois de uma palavra de ativação ("oi", "olá"...) ou de um trecho não reconhecido de até 0,35 s ("ei" não está no vocabulário do modelo). No modo de desenvolvimento, o que o reconhecedor ouviu ao redor do nome (só palavras da lista ou `[unk]`) vai para `.cache/voice/wake-debug.log`, para afinar a regra com voz real.
- **Resposta rápida ao nome:** um som curto ("plim", cue `wake`) toca assim que o Vosk ouve o nome, antes de qualquer conexão. Enquanto a ativação escuta, o processo principal mantém um token de transcrição pronto (válido 15 minutos, renovado a cada 12) e o microfone liga junto com a conexão. As respostas curtas ("Oi, pode falar.", "Tô aqui, pode dizer."...) são geradas uma vez por sessão e tocadas do computador logo que a conversa abre, sem pausar a escuta, então um pedido dito junto com o nome não se perde; esse pedido vai sem a frase de ativação (acentos ignorados, como "Sofía"). Estimativa: plim em menos de 1 s depois de terminar de falar o nome; "pode falar" em cerca de 1,5 a 2 s.
- **Em todas as páginas:** a ativação escuta em qualquer página do app (não só no chat), e a conversa por voz continua ao navegar. Conferida com fala sintética: as 5 ativações dispararam e 5 frases parecidas ("o sofá", "a Sônia", "filosofia", "bom dia", uma frase comum) foram ignoradas.
- **Uso:** na primeira vez no Início, um modal pergunta se a Sophia pode ouvir a ativação; com "Permitir", ela fica sempre ligada neste computador (preferência local). O botão de alto-falante no compositor só silencia a ativação durante a sessão, como mutar uma chamada; com "Agora não", o mesmo botão liga depois. Ligada, a escuta roda enquanto o Início está visível e não há conversa por voz aberta. Ao ouvir uma frase da lista, abre a conversa por voz; os últimos 3 s de áudio são reenviados à transcrição, então um pedido dito no mesmo fôlego ("Ei Sophia, quais documentos o Teodoro tem?") é aproveitado, com a frase de ativação retirada do texto. "Ei Sophia" sozinho só abre a conversa.
- **Peso:** o modelo pequeno do Vosk usa cerca de 300 MB de memória em execução (segundo a documentação do Vosk) e pouco processador; não usa rede. O Windows mostra o indicador de microfone em uso.
- **Microfone indisponível:** se o Windows não oferecer uma entrada de áudio, o Edict avisa que nenhum microfone foi encontrado e libera o reconhecedor. Depois de conectar um microfone, a pessoa pode tentar novamente pelo botão do compositor.
- **Limitações:** o reconhecedor pequeno erra mais com ruído e sotaque; pode haver ativações falsas ou perdidas. A sensibilidade é ajustada com uso real.

## Conversa temporária e documentos (06/12/2026)

- **Temporária:** a conversa por voz não entra na lista do chat. Ela existe no servidor só enquanto dura (para a Sophia ter o contexto do que já foi dito) e é excluída definitivamente ao encerrar, com as mensagens. O identificador fica guardado localmente até a exclusão; se o app fechar no meio, ou se a exclusão for recusada por uma resposta ainda em andamento, ela é excluída na próxima abertura.
- **Mesmas capacidades do chat:** as falas vão pelo mesmo caminho das mensagens escritas (`purpose:'voice'` muda só o jeito de responder), então a Sophia consulta cadastro, equipe, lideranças, pasta do cliente e documentos.
- **Documentos na tela:** documentos que ela trouxer da pasta do cliente (`retrievedDocuments`) abrem no visualizador global (`FileViewer` no `Modal`), sobre qualquer página, com pré-visualização e download da pasta do cliente; ela diz em uma frase o que abriu.
- **Frases curtas guardadas:** "Oi! Pode falar.", "Oi, tô te ouvindo.", "Sim? Pode falar.", "Oi! Diga.", geradas uma vez por sessão com o modelo mais expressivo (`eleven_v3`, opção `expressive`), já que o tempo de geração não importa para elas.

## Frases de espera, voz das respostas e nome aproximado (06/12/2026)

- **Frases de espera:** logo após o pedido, a Sophia diz uma frase curta enquanto trabalha. Pedidos sobre documentos usam "Um segundo, vou olhar os documentos.", "Só um instante, vou procurar na pasta.", "Deixa eu achar aqui, um segundo." ou "Um segundo, já vou trazer."; os demais, "Um segundo, vou conferir.", "Só um instante, já te digo.", "Deixa eu ver aqui, um segundo." ou "Conferindo aqui, só um instante.". Como as saudações, são geradas uma vez por sessão com o Eleven v3 e tocadas do computador. A resposta só começa depois que a frase termina.
- **Voz das respostas:** as respostas faladas (até 1500 caracteres) vão inteiras ao Eleven v3, sem divisão em partes, para a entonação não recomeçar a cada frase. A latência maior fica coberta pela frase de espera. Acima do limite, ou se o v3 falhar, usa o Multilingual v2 em partes.
- **Nome aproximado:** sem cliente com o nome exato (fala transcrita errada ou digitação), o backend busca cada palavra e suas três primeiras letras e ordena por semelhança. Até cinco nomes parecidos voltam para a Sophia perguntar se é um deles, sem dizer que o cliente não existe. Não houve mudança no banco.

## Desempenho e voz Marianne (06/12/2026)

- **Documento único:** quando `client_folder_find` acha um único documento com o termo inteiro, ele já aparece para a pessoa: para download no chat ou na tela, por voz. A Sophia responde sem abri-lo, uma chamada de modelo a menos. `client_folder_open` fica para quando o conteúdo é necessário.
- **Medição:** o worker registra `provider.completed` (modelo, ms, tokens) e `specialist.completed` (ferramenta, ms), sem conteúdo, para medir os pedidos lentos antes de trocar modelos.
- **Voz:** a voz padrão passou de Roberta para Marianne (`defaultVoice`), no Eleven v3.

## Despedida e documentos à vista (06/12/2026)

- **Despedida:** quando a fala é só despedida ou agradecimento ("tchau", "ok, obrigado", "valeu, até mais", "era só isso"), a conversa por voz se encerra depois de uma frase curta, sem chamar o modelo. Agradecimentos usam "Por nada! Até mais." e "Imagina! Até logo."; despedidas usam "Tchau! Até mais." e "Até logo!". Um agradecimento seguido de pedido ("obrigado, agora me mostra o RG") continua a conversa. As frases ficam guardadas, como as outras. Regra em `farewellKind` (`shared/voice.ts`).
- **Documentos:** ao mostrar um documento, a Sophia diz só que ele está ali para a pessoa ver, sem falar em baixar ou download, no chat e por voz.

## Envio de documentos por voz (06/12/2026)

- Por voz não há botão de anexo. Quando a pessoa quer enviar, tratar ou guardar documentos e ainda não os enviou, a decisão da Sophia marca `requestFiles`, campo que só existe no esquema do modo voz. A resposta leva `reply.requestFiles` e o app abre a janela "Enviar documentos" (`VoiceFiles`, `Modal` compacto). A intenção vem do contexto, sem lista de gatilhos.
- Na janela, a pessoa arrasta os arquivos ou clica para abrir o seletor do Windows. Valem o mesmo catálogo e os limites do chat: até 20 por vez, tipos de `CLIENT_FILE_EXTENSIONS`, até 2 GB. Os arquivos sobem como anexos da conversa por voz e vão à Sophia no pedido seguinte, sem texto, com a frase de espera de documentos. Daí em diante, seguem o mesmo fluxo do chat escrito: tratar ou guardar na pasta do cliente.
- O painel de movimentações acompanha cada envio com o rótulo "Conversa por voz". Com o painel aberto, o cubo da voz sobe acima dele (`useMovementsOffset`, compartilhado com o toaster), e os avisos ficam acima do cubo (`--voice-cube-space`).

### Ajustes após o primeiro teste (06/12/2026)

- **Andamento falado:** enquanto a resposta é feita, a voz acompanha o `progress.stage` real da execução. Ela fala uma frase guardada quando a etapa muda: lendo (`reading_document`), tratando (`checking_document`) e organizando (`consolidating`). Depois de 20 s sem fala, diz que continua trabalhando. Há no mínimo 6 s entre frases, e nenhuma toca sobre outra.
- **Frase de espera:** pedidos de enviar, tratar ou guardar arquivos usam as frases gerais ("Um segundo, vou conferir"). As frases de procurar na pasta ficam só para pedidos de ver ou trazer documentos.
- **Lista de conversas:** as conversas temporárias da voz não entram na lista do chat. Uma conversa excluída enquanto o app carregava sai da lista sem aviso de erro.
- **Janela:** "Enviar documentos" usa o tamanho `fields`.

### Qualidade estável e ordem fala → janela (06/12/2026)

- **Causa da qualidade irregular:** o aquecimento pedia cerca de 24 frases ao mesmo tempo. A ElevenLabs recusou parte delas por limite de pedidos simultâneos, e a resposta caía no Multilingual v2, alternando o modelo no meio da conversa.
- **Correção:**
  - Um único modelo, o Eleven v3, sem troca para o v2.
  - A recusa é repetida até 3 vezes, com pausa.
  - O aquecimento gera uma frase por vez.
  - As frases fixas (`keep`) ficam em `.cache/voice/phrases`, pelo SHA-256 da versão e do texto, e soam iguais em toda sessão. Trocar voz ou modelo exige mudar `KEPT_VERSION` em `electron/voice.cts`.
  - O backend registra só o status das falhas (`voice.speech_failed`).
- **Ordem:** quando a Sophia pede arquivos, primeiro ela fala; a janela "Enviar documentos" só abre quando ela termina. Na fala, ela diz que vai abrir a janela e, se faltar, pede o nome ou o CPF do cliente e pergunta se é para tratar ou só guardar.

### Chamado mal transcrito e saudação imediata (07/12/2026)

- **Diagnóstico:** o "Sofia" dos 3 s de áudio de antes da ativação foi transcrito como "Sofie.". Só "sofia" e "sophia" eram reconhecidos como nome, então a palavra virou pedido, e a Sophia disse "vou conferir". Não havia eco: o microfone fica desligado durante a saudação.
- **Nome:** as variações da transcrição ("Sofie", "Sophie", "Sofi", "Sophi", "Sofya", "Zofia", "Zophia", "Sufia", "Soffia") contam como o nome em `withoutWakePhrase`, em `afterWakePhrase` e na despedida.
- **Falas soltas:** logo após o chamado, uma transcrição sem o nome e com até duas palavras é ignorada, e o nome sozinho também. A Sophia continua esperando o pedido.
- **Saudação imediata:** "pode falar" toca assim que a ativação acontece. A conversa temporária é criada em paralelo, e só o primeiro pedido espera por ela.

## Fluxo universal da voz: Entender → Resolver → Executar → Concluir (07/12/2026)

- **Regra para qualquer pedido por voz:** a Sophia entende o pedido e resolve o que falta antes de agir, com uma pergunta curta por vez. Cliente dito pelo nome é localizado e o nome completo é confirmado. Ela só executa com tudo confirmado e conclui dizendo o resultado real. Está no `VOICE_MODE` de `flows.ts`.
- **Envio de arquivos:** `requestFiles` deixou de ser um sinal solto. Agora é `{client, action:'treat'|'store'}` e só vem preenchido com cliente e ação já confirmados; sem eles vem `null`, e a janela não abre. A janela mostra o cliente e a ação. Os arquivos seguem com a intenção explícita: "Enviei os N arquivos pela janela para tratar e guardar na pasta do cliente X, como combinamos". A Sophia executa direto, sem perguntar de novo.
- **Envio direto:** a ação `store` entrega o lote original pelo mesmo salvamento na pasta do cliente. A Sophia usa o nome do arquivo para identificá-lo quando não há leitura anterior. A leitura para gerar contexto pode ser solicitada depois, na consulta ao documento salvo.
- **Frases por etapa:** depois que todos os anexos chegaram, a Sophia diz "Recebi os arquivos, vou tratar agora." ou "…vou guardar na pasta.". Ao acionar o salvamento, ela pode avisar que está guardando os arquivos na pasta do cliente.
- **Conexão:** enquanto ela pensa ou fala, vai silêncio para a transcrição em vez de nada, e a conexão não fecha por inatividade. Queda ou limite de tempo reconecta sem encerrar a conversa: até 3 tentativas seguidas, e uma transcrição zera a contagem. Só erros de autorização ou cota encerram a voz.
- **Ainda proposta:** falar durante o processamento, junto com interromper a fala.

## Pedidos em paralelo (07/12/2026)

A conversa por voz continua enquanto a Sophia trabalha. Desenho e limites em [pedidos em paralelo](24-pedidos-em-paralelo.md).
- **Primeiro plano:** até 8 s, com frase de espera e narração das etapas. Depois ela diz "Vou continuando aqui. Pode falar se precisar de mais alguma coisa." e volta a ouvir. Arquivos vão para o segundo plano logo após "Recebi os arquivos…".
- **Respostas tardias:** fila de fala. Só tocam com ela ouvindo e 1,5 s sem fala da pessoa, e nunca se sobrepõem.
- **Cubo:** com pedidos em segundo plano, o brilho muda e pulsa mais devagar, e o tooltip diz quantos pedidos estão em andamento.
- **Encerrar:** pedidos em andamento terminam, o resultado aparece no toaster e a conversa temporária é excluída depois.
- **Interromper (07/12/2026):** o microfone fica aberto enquanto ela fala. O que não for eco da própria fala (`isEcho`) a interrompe, e "para" ou "espera" só a calam. Detalhes no documento 24.

## Revisão geral de 08/12/2026: voz estável e falas por escopo

- **Modelo de voz:** o Eleven v3 variava muito de uma geração para outra (volume, entonação, pronúncia), sobretudo em frases curtas. Era essa a qualidade alternando e "estourando". Voltamos ao Multilingual v2 para tudo (respostas e frases), com `seed` fixo (`settings.voice.seed`), e as frases guardadas foram regeneradas (`KEPT_VERSION`). Na reprodução, cada trecho é levado a um mesmo pico e passa por um compressor suave, para não estourar.
- **Falas por escopo** (`shared/voice-scopes.ts`, catálogo único para todas as funcionalidades): cada escopo é um momento real do trabalho, com 5 frases que só servem a ele, escolhidas ao acaso. São eles: chamado, entendendo, cadastro da equipe, procurando na pasta, abrindo documento, lendo arquivos, arquivos recebidos (tratar/guardar), tratando, organizando, guardando na pasta, memórias, procedimentos do escritório, histórico da conversa, esperando outro pedido, cancelando, agradecimento e despedida.
  - O escopo vem do que o backend informa que está rodando: `progress.activity` com o id da capacidade, ou a etapa de uma tarefa longa. Nunca vem de palavras do pedido nem de cronômetro. Sem escopo conhecido, ela fica em silêncio.
  - Cada escopo é falado uma vez por pedido.
  - Uma funcionalidade nova só acrescenta sua capacidade em `ACTIVITY`.
- **Segundo plano:** quando começa um escopo longo (ler, tratar, organizar, guardar), ela diz a frase e volta a ouvir. As etapas seguintes daquela tarefa são faladas nos momentos de silêncio, só a mais recente. A resposta final vem antes e descarta a etapa que ficou para trás.
- **Silêncio da pessoa:** só conta como fala uma transcrição com duas ou mais palavras. Ruído não segura mais as respostas. Interromper exige três palavras ou um "para".
- **Sem repetir ações:** regra da persona. Ação já concluída na conversa não é refeita sem pedido explícito, e "o que aconteceu?" é respondido pelo histórico.
- **Leitura única:** com arquivos enviados para tratar (`documentAction:'treat'`), PDFs e imagens não passam pela leitura do anexo, só pela do tratamento.

### Despedida pelo contexto (08/12/2026)

- Quem entende a despedida é o modelo, pelo contexto: no modo voz, a decisão tem `endConversation`, e a conversa termina depois da fala dela. A lista local (`farewellKind`) continua só como atalho rápido para despedidas claras.
- Na despedida, a frase dela entra no filtro de eco e o que é ouvido depois é ignorado, para o próprio "tchau" não cortar o encerramento.
- Falas curtas da pessoa (até três palavras, sem arquivos) não recebem o "um segundo" neutro antes da resposta.

### Sons e entrada suave (08/12/2026)

- A conversa por voz abre com o som `wake`, tanto pelo nome quanto pelo botão do microfone, e fecha com `voiceEnd`, a mesma subida tocada de volta, mais suave.
- A esfera (`VoiceOrb`) entra crescendo de uma esfera menor e transparente e, ao encerrar, encolhe e some (`data-closing`) antes de sair da página. Com movimento reduzido, a troca é imediata.

## Confirmar propostas por voz

A Sophia prepara a alteração no contrato de Registros do sistema e abre o cartão com os dados da proposta. Depois da apresentação falada, diga **“confirmo a proposta”** ou **“descarto a proposta”**, ou use os botões. A confirmação respeita os itens retirados do lote. A fala decide somente o cartão aberto, pelo identificador da conversa e do pedido. O backend usa o mesmo executor da confirmação escrita e a Sophia fala o resultado devolvido. Fechar o cartão com uma proposta pendente a descarta.
