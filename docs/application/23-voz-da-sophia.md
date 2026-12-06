# Voz da Sophia (ElevenLabs) — proposta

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
- **Só a frase de ativação:** a Sophia responde curto ("Oi, pode falar.") e fica ouvindo; com um pedido junto, o pedido vai sem a frase de ativação (acentos ignorados, como "Sofía").
- **Em todas as páginas:** a ativação escuta em qualquer página do app (não só no chat), e a conversa por voz continua ao navegar. Conferida com fala sintética: as 5 ativações dispararam e 5 frases parecidas ("o sofá", "a Sônia", "filosofia", "bom dia", uma frase comum) foram ignoradas.
- **Uso:** na primeira vez no Início, um modal pergunta se a Sophia pode ouvir a ativação; com "Permitir", ela fica sempre ligada neste computador (preferência local). O botão de alto-falante no compositor só silencia a ativação durante a sessão, como mutar uma chamada; com "Agora não", o mesmo botão liga depois. Ligada, a escuta roda enquanto o Início está visível e não há conversa por voz aberta. Ao ouvir uma frase da lista, abre a conversa por voz; os últimos 3 s de áudio são reenviados à transcrição, então um pedido dito no mesmo fôlego ("Ei Sophia, quais documentos o Israel tem?") é aproveitado, com a frase de ativação retirada do texto. "Ei Sophia" sozinho só abre a conversa.
- **Peso:** o modelo pequeno do Vosk usa cerca de 300 MB de memória em execução (segundo a documentação do Vosk) e pouco processador; não usa rede. O Windows mostra o indicador de microfone em uso.
- **Limitações:** o reconhecedor pequeno erra mais com ruído e sotaque; pode haver ativações falsas ou perdidas. A sensibilidade é ajustada com uso real.
