import { AsyncLocalStorage } from 'node:async_hooks';
import { fileURLToPath } from 'node:url';

/**
 * Models without lock-in. Flows ask for a tier (fast, balanced, strong); MODEL_PROVIDER says which provider serves the
 * tiers. Switching every flow to another provider is changing MODEL_PROVIDER; a single flow can name its own provider in
 * FLOW_MODELS. A new provider is a block in PROVIDER_MODELS plus its class in agents/.
 */
export type ModelProviderName = 'openai' | 'anthropic' | 'local';
export type ModelTier = 'fast' | 'balanced' | 'strong';
export const PROVIDER_MODELS = {
  openai: { fast: 'gpt-5.6-luna', balanced: 'gpt-5.6-sol', strong: 'gpt-5.6-terra' },
  anthropic: { fast: 'claude-haiku-5-5', balanced: 'claude-sonnet-5-5', strong: 'claude-opus-5-5' },
} as const satisfies Record<Exclude<ModelProviderName,'local'>, Record<ModelTier, string>>;
/**
 * Official price of each model, in USD per million tokens, from each provider's pricing page (checked on 22/12/2026:
 * developers.openai.com/api/docs/pricing, short context up to 272K; platform.claude.com pricing). The worker copies the
 * list to ai.prices when it starts and every call is costed by the price in force when it ran. A new price is a new entry
 * with its own validFrom; keep the old one, so past calls keep theirs. Claude Haiku 5.5 is priced for prompts up to 100K
 * input tokens (5x above that). The own model (local) has no price per token: its cost is the GPU time, in runpod.
 */
export const MODEL_PRICES: readonly {provider: Exclude<ModelProviderName,'local'>; model: string; input: number; cachedInput: number | null; output: number; validFrom: string}[] = [
  { provider: 'openai', model: 'gpt-5.6-luna', input: 0.20, cachedInput: 0.02, output: 1.20, validFrom: '2026-12-01T00:00:00-03:00' },
  { provider: 'openai', model: 'gpt-5.6-sol', input: 5.00, cachedInput: 0.50, output: 30.00, validFrom: '2026-12-01T00:00:00-03:00' },
  { provider: 'openai', model: 'gpt-5.6-terra', input: 2.00, cachedInput: 0.20, output: 12.00, validFrom: '2026-12-01T00:00:00-03:00' },
  { provider: 'openai', model: 'text-embedding-3-small', input: 0.02, cachedInput: null, output: 0, validFrom: '2026-12-01T00:00:00-03:00' },
  { provider: 'anthropic', model: 'claude-haiku-5-5', input: 0.10, cachedInput: 0.01, output: 0.50, validFrom: '2026-12-01T00:00:00-03:00' },
  { provider: 'anthropic', model: 'claude-sonnet-5-5', input: 2.00, cachedInput: 0.10, output: 10.00, validFrom: '2026-12-01T00:00:00-03:00' },
  { provider: 'anthropic', model: 'claude-opus-5-5', input: 4.00, cachedInput: 0.20, output: 20.00, validFrom: '2026-12-01T00:00:00-03:00' },
];
export const PROVIDER_LABELS: Record<ModelProviderName, string> = { openai: 'OpenAI', anthropic: 'Anthropic', local: 'Modelo próprio' };
/** Providers the person may choose in the chat; the own model only reads documents. */
export const CHAT_PROVIDERS = ['openai', 'anthropic'] as const satisfies readonly ModelProviderName[];
/**
 * Document reading on our own vision model first (docs/plans/modelo-local-em-gpu.md). While its pod is off, without credit
 * or not answering, the provider in use reads the images and pages (agents/model-router.ts). Off, those flows never ask the pod.
 */
export const LOCAL_DOCUMENTS = true;
const documentModel = (tier: ModelTier): ModelChoice => LOCAL_DOCUMENTS ? { provider: 'local', tier } : tier;
export const DOCUMENT_INSPECTION_PROFILES = {
  'single-4': { concurrentCalls: 4, pagesPerCall: 1 },
  'single-8': { concurrentCalls: 8, pagesPerCall: 1 },
  'single-12': { concurrentCalls: 12, pagesPerCall: 1 },
  'batch-2': { concurrentCalls: 4, pagesPerCall: 2 },
  'batch-4': { concurrentCalls: 4, pagesPerCall: 4 },
} as const;
export type DocumentInspectionProfile = keyof typeof DOCUMENT_INSPECTION_PROFILES;
export const DOCUMENT_INSPECTION_PROFILE: DocumentInspectionProfile = 'single-4';
export type DocumentInspectionStrategy = 'visual' | 'triage';
/** Default provider of the tiers; a request may name another one (the provider chosen in the chat). */
export const MODEL_PROVIDER: ModelProviderName = 'openai';
/**
 * Experiment A/B (docs/plans/experimento-conhecimento-organizacional.md): 'agent' (A) delegates to the Agente de
 * Conhecimento Organizacional; 'tools' (B, default since 23/12/2026, user's decision after the A/B: same quality, −24% cost,
 * −44% model calls) gives its tools to the Sophia directly. The agent stays in the code: 'agent' reverts.
 */
export const ORGANIZATION_ARCHITECTURE: 'agent' | 'tools' = 'tools';
/**
 * Prompt layout of the Sophia (docs/plans/diagnostico-de-custos-de-ia.md): 'current' as it was; 'cached' (default since 23/12/2026, user's decision) keeps the
 * instructions and the response format identical between requests (the provider reuses them, 98% in the experiment) and
 * sends what changes per turn at the end of the input, checked in code before a decision is accepted.
 */
/**
 * H2 (docs/plans/auditoria-dos-agentes.md): 'agent' (default) offers the Administrador de Contexto and the Inspetor de Auditoria
 * to the Sophia as agents; 'tools' offers the same services, with the same id, schema, description and output, as tools
 * (no agent envelope, one authorization per call instead of two). Neither has a model.
 */
export const DETERMINISTIC_SERVICES: 'agent' | 'tools' = 'agent';
export const SOPHIA_PROMPT_LAYOUT: 'current' | 'cached' = 'cached';
/**
 * Text route of the triage (docs/plans/diagnostico-agentes-documentais.md), experimental and off: in a PDF made by a system,
 * a page with readable text and nothing drawn over it is read from its text instead of the vision model; a blank page is
 * told by code. Any doubt (image, stroke, field, rotation, invisible or damaged text) keeps the vision. Scans are unchanged.
 * On since 28/12/2026 (etapa 10, bloco 1): type by the text 11 of 11 in the etapa 9, 19 of 28 pages without vision.
 */
export const NATIVE_TEXT_TRIAGE: boolean = true;
/**
 * Ficha documental (docs/plans/pipeline-documental-integrado.md, etapa 4), experimental and off: the treatment also records what
 * each stage produced in one versioned ficha (pages, documents, holder, retention, facts, pending, divergences) and keeps it with the
 * checkpoints. It only records: no decision of the treatment reads it yet. On since 28/12/2026 (etapa 10, bloco 1).
 */
export const DOCUMENT_DOSSIER: boolean = true;
/**
 * Compartilhamento documental (etapa 6), experimental and off: the treatment uses the office's document type catalog (names and
 * aliases offered to the grouping, markers read by code, folder, file name pattern, back side retention) and holds for review a
 * document whose type the reading contests. With an empty catalog, the treatment is the same as with the key off.
 * On since 28/12/2026 (etapa 10, bloco 2), with the office's types registered; a type may send its documents to the process folder.
 */
export const DOCUMENT_SHARING: boolean = true;
/**
 * Inspeção e transcrição integradas (etapa 7), experimental and off: the visual inspection of a page also returns its text, exactly
 * as written ([ilegível] where it cannot be read, never completed). The text goes to the ficha and to the reading of the document,
 * without a new vision call; a page with [ilegível] or a visual problem stays marked for a new visual check when needed.
 * On since 28/12/2026 (etapa 10, bloco 1): measured with the OpenAI; with the pod back, measure the local model again.
 */
export const INSPECTION_TRANSCRIPTION: boolean = true;
/**
 * Busca e Peças sobre a ficha (etapa 8), experimental and off: a section whose text did not change keeps the embedding already stored
 * (selective indexing); a passage with an illegible part comes back marked uncertain in the search; in the pleadings, a page marked
 * illegible is flagged, and a datum that only uncertain pages support is checked on the original page before it counts as a fact.
 */
export const DOCUMENT_EVIDENCE: boolean = false;
const requestProvider = new AsyncLocalStorage<ModelProviderName>();
/** Runs a request with the provider the person chose; every flow inside it resolves tiers there. */
export const withModelProvider = <T>(provider: ModelProviderName | undefined, work: () => Promise<T>) =>
  provider ? requestProvider.run(provider, work) : work();
export const currentModelProvider = (): ModelProviderName => requestProvider.getStore() ?? MODEL_PROVIDER;
/** A tier from MODEL_PROVIDER, or a tier from a named provider for one flow. */
export type ModelChoice = ModelTier | { provider: ModelProviderName; tier: ModelTier };
export const FLOW_MODELS = {
  sophia: 'strong', // Sophia's answer (chat and voice)
  organizationalKnowledge: 'balanced', // people, teams and leadership agent
  records: 'balanced', // records agent (universal contract)
  memory: 'fast', // conversation summary
  attachmentIntent: 'fast', // what to do with the attachments of a message, before any page is read
  messagingBriefing: 'fast', // evidence from the linked client record for the person handling a conversation
  documentReading: documentModel('balanced'), // document reading with page images (PDF blocks)
  documentAnalysis: 'balanced', // understanding of a transcription, text only: whose, relation to the client, points
  documentExtraction: documentModel('fast'), // transcription of pages and images without text
  documentQuality: documentModel('balanced'), // visual quality inspection
  trainings: 'balanced', // teachings and trained tasks
  knowledgeContext: 'fast', // context card of a training or instruction: what it is about, when to use it, what each file adds
  pleadingPreparation: 'balanced', // guides and trainings that serve a pleading, and the information the case has
  pleadingWriting: 'strong', // pleading written from the prompts and the case documents
  pleadingReview: 'strong', // second reading of the pleading against the same documents
} satisfies Record<string, ModelChoice>;
export type FlowName = keyof typeof FLOW_MODELS;
export type LocalCapability = 'vision' | 'text';
/** The port identifies the capability. The server announces the model it runs. */
export function localModelUrl(capability: LocalCapability, podId: string): string {
  const port = executionSettings.integrations.local.ports[capability];
  return `https://${podId}-${port}.proxy.runpod.net/v1`;
}
/** Cloud models are configured per tier. The local vision model is discovered at runtime. */
type ResolvedModel = { provider: 'openai' | 'anthropic'; tier: ModelTier; id: string } | { provider: 'local'; tier: ModelTier; capability: 'vision' };
export function resolveModel(choice: unknown): ResolvedModel | null {
  const { provider, tier } = typeof choice === 'string' ? { provider: currentModelProvider() as string, tier: choice }
    : choice && typeof choice === 'object' ? choice as { provider?: unknown; tier?: unknown } : { provider: null, tier: null };
  if (tier !== 'fast' && tier !== 'balanced' && tier !== 'strong') return null;
  if (provider === 'local') return { provider, tier, capability: 'vision' };
  if (provider !== 'openai' && provider !== 'anthropic') return null;
  return { provider, tier, id: PROVIDER_MODELS[provider][tier] };
}
export type ExecutionMode = 'development' | 'production';

// Configuração sem sigilo. Ajustar aqui e reconstruir/reiniciar o serviço.
// Não ler parâmetros operacionais ou modelos de variáveis de ambiente.
export const executionSettings = {
  /** Who has a record open (src/presence.ts): each screen answers every few seconds; without an answer, its place is freed. */
  presence: { limitMs: 20_000 },
  /** Word editor (docs/application/22-editor-de-documentos.md). The desktop opens it at 127.0.0.1:3101 (compose.yaml). */
  editor: {
    secretName: 'ONLYOFFICE_JWT_SECRET',
    keyFile: '/run/edict/jwt',
    internalUrl: 'http://editor',
    apiUrl: 'http://api:3100',
    requestTimeoutMs: 20_000,
    saveTimeoutMs: 40_000,
  },
  /** Writing a whole pleading is one long answer. */
  pleadings: {
    retentionMs: 48 * 60 * 60 * 1000,
    requestTimeoutMs: 5 * 60 * 1000,
    /** A whole run: reading what was never read, preparing, writing and correcting. */
    limitMs: 20 * 60 * 1000,
    concurrency: 2,
    /** Text of the documents sent in one run; above it, the last pages stay out: the reading of the document speaks for them, the agent can look at one, and the person is told. */
    maxCaseCharacters: 500_000,
    /** Doubts taken to the original pages in one run, and how many at once. */
    maxChecks: 10,
    parallelChecks: 3,
  },
  server: {
    port: 3100,
    runWaitMs:8000,
    // Long enough to stream a 2 GB file to storage; the API only listens on loopback.
    requestTimeoutMs: 60 * 60 * 1000,
    connectionTimeoutMs: 30000,
    bodyLimitBytes: 256 * 1024,
    requestsPerMinute: 240,
    // Chat attachments: up to 20 per message, with room for retries.
    uploadsPerMinute: 120,
    // Client folders accept many files at once (drag and drop); the page sends at most three in parallel.
    clientUploadsPerMinute: 300,
    runsPerMinute: 20,
    webOrigins: {
      development: ['http://localhost:3000'],
      production: [] as string[], // Preencher com o domínio web real ao implantar.
    },
  },
  /**
   * Pseudonymization, phase 2 (docs/plans/ocr-local-tarjas.md): page images go to the model with personal numbers covered
   * by black bars found by local OCR. Off until the measurement with the test documents; on OCR failure the image is
   * never sent (the reading uses only the extracted, pseudonymized text).
   */
  privacy: {
    redactDocuments: false,
    ocrDpi: 200,
    ocrTimeoutMs: 120000,
    /** OCR service of the treatment stack (edict-backend/treatment), reached through the edict-treatment network. */
    ocrUrl: 'http://ocr:8000',
    /**
     * Every engine runs on each page; a number found by any of them is covered. EasyOCR left the default on 09/12/2026:
     * the slowest (about 60 s a page), the one that found fewest numbers, and with docTR it ran out of memory on a Docker
     * with 2 GB. The service still has it, for measurements.
     */
    ocrEngines: ['tesseract','tesseract_rotated','paddle','doctr'] as const,
  },
  database: {
    caFile: fileURLToPath(new URL('../certs/supabase-ca.crt', import.meta.url)),
    // The session pooler allows 15 connections. API and worker reserve at most 8 together, leaving room for reconnects.
    poolSize: 4,
    // A slow connection can take seconds to open a new database session; idle ones are kept to avoid reopening.
    connectionTimeoutMs: 15000,
    idleTimeoutMs: 30000,
    statementTimeoutMs: 5000,
    documentIndexTimeoutMs: 120000,
    // Writing the trace of a request is the largest insert of the backend: the database has spikes of several seconds
    // and 5 s lost 5 of 102 traces in the evals (22/12/2026). Only inside the trace transaction.
    traceWriteTimeoutMs: 30000,
    // Opening and finishing a request (docs/plans/idempotencia-dos-pedidos.md, fase 1): passing failures are tried again
    // after these waits, with jitter. About 4 s at most, silent for the person (the user's limit for a notice is 5 s).
    retryDelaysMs: [500,1000,2000] as readonly number[],
    // Opening a session through the pooler (TLS + authentication, ~230 ms per round trip to us-west-2) takes 1.6-6 s.
    // Keep one warm connection per process for the first request and release excess idle connections.
    warmConnections: 1,
    keepWarmMs: 60000,
  },
  workers: {
    // Sophia requests running at once in the worker. Model calls do not hold a session while awaiting a reply.
    concurrency: 4,
    maxPendingRuns: 500,
    runTimeoutMs: 120000,
    retainedJobs: 500,
    retentionSeconds: 86400,
    maintenanceConcurrency: 1,
    // The one new attempt of a request (docs/plans/idempotencia-dos-pedidos.md, fase 3): wait before sending it again, how
    // often requests past their deadline are swept and how many per sweep.
    retryDelayMs: 2000,
    // A stalled job is shown as waiting this long, while the worker decides to send it again or to fail it.
    stalledGraceMs: 15000,
    sweepEveryMs: 60000,
    sweepBatch: 20,
    processingConcurrency: 1,
  },
  documents: {
    maxFileBytes: 10 * 1024 * 1024,
    // Stored files (client folders) accept up to 2 GB; above one part the upload uses the B2 large file API.
    maxStoredFileBytes: 2 * 1024 * 1024 * 1024,
    uploadPartBytes: 32 * 1024 * 1024,
    maxAttachments:20,
    /**
     * Readings at once inside one operation: attachments of a message and pages of a treatment. Each one that ends frees
     * its place for the next. The GPU of the own model serves several together with little loss (measured 10/12/2026).
     */
    parallelReadings:4,
    /** Text already extracted, understood by a cloud model: parts of a document and summaries, at once. */
    parallelAnalysis:8,
    /** Pages inspected at once while a cloud provider serves the vision flows (the pod keeps its own profile). */
    cloudInspections:12,
    // A reply with attachments reads up to 20 files, a few at a time (parallelReadings).
    processingTimeoutMs:30*60*1000,
    maxExpandedBytes:64*1024*1024,
    embeddingModel:'text-embedding-3-small',
    embeddingDimensions:1536,
    chunkCharacters:1800,
    chunkOverlap:180,
    readCharacters:12000,
    analysisBatchCharacters:24000,
    pdfBatchPages:8,
    /** One reading/inspection request of document pages can take minutes; chat requests keep the general limit. */
    requestTimeoutMs:5*60*1000,
    retentionMs: 24 * 60 * 60 * 1000,
    cleanupCron: '0 0 * * * *',
    cleanupTimezone: 'UTC',
  },
  agents: {
    flows: FLOW_MODELS as Record<FlowName, ModelChoice>,
    historyPageSize:20,
    memory: {recentTurns:8,recentCharacters:24000,summaryInputCharacters:32000,summaryOutputTokens:2000,maxCompactionsPerRun:4},
    maxDelegationRounds:3,
    recordAttachmentBatchCharacters:16000,
    requestTimeoutMs: 90000,
    maxOutputTokens: 2400,
    maxMessageCharacters: 12000,
  },
  /**
   * Voice of the Sophia (ElevenLabs): realtime transcription (Scribe) and streamed speech. Voice ids are not secrets;
   * the API key is the ELEVENLABS_KEY secret in the Vault. Chosen voice and models are code settings, like the others.
   */
  voice: {
    secretName:'ELEVENLABS_KEY',
    apiUrl:'https://api.elevenlabs.io',
    realtimeUrl:'wss://api.elevenlabs.io/v1/speech-to-text/realtime',
    transcriptionModel:'scribe_v2_realtime',
    // Multilingual v2 for every spoken phrase and reply: stable between generations (Eleven v3 varied in volume, tone and
    // pronunciation from one phrase to the next). The fixed seed keeps the same text sounding the same.
    speechModel:'eleven_multilingual_v2',
    seed:20261208,
    // Steadier delivery: lower stability and any style made the voice stumble and mispronounce words in Portuguese.
    speechSettings:{stability:0.55,similarity_boost:0.75,style:0,use_speaker_boost:true,speed:1.0},
    /**
     * Eleven v3, the most expressive model: the spoken replies (short in voice mode, whole so the intonation does not
     * restart between parts) and the short phrases made once and kept ("Oi, pode falar", "Um segundo, vou conferir").
     * Its extra latency is covered by the waiting phrase.
     */
    expressiveModel:'eleven_v3',
    expressiveMaxCharacters:1500,
    expressiveSettings:{stability:0.5},
    outputFormat:'mp3_44100_128',
    language:'pt',
    sampleRate:16000,
    sessionSeconds:900,
    maxSpeechCharacters:2500,
    voices:{mayla:'NS7yU4WmAouJsg84X3Mg',roberta:'ohZOfA9iwlZ5nOsoY7LB',marianne:'PZMcMFpToj1IIYF0QDwX',carla:'x8FWrDHAK5xiFTJLpnHq'},
    defaultVoice:'marianne',
    requestsPerMinute:60,
  },
  integrations: {
    openAISecretName: 'OPENAI_KEY',
    anthropicSecretName: 'EDICT-SYSTEM',
    /** vLLM pod on RunPod (OpenAI-compatible); the key is the RUNPOD_VLLM_KEY secret in the Vault. */
    local: {
      /** Each vLLM endpoint advertises one model for its capability. */
      ports: { vision: 8000, text: 8001 } satisfies Record<LocalCapability,number>,
      secretName: 'RUNPOD_VLLM_KEY',
      /** After the pod fails to answer, the readings go straight to the provider in use for this long before asking it again. */
      fallbackMs: 60 * 1000,
      /**
       * Start and stop of the pod (RunPod REST API v2, key in the RUNPOD_API_KEY secret). The pod, its automatic control,
       * working hours, weekdays and idle minutes come from runpod.pods, edited in Integrações → RunPod; here stay only
       * the API address and the technical intervals.
       */
      pod: {
        apiUrl: 'https://api.runpod.io/v2',
        apiSecretName: 'RUNPOD_API_KEY',
        documents: {
          image: 'ghcr.io/ggml-org/llama.cpp:server-cuda12-b13235@sha256:eed582b577bdc5139b76059b1a10679c88898b714920d308740881e72c28b85d',
          volumeId: 'cmxgw18vh000107jq7hwe3gxt',
          diskGb: 20,
          minVramGb: 48,
        },
        /** Working hours of runpod.pods are in Brasília time. */
        timeZone: 'America/Sao_Paulo',
        /** The worker checks the opening of the working hours this often, and starts the pod in the minutes before it. */
        openingStepMinutes: 5,
        openingCron: '0 */5 * * * *',
        /** A change in the panel reaches the reading and the schedule within this time. */
        configCacheMs: 60 * 1000,
        /** Pod start plus model loading; past this, the reading fails as provider unavailable. */
        startWaitMs: 10 * 60 * 1000,
        pollMs: 5000,
      },
      /** Longest image side sent to the model, in pixels; PDF pages are rendered at this size too. */
      imageMaxSide: 1600,
      pdfDpi: 150,
      /**
       * Light penalty on repeated tokens: without it the model loops on empty table cells ("|  |  |") until the output
       * limit; 0.1 ends the loop and keeps the full text, higher values cut content (measured on 09/12/2026).
       */
      frequencyPenalty: 0.1,
      /** Second attempt after a loop is cut: stronger, ends it even on dense tables. */
      loopPenalty: 0.4,
    },
    backblaze:{bucketName:'edict-system-backend',keyIdSecretName:'BACKBLAZE_BUCKET_EDICT_BACKEND_KEY_ID',applicationKeySecretName:'BACKBLAZE_BUCKET_EDICT_BACKEND_APPLICATION_KEY'},
    /**
     * Twilio (WhatsApp das Conversas; custos em Integrações). Chamadas da API com a key restrita (SID e secret); o Auth
     * Token só lê o saldo, que nenhuma key restrita alcança, e confere a assinatura dos webhooks dentro do banco.
     */
    twilio: {
      apiUrl: 'https://api.twilio.com/2010-04-01',
      accountSidSecretName: 'TWILIO_ACCOUNT_SID',
      apiKeySidSecretName: 'TWILIO_API_KEY_SID',
      apiKeySecretSecretName: 'TWILIO_API_KEY_SECRET',
      authTokenSecretName: 'TWILIO_AUTH_TOKEN',
      /**
       * Rota pública do webhook, exposta pelo túnel (integrations.ngrok). Sem túnel configurado, a rota recusa e o envio
       * vai sem status callback (a conciliação do job twilio.sync acerta o estado).
       */
      webhookPath: '/v1/twilio/webhook',
      webhookBodyLimitBytes: 64 * 1024,
      webhookRequestsPerMinute: 600,
      requestTimeoutMs: 15000,
      /** Saldo, uso diário e conciliação das mensagens recentes (estado e preço), sem pessoa na sessão. */
      syncCron: '0 7 * * * *',
      syncTimezone: 'America/Sao_Paulo',
      /** Dias de uso relidos a cada sincronização: a Twilio fecha o valor de um dia com algumas horas de atraso. */
      usageDays: 3,
      reconcileBatch: 50,
      /**
       * Busca de mensagens recebidas na API, pelo mesmo caminho do webhook: recupera o que ele não entregou. Na conta trial,
       * a Twilio não deixa configurar o webhook do WhatsApp e esta busca é a entrada; com o webhook ligado, é a rede de segurança.
       */
      inboundPullMs: 10 * 1000,
      /**
       * Ordem do envio (recomendação da Twilio): uma mensagem só vai à Twilio depois que a anterior da mesma conversa chegou
       * a sent. Depois de aceita, o worker acompanha o estado na API a cada sentPollMs, até sent, falha ou sentWaitMs, sem
       * depender do webhook. A seguinte confere a cada orderPollMs; passado orderWaitMs (anterior presa), envia assim mesmo.
       */
      orderPollMs: 250,
      orderWaitMs: 15 * 1000,
      sentPollMs: 500,
      sentWaitMs: 12 * 1000,
      inboundPageSize: 50,
    },
    /**
     * Túnel público da API (ngrok), aberto pela própria API com o authtoken e o domínio estático do Vault, conjunto ngrok.
     * Só a rota do webhook da Twilio passa; o resto recebe 404 no ngrok. Na VPS, o mesmo túnel ou um domínio próprio.
     */
    ngrok: {
      authtokenSecretName: 'NGROK_AUTHTOKEN',
      domainSecretName: 'NGROK_DOMAIN',
      retryMs: 60 * 1000,
      cacheMs: 60 * 1000,
    },
  },
};

export function getSettings(mode: ExecutionMode) {
  return {
    ...executionSettings,
    server: {
      ...executionSettings.server,
      host: mode === 'production' ? '0.0.0.0' : '127.0.0.1',
      webOrigins: executionSettings.server.webOrigins[mode],
    },
    redisUrl: mode === 'production' ? 'redis://redis:6379' : 'redis://127.0.0.1:6379',
    documentsDirectory: mode === 'production'
      ? fileURLToPath(new URL('../data/documents/', import.meta.url))
      : fileURLToPath(new URL('../.cache/documents/', import.meta.url)),
    pleadingsDirectory: mode === 'production'
      ? fileURLToPath(new URL('../data/documents/pleadings/', import.meta.url))
      : fileURLToPath(new URL('../.cache/documents/pleadings/', import.meta.url)),
  };
}
export type BackendSettings = ReturnType<typeof getSettings>;
