# Backend de execução para as três plataformas

Decisão de 01/12/2026: VPS para processamento de chamadas, integrações, documentos para APIs externas, Nav/subagentes, workers e crons. Cadastros comuns continuam nos componentes atuais e Supabase.

next-backend contém API Fastify e worker da mesma imagem, com Redis separado e persistência AOF/volume. O projeto Compose chama-se next-backend. Não há pacote shared na raiz ou navegador no serviço; automação de navegador é exclusiva do desktop.

Supabase fornece Auth, dados, permissões e Vault. A chave OpenAI é localizada por OPENAI_KEY; nenhum UUID/valor OpenAI vai ao .env. Arquivos .env.local contêm somente SUPABASE_URL, SUPABASE_DATABASE_CONNECTION_STRING e SUPABASE_PUBLISHABLE_KEY. Configurações sem sigilo ficam em TypeScript, inclusive modelos Luna/Sol/Terra.

Nav usa LangGraph para coordenação estruturada e especialistas conhecidos. Conversa cotidiana pode ser respondida diretamente; dados/ações dependem de capacidades autorizadas. A análise documental automática anterior foi retirada. Hoje existem o especialista organizacional (perfis/equipes/lideranças entre setores/unidades) e busca no histórico; fluxos jurídicos/skills documentais continuam pendentes.

A entrada recebe conversationId, requestId e message. O backend carrega histórico do dono no schema nav e devolve envelope estruturado. Cada chat tem contexto independente, resumo incremental e originais preservados. Terra coordena; Luna resume. Não há memória cruzada implícita ou retomada durável de um grafo interrompido.

Desktop consome a API pelo processo principal Electron. Sessão e chaves privadas ficam fora do renderer. Cada resposta atualiza seu chat mesmo após alternar a conversa. Web/mobile ainda não têm clientes implementados.

Encaminhamentos são rascunhos explícitos neste incremento. Entrega e notificação precisam de implementação própria; Nav não afirma envio.

A base está executando localmente em Docker e foi validada com chamadas reais Terra via Vault. O deploy privado na VPS foi concluído com credencial dedicada, API em loopback, worker e Redis isolados. Domínio, DNS, proxy e outros projetos foram preservados. O desktop desta estação já usa túnel SSH gerenciado pelos inicializadores; acesso público e demais plataformas continuam separados; não houve benchmark para 200 usuários. Veja [ambiente implantado](14-ambiente-backend-vps.md).

[Operação, limites e evidências](../../next-backend/readme.md). [Persona e memória](13-nav-persona-e-contexto.md).

## Execução independente do chat — direção de 03/12/2026

A base futura deve permitir que tarefas, crons e eventos executem os mesmos especialistas/skills fora da Nav, persistam resultados e apliquem regras de encaminhamento. A Nav pode iniciar/consultar essas execuções. Catálogo progressivo, ferramentas comuns e eventos de progresso estão anotados em [runtime, catálogo e feedback](16-runtime-catalogo-e-feedback.md); o worker atual continua ligado às conversas e ao cron técnico, sem esteira autônoma de análises.
