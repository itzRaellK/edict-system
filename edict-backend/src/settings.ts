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
export const PROVIDER_LABELS: Record<ModelProviderName, string> = { openai: 'OpenAI', anthropic: 'Anthropic', local: 'Modelo próprio' };
/** Providers the person may choose in the chat; the own model only reads documents. */
export const CHAT_PROVIDERS = ['openai', 'anthropic'] as const satisfies readonly ModelProviderName[];
/**
 * Document reading on our own vision model (docs/plans/modelo-local-em-gpu.md): images and pages never leave for the cloud
 * providers. Needs the GPU pod running; off, those flows use MODEL_PROVIDER like the others.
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
export const DOCUMENT_INSPECTION_STRATEGY: DocumentInspectionStrategy = 'visual';
/** Default provider of the tiers; a request may name another one (the provider chosen in the chat). */
export const MODEL_PROVIDER: ModelProviderName = 'openai';
const requestProvider = new AsyncLocalStorage<ModelProviderName>();
/** Runs a request with the provider the person chose; every flow inside it resolves tiers there. */
export const withModelProvider = <T>(provider: ModelProviderName | undefined, work: () => Promise<T>) =>
  provider ? requestProvider.run(provider, work) : work();
export const currentModelProvider = (): ModelProviderName => requestProvider.getStore() ?? MODEL_PROVIDER;
/** A tier from MODEL_PROVIDER, or a tier from a named provider for one flow. */
export type ModelChoice = ModelTier | { provider: ModelProviderName; tier: ModelTier };
export const FLOW_MODELS = {
  sophia: 'strong', // Sophia's answer (chat and voice)
  organization: 'balanced', // people, teams and leadership subagent
  records: 'balanced', // records subagent (universal contract)
  memory: 'fast', // conversation summary
  documentReading: documentModel('balanced'), // document reading with page images (PDF blocks)
  documentAnalysis: 'balanced', // understanding of a transcription, text only: whose, relation to the client, points
  documentExtraction: documentModel('fast'), // transcription of pages and images without text
  documentQuality: documentModel('balanced'), // visual quality inspection
  trainings: 'balanced', // teachings, skills and trained tasks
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
    // Connections per process (API and worker). The Supabase pooler in session mode takes at most 15 sessions of the
    // edict_backend role at once (pool_size of the current plan): API + worker = 12, leaving room for scripts and checks.
    // Sized for development (10/12/2026); production will revisit it (transaction mode or a larger pool).
    poolSize: 6,
    // A slow connection can take seconds to open a new database session; idle ones are kept to avoid reopening.
    connectionTimeoutMs: 15000,
    idleTimeoutMs: 300000,
    statementTimeoutMs: 5000,
    // Opening a session through the pooler (TLS + authentication, ~230 ms per round trip to us-west-2) takes 1.6-6 s.
    // The API and the worker keep this many sessions open and check them outside the requests, so no request pays it.
    warmConnections: 3,
    keepWarmMs: 60000,
  },
  workers: {
    // Sophia requests running at once in the worker (each waits seconds on the model). Kept within the worker's pool
    // (database.poolSize): a request may hold a session and ask for another one, so more requests than half the pool
    // could wait on each other. Sized for development (10/12/2026).
    concurrency: 4,
    maxPendingRuns: 500,
    runTimeoutMs: 120000,
    retainedJobs: 500,
    retentionSeconds: 86400,
    maintenanceConcurrency: 1,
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
    maxSpecialistResultCharacters:20000,
    maxSpecialistContextCharacters:32000,
    requestTimeoutMs: 90000,
    maxOutputTokens: 2400,
    /** Record proposals carry every person of a list (up to 50 leads) in one structured call. */
    recordOutputTokens: 16000,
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
      /**
       * Start and stop of the pod (RunPod REST API v2, key in the RUNPOD_API_KEY secret). The pod, its automatic control,
       * working hours, weekdays and idle minutes come from runpod.pods, edited in Integrações → RunPod; here stay only
       * the API address and the technical intervals.
       */
      pod: {
        apiUrl: 'https://api.runpod.io/v2',
        apiSecretName: 'RUNPOD_API_KEY',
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
  };
}
export type BackendSettings = ReturnType<typeof getSettings>;
