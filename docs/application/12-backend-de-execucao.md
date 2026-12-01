# Backend de execução para as três plataformas

Decisão de 01/12/2026: utilizar a VPS para processamento de chamadas, integrações, envio de documentos a APIs externas, Nav/subagentes, workers e crons. O escopo não é mover todas as funcionalidades da aplicação para esse backend.

A implementação inicial fica em next-backend, com API e worker em containers separados da mesma imagem e Redis em container próprio. Não foi criado um pacote shared na raiz. Desktop/web/mobile consomem um contrato HTTP; o código de cada plataforma mantém suas adaptações.

Supabase continua com Auth, dados de negócio, permissões e Vault. O executor acessa os segredos no servidor; respostas HTTP, jobs e logs não carregam credenciais. OCR/análise documental é feito por API externa. Navegação automatizada permanece exclusiva do desktop.

Redis foi aprovado após comparação com uma fila no Supabase. Configuração inicial: volume persistente, AOF a cada segundo, noeviction, 256 MB para dados e limite de 1 GB para o container. Documentos não são armazenados no Redis.

Nav usa LangGraph e chama um subfluxo documental separado quando há PDFs. O resultado volta à Nav para composição da resposta. AgentFlow é o contrato para outras especializações; procedimentos previdenciários e revisão jurídica ainda não foram aprovados nem implementados. Skills e novas ferramentas serão adicionadas com contratos e autorização próprios.

O primeiro contrato é assíncrono: enviar PDF, enfileirar solicitação e consultar resultado pelo requestId com a sessão Supabase. Há verificação de perfil e permissão na API e no worker. Admin pode testar; a permissão nav.run para outros papéis ainda não foi cadastrada.

A interface desktop permanece no estado anterior, sem conexão a esse serviço. Não há deploy na VPS, chats persistentes ou validação da capacidade para 200 usuários. Eventos operacionais são automáticos em audit.events; os registros da fila são transitórios e não substituem a auditoria.

Detalhes de execução, limites e endpoints: [backend](../../next-backend/readme.md).
