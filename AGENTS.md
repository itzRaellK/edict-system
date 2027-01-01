# Edict

Regras vigentes para quem trabalha neste repositório, pessoa ou agente. O histórico das decisões, com datas e contexto, fica em [docs/application/31-historico-de-decisoes.md](docs/application/31-historico-de-decisoes.md); o detalhe de cada assunto fica no documento citado. Quando uma decisão mudar, atualize esta lista e o documento do assunto, sem acumular aqui versões antigas.

## Repositório

- Trabalhe a partir da raiz. O código executável fica em `edict-desktop-app` e `edict-backend`; `edict-web-app` e `edict-mobile-app` estão reservados. Não coloque arquivos de aplicação soltos na raiz.
- Skills do repositório ficam em `docs/skills/<nome>/SKILL.md`. Antes de trabalhar com bancos ou seus espelhos, siga [edict-database-mirrors](docs/skills/edict-database-mirrors/SKILL.md). Antes de capturar erros, registrar eventos ou criar integração, rota, job, tela ou cliente, siga [edict-observability](docs/skills/edict-observability/SKILL.md).
- `docs` tem só cinco pastas na raiz (padrão de 30/12/2026): `application` (como cada parte funciona, numerada), `database` (espelhos e readmes por schema), `plans` (planos, diagnósticos e experimentos), `skills` e `reference` (material de apoio: `assets`, `archives`, `flows`, `knowledge`, `mcp`, `platforms`). Não criar outra pasta na raiz de `docs`; material novo de apoio entra em `reference`. Arquivos que o código lê, como modelos de teste, ficam junto do código. O índice é `docs/readme.md`.
- O README da raiz apresenta o projeto no GitHub, com imagens reais; não vira guia de instalação. A documentação técnica do desktop fica em [edict-desktop-app/readme.md](edict-desktop-app/readme.md) e a do backend em [edict-backend/readme.md](edict-backend/readme.md).
- O repositório é público. Nada de credenciais, dados pessoais reais, dados de clientes ou identificação do escritório em código, testes, documentos, imagens ou resultados de evals. Testes e evals usam só pessoas, documentos e números fictícios (CPF e CNPJ de teste, `example.com`, `*.invalid`).
- `.env.local` nunca é versionado (`.gitignore` cobre `.env.*`).

## Bancos e espelhos

- Espelhos SQL por banco e schema, nas sete categorias numeradas (`01_tables` a `07_reference_data`), legíveis e sem dumps brutos, sem migrations permanentes e sem dados pessoais. Na descoberta, documente colunas e regras em Markdown antes do SQL. SQLite e Supabase não são réplicas um do outro.
- Em recriações do zero, não guarde cópias dos registros anteriores sem pedido explícito.
- Colunas universais em toda tabela de negócio, em qualquer schema: `status` (`active`/`inactive`), `created_at`, `created_by`, `updated_at`, `updated_by`, `inactivated_at`, `inactivated_by`. Inativar preenche data e autor da inativação; reativar limpa esses campos; criação é preservada. Exceções definidas pelo usuário: `audit`, `traces`, `failures` e `ai.usage` (registros imutáveis). Não inventar outras. Ver [exclusão e log](docs/plans/exclusao-e-log-de-movimentacoes.md).
- `status` é só o ativo/inativo. Estado de negócio usa `situation` (tabela `<entidade>_situations`, FK `situation_id`) e "Situação" na tela. A última alteração é sempre `updated_at` no banco e, nas tabelas do app, `updatedAtColumn`/`formatUpdatedAt` com o título "Atualizado em".
- Não acrescentar campos ou colunas por conveniência nem sem necessidade informada. Diferencie requisito confirmado de proposta em revisão.
- **Sem RPC de CRUD.** Criar, editar, inativar, reativar e excluir são escritas diretas nas tabelas, com validação por CHECK/FK/triggers, metadados por `set_record_metadata`, referência ativa por `users.require_active_references`, audit por trigger, acesso por RLS (`users.current_actor_id()`) e grants por coluna. RPC só onde o usuário determinar: contagens, funções de fluxo, Vault (secrets), backend da Sophia e `documents.save_document_type`.
- **Acesso durante o desenvolvimento.** As páginas usam `users.require_session()` / `users.session_access`. Os cadastros permitem ao usuário ativo consultar inativos, usar o filtro Status, editar, inativar e excluir conforme as policies. Dados pessoais da Sophia seguem o dono e exclusão gera audit. O catálogo de permissões vem do worker e as atribuições ligam papel e permissão por UUID. `users.has_permission(code)` verifica um vínculo efetivo e `users.my_permissions()` compõe a lista do perfil. `admin` é um papel comum. Quem tem acesso de edição de Usuários pode trocar o próprio `role_id`, sujeito à proteção do último acesso. O banco bloqueia a revogação direta de `settings.manage` no papel do titular. A primeira atribuição de `settings.manage` inicia a proteção do último perfil ativo com login e acesso efetivo. Veja [o recorte de Configurações](docs/plans/acesso-a-configuracoes.md), [a proteção do próprio papel](docs/plans/protecao-do-proprio-papel.md) e [a ativação por página](docs/plans/permissoes-e-papeis.md).
- `geo`: UFs e cidades do IBGE, código oficial único e UUID interno estável; sem deduplicar por nome nem importar distritos. CEP é consultado sob demanda (ViaCEP pelo processo principal) e ligado por código IBGE; nunca importar base de CEPs nem sobrescrever edição manual. Ver [geo](docs/database/supabase/geo/readme.md).
- Integração paga ganha schema próprio no molde do `runpod` (`pods`, `balances`, `charges`). Valores de uso: `numeric(18,6)` + `currency char(3)`. Ligação entre domínios só quando de negócio ou para catálogo neutro (como `geo`).

## Auditoria, falhas e rastros

- `audit` é a trilha imutável de movimentações e ações, gerada pelo trigger único `audit.log_change()` (sem função de log por schema; `sophia`, `documents` e `integrations` mantêm as suas). Sem CRUD manual, edição ou exclusão de eventos. Todo hard delete gera evento. Eventos sem pessoa têm autor `edict`, exibido como "Edict". Ver [audit](docs/database/supabase/audit/readme.md).
- Foto do registro em `audit.snapshot_value`: dado pessoal mascarado (lista de colunas e padrões de CPF, CNPJ, e-mail, telefone e CEP), credenciais fora, ids e nomes mantidos; numa alteração, só os campos alterados com `antes -> depois`. Prazo em `audit.snapshot_keep` (catálogo de tipos de documento sem prazo, o resto 90 dias). Coluna nova com dado pessoal entra na lista do `snapshot_value`.
- Falhas vão para `failures` (`issues` agrupadas por origem + cliente + onde + código; `occurrences` por 90 dias com campos do OpenTelemetry), nunca para `audit`. Função única em `edict-backend/src/failures.ts` (`recordFailure`, `reportFailure`, `guard`, `describeError`); clientes usam `edict-desktop-app/shared/failures.ts` (`failureFetch`). A captura global já está ligada; não criar captura própria por rota, tela, job ou integração. Correlação pelo W3C `traceparent`.
- `traces` guarda o rastro de cada pedido da Sophia (chamadas de modelo, agentes e ferramentas), imutável, pseudonimizado, 30 dias, apagado com a conversa. Falha de gravação não derruba o pedido e vira `failures` (`trace_write_failed`).
- `ai.usage` registra cada chamada de modelo ou embeddings com custo, gravada só pelo `ModelRouter`; preços em `MODEL_PRICES` (`settings.ts`) e funcionalidades em `ai.features`, ambos preenchidos pelo código.

## Backend e conexões

- `edict-backend` roda no Docker local (Compose `edict-backend`: api, worker, redis, editor). A API publica só em `127.0.0.1:3100`. `npm run dev`/`npm start` do desktop sobem o Compose quando a API não responde. Não executar `down -v` nem `prune` global. Ver [ambiente local](docs/application/14-ambiente-backend-local.md).
- `.env.local` da raiz: conexão administrativa, usada só para DDL e verificações. `edict-backend/.env.local`: papel `edict_backend`, o único lido pelo Compose; API e worker nunca rodam como `postgres`. Os arquivos guardam só `SUPABASE_URL`, `SUPABASE_DATABASE_CONNECTION_STRING` e `SUPABASE_PUBLISHABLE_KEY`. Modelos, portas, concorrência e limites ficam em `edict-backend/src/settings.ts`, nunca em variáveis de ambiente.
- Credenciais (OpenAI, Anthropic, ElevenLabs, Twilio, RunPod, Backblaze, ngrok, ONLYOFFICE) ficam no Vault do Supabase. O backend lê o Vault por conexão privada; clientes só recebem metadados de secrets, nunca valores.
- Pool: 4 sessões por processo (API e worker), uma aquecida, `workers.concurrency` 4. `protectClients` impede que uma sessão perdida derrube o processo.
- O token da sessão é conferido no backend pelas chaves públicas do Supabase Auth (JWKS, ES256); o perfil ativo é resolvido no banco a cada pedido.
- Fila no Redis (BullMQ, AOF); documentos ficam fora da fila. OCR e análise por API externa; navegador automatizado só no desktop.
- Única exposição pública: o webhook da Twilio (`POST /v1/twilio/webhook`, assinatura conferida no banco) por túnel ngrok aberto pela API. Não abrir outros túneis nem VPS sem nova decisão.

## Sophia, agentes e modelos

- A Sophia é a coordenadora; tudo o que busca ou executa para ela é um agente, com ficha em `edict-backend/src/agents` (copiada pelo worker para o schema `agents`, nunca editada à mão). Agente não ganha IA própria sem decisão do usuário. Ver [agentes](docs/application/30-agentes.md).
- Modelos sem trava de provedor: cada fluxo pede um nível (`fast`, `balanced`, `strong`) em `FLOW_MODELS` e `MODEL_PROVIDER` diz quem atende (`PROVIDER_MODELS`). Não fixar modelo ou provedor no código dos fluxos. Embeddings na OpenAI. O provedor `local` (vLLM no RunPod) faz só o que precisa da imagem e cai para o provedor em uso quando o pod não responde; a reserva fica só no `ModelRouter`.
- Organização pelas ferramentas diretas (`ORGANIZATION_ARCHITECTURE='tools'`) e prompt com cache (`SOPHIA_PROMPT_LAYOUT='cached'`).
- Todo texto enviado a modelos passa pela pseudonimização (`privacy/personal-data.ts`): CPF, CNPJ, RG, PIS, telefone, e-mail e CEP viram marcadores e voltam na resposta. Não enviar números pessoais por outro caminho. Ver [pseudonimização](docs/application/27-pseudonimizacao.md).
- Pesquisa organizacional entrega só nome, cargo, setor, unidade e liderança; nunca papel, CPF, contatos ou finanças.
- Escritas pela Sophia seguem o contrato de registros (`record_management`): lote de 1 a 50, proposta, cartão, confirmação explícita e resultado por item. Contagens sempre pelo banco (`record_statistics`), nunca estimadas pelo modelo. Ver [contrato de cadastros](docs/application/25-contrato-universal-de-cadastros.md).
- Quatro tipos de conhecimento: memória pessoal (da pessoa), memória do escritório (regras curtas), treinamento (capacitação de colaboradores; a Sophia ensina a partir dele, agentes não executam por ele) e instrução (`sophia.instructions`, lida pelos agentes com `reads_instructions`). Propostas do modelo ficam pendentes até a confirmação. Não reintroduzir skills da Sophia. Ver [memórias e treinamentos](docs/application/20-memorias-e-treinamentos.md).
- Excluir conversa ou pasta é hard delete (mensagens, resumos e anexos transitórios), sem tocar memórias. Rascunhos não são persistidos.
- Documentos: extrair uma vez, compartilhar o resultado, validar quando necessário e reinterpretar só com justificativa. Quem interpreta a intenção de um anexo é o modelo, nunca lista de palavras. `document_search` nunca procura em todos os clientes. Ver [documentos e acervo](docs/application/19-documentos-e-acervo.md) e [pipeline documental](docs/plans/pipeline-documental-integrado.md).
- Evals em `edict-backend/evals/` com a Usuária de Avaliação e clientes fictícios; rode depois de mudar a Sophia, agentes ou ferramentas.

## Desktop

- Preserve a separação Electron principal/preload/interface. Chaves privadas e conexões privilegiadas não entram no renderer nem nos artefatos distribuídos. A conta da sessão determina o acesso ao SQLite. `windowsHide: false` no spawn interativo; sem logs rotineiros na inicialização.
- Componentização: cascas universais em `src/components` e no design system (o `Modal` único, inputs, `Button`, tabelas, filtros, options, `DateInput`, `PopoverPanel`, `Tooltip`, `FileViewer`). Extensões de uma rota ficam em arquivo próprio na pasta dela. Páginas não declaram modal, tabela, filtro ou formulário inline, e não se criam variantes intermediárias sem decisão do usuário.
- `WorkspacePage` é a base de toda página (margens, título, abas por `tabs`, ações; `scroll` para páginas com conteúdo acima da tabela; `full` para Início e login). Cache de navegação por `SessionCacheProvider`, `useInfiniteData`, `useViewState` e `useViewScroll`.
- Avisos vão para o toaster global (`src/components/toast.ts`, 5 s), inclusive erros de validação; nada de erro no layout. Única exceção: "Não consegui enviar sua mensagem. Tente novamente." abaixo da mensagem enviada no chat.
- Registro aberto por mais de uma pessoa usa `useRecordPresence` e `PresencePeople` (estado no Redis), sem trava própria por tela.
- Ver [componentes visuais](docs/application/10-componentes-visuais-e-acesso.md) e [tabelas e filtros](docs/application/09-tabelas-e-filtros.md).

### Visual

- Tailwind CSS 4 (`@tailwindcss/vite`), tokens em `src/design-system`. Sem cores ou fontes avulsas e sem `font-size` local: densidade em `density.css` (até 1366 px de largura ou 768 px de altura: títulos 15 px, subtítulos 12 px, demais 10 px).
- Temas Dark Gray (padrão), Dark Blue e Light, alternados direto pelo botão de paleta, com transição de tinta e movimento reduzido; sem menu de temas. Light: fundo `#FAFAFA`, superfícies `#FFFFFF`, azul `#2563EB`/`#1D4ED8` só em ações, foco e indicadores.
- `ApplicationShell`: barra da janela sem `border-bottom`, sino e tema separados dos controles nativos; sidebar flutuante de ícones, arredondada, com saída sempre vermelha. Esfera neural (`NeuralOrbRenderer`, `OrbBackdrop`) com movimento reduzido, pausa por visibilidade e contraste por tema.
- `Button` é o único botão: `variant`, `icon`, `iconOnly` (xxs/xs/sm/md = 20/28/32/36 px, alvo de toque 40 px), raio full por padrão, `bare` para geometria própria. Editar usa `blue-hover`; pausar, excluir e fechar usam `danger-hover`; confirmações de exclusão usam `danger`.
- `Modal`: formulário por `onSubmit`, confirmação por `onConfirm`. Largura 440 px (`narrow` 320 px), dimensões fixas por `size` em `density.css`/`modal.css`: `compact` 360, `form` 560/460, `user`, `fields` 296/244, `short` 320/256, `confirm` 192/160, `text` 760×520 / 640×440, `split` 1000×600 / 860×480, `viewer` 1400×1000 / 1100×720, sempre limitadas à viewport, com header e footer estáveis e rolagem interna. Abre em `useLayoutEffect`, retém conteúdo até terminar a saída e ignora respostas atrasadas.
- Tooltip global em popover (nunca `title` nativo); `Button iconOnly` o usa automaticamente.
- Tabelas: `DataTable`, primeira coluna à esquerda e demais centralizadas, cabeçalho sticky, `TableRowActions`, `StatusChip`; lotes de 100 por cursor, seletores de 20 com seis opções visíveis; nunca paginar no navegador uma consulta irrestrita. CRUD reconcilia só as linhas afetadas. Skeleton único `TableSkeletonRow` (20 linhas no carregamento, uma no fim ao paginar, e na linha em gravação).
- Filtros no ícone à esquerda do +: busca digitada primeiro, depois as opções na ordem das colunas e, por último, Mês e Ano (`period-filter.ts`) nas telas de trabalho. Rascunho com Aplicar; Limpar remove na hora; Vazio é NULL. `SearchableSelect` com `multiple`, `freeText` e `emptyOption`.
- Datas com `DateInput` (DD/MM/AAAA na tela, ISO no transporte). CPF, CNPJ e telefone gravados só com dígitos, máscara na tela.

## Funcionalidades

Cada página tem seu documento; aqui ficam só as regras que valem para todo o código.

- **Comercial** (`#/comercial`): leads em `customers.leads`, separados por `channel`; cidade é `city_id` ou `city_name`, nunca os dois. Lead pode repetir CPF, mas não se o CPF já é cliente.
- **Clientes** (`#/clientes`): PF/PJ em `customers.clients`, sem duplicar CPF/CNPJ; converter lead copia os dados e grava `lead_id`. Documentos em `clients/{id}/{personal|office|financial|lawsuits/{id}}/`, nomeados `{CPF/CNPJ} - {título}.{ext}`; renomear e mover copiam no Backblaze antes de apagar. Catálogo único de tipos de arquivo em `edict-backend/src/file-types.ts`.
- **Processos** (`#/processos`): `matters.cases` com fase e etapa (`step_id`), identificado por CNJ, protocolo ou tipo de ação; nunca inventar número. O processo é a pasta de processo do cliente. Só cliente tem processo, e toda tarefa fica num processo.
- **Peças** (`#/pecas`): um DOCX base por tipo; a IA devolve blocos e o código aplica os estilos. Guias, instruções e cadastro do caso orientam; prova só vem dos documentos do caso. Rascunho único por peça, 48 h. Editor ONLYOFFICE no Compose. Ver [peças](docs/application/29-pecas.md).
- **Conversas** (`#/conversas`): filas do schema `messaging`, canal Twilio (WhatsApp sandbox), envio pela fila do worker; o contato é identificado por `customers.phone_key`.
- **Auditoria** (`#/auditoria`): abas Movimentações e Falhas, somente leitura (exceto o estado das falhas).
- **Integrações** (`#/integracoes/<integração>`): uma aba por integração no mesmo molde (`SummaryCards`, `DataTable`, `Modal`). Credenciais ficam em Configurações → Secrets.
- **Configurações** (`#/configuracoes/...`): Usuários, Setores, Unidades, Cargos, Tipos de contratos, Papéis, Origens, Tipos de documento e Secrets, nessa ordem. Catálogos têm só nome e descrição. Usuários edita só nome, CPF, e-mail corporativo, setor, unidade, cargo, contrato, papel e flags de líder e gestor; dados de RH ficam fora.
- **Meu perfil** (`#/perfil`): o titular edita os próprios dados pela projeção `users.my_personal_profile`.
- **Voz**: ativação local (Vosk), Scribe e TTS da ElevenLabs pelo backend; a conversa por voz é temporária e excluída ao encerrar. Falas de espera só pelo que o backend informa estar rodando. Ver [voz](docs/application/23-voz-da-sophia.md).
- **Privacidade**: aviso versionado, acessível no login e no perfil; o responsável pelos dados será identificado na versão oficial. Ver [privacidade e LGPD](docs/application/28-privacidade-e-lgpd.md).
