# Inventário temporário do Edict

Revisão de 31/12/2026. Cada documento acompanha um domínio do banco até seus consumidores e indica por onde a operação passa. O inventário usa os SQLs versionados e o código atual do repositório. A verificação local observou os containers e endpoints que aparecem em [Ambiente](ambiente.md). Estrutura e cadastros da instância Supabase ficam para conferência posterior.

Comece por [Usuários](users.md), [Conversas](messaging.md) e [Setores, unidades e permissões](organizacao.md). Esses três documentos mostram onde vivem os cadastros organizacionais, onde já são consumidos por outros schemas e o que a futura autorização da página de Conversas precisa ligar.

## Domínios de trabalho

| Documento | Escopo |
| --- | --- |
| [Usuários · `users`](users.md) | Login, perfis, setores, unidades, cargos, contratos e papéis |
| [Conversas · `messaging`](messaging.md) | Abas, divisões de trabalho, contatos, conversas, chamados e mensagens |
| [Comercial e Clientes · `customers`](customers.md) | Leads, clientes, origens, guias, situações e conversão |
| [Processos · `matters`](matters.md) | Processos, áreas, tipos de ação e andamento |
| [Tarefas · `tasks`](tasks.md) | Tarefas do processo, responsáveis e acompanhantes |
| [Contexto · `context`](context.md) | Demandas, interações, documentos e linha do tempo |
| [Documentos · `documents`](documents.md) | Acervo, pastas, arquivos, vínculos e catálogo de tipos |
| [Peças · `pleadings`](pleadings.md) | Modelos, autoria, geração, editor, fontes e rascunhos |
| [Sophia · `sophia`](sophia.md) | Chat, pastas e conhecimento |
| [Notificações · `notifications`](notifications.md) | Avisos pessoais e destinos na interface |

## Referências, integrações e observabilidade

| Documento | Escopo |
| --- | --- |
| [Geografia · `geo`](geo.md) | UFs, municípios e resolução de CEP |
| [Agências · `inss`](inss.md) | Agências e cobertura por município |
| [Judiciário · `judiciary`](judiciary.md) | Jurisdição, especialidades e precedentes |
| [Secrets · `integrations`](integrations.md) | Metadados e acesso ao Vault |
| [WhatsApp · `twilio`](twilio.md) | Webhook, envio, sincronização e custos do provedor |
| [RunPod · `runpod`](runpod.md) | Pods, saldos e uso |
| [Uso de IA · `ai`](ai.md) | Funcionalidades, preços e gasto por chamada |
| [Agentes · `agents`](agents.md) | Catálogo do código, ferramentas e seus recursos |
| [Auditoria · `audit`](audit.md) | Movimentações e fotos de registros |
| [Falhas · `failures`](failures.md) | Agrupamento, ocorrências e triagem |
| [Rastros · `traces`](traces.md) | Execuções da Sophia e etapas de diagnóstico |

## Ambiente, referências históricas e propostas

| Documento | Escopo |
| --- | --- |
| [Ambiente](ambiente.md) | Supabase, Docker, worker, Redis, Electron e interface em execução |
| [SQLite · `main`](main.md) | Banco local por conta e API de rascunho |
| [Privacidade · `privacy`](privacy.md) | Aviso atual e proposta de registro de acesso |
| [`public`](public.md) | Extração legada do schema padrão |
| [`workflows`](workflows.md) | Contexto de execução removido |

As fichas de banco têm finalidade por tabela, colunas, tipos e referências declaradas. Índices, valores padrão, checks e demais regras ficam nos SQLs ligados em cada ficha. `auth`, `vault` e `storage` são serviços gerenciados sem espelho próprio no repositório. O uso de Auth e Vault aparece nas fichas de [Usuários](users.md) e [Secrets](integrations.md).
