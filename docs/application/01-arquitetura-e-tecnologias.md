# Arquitetura e tecnologias do assistente

## Regra universal das tabelas

Decisão confirmada em 30/11/2026: toda tabela de negócio da aplicação, em qualquer banco e schema atual ou futuro, terá `status` (`active`/`inactive`), `created_at`, `created_by`, `updated_at`, `updated_by`, `inactivated_at` e `inactivated_by`. O padrão inclui associações, históricos, salários, contas bancárias e geo.

O usuário esclareceu que [audit](../database/supabase/audit/readme.md) é um schema próprio, com regras de eventos imutáveis: recebe automaticamente movimentações, erros de banco/backend/frontend, integrações e gastos por aplicação/funcionalidade. Não oferece criação manual, atualização, inativação ou exclusão de eventos, nem para admin. Não copiar para audit os metadados de edição/exclusão das tabelas de negócio. Toda exclusão física concluída na origem gera evento em audit.

A exclusão lógica preserva a linha, passa o estado para `inactive`, registra data e autor da inativação e atualiza os campos de última alteração. Reativação limpa os campos de inativação, mantendo os eventos anteriores no audit. Os campos de criação são preservados. Hard delete é exclusivo de admin.

Não omitir, substituir ou inventar outras exceções a esse conjunto por iniciativa da implementação; o regime de audit foi definido explicitamente pelo usuário. O [contrato de exclusão e autoria](../plans/exclusao-e-log-de-movimentacoes.md) detalha a regra. A decisão orienta a modelagem daqui para frente. Em 30/11/2026, `users` foi recriado no Supabase com a estrutura inicial conferida; a integração operacional de permissões e auditoria continua pendente, conforme o descritivo do schema.

## Contexto da arquitetura

Direção definida pelo usuário em 27/11/2026: desktop, web e mobile sobre uma base comum, com Supabase, SQLite local e Backblaze B2. O desktop vem primeiro, com Electron, TypeScript e interface React, começando pelo login. Vault permanece na proposta de segredos de integrações. A revisão de 01/12/2026 definiu o edict-backend, hoje executado no Docker local (VPS desativada em 04/12/2026): API Fastify/TypeScript, Sophia/subfluxos com LangGraph e workers com Redis em Docker. O serviço atende integrações e processamento, sem substituir todos os cadastros da aplicação. As stacks das interfaces web e mobile continuam reservadas. Veja [backend de execução](12-backend-de-execucao.md). Ver [plataformas e prioridades](../reference/platforms/readme.md).

Backblaze B2 foi escolhido para o conteúdo dos arquivos da nova arquitetura, com referências e permissões no Supabase. O usuário informou já possuir chaves para o bucket. Não há região brasileira na lista oficial consultada; a configuração concreta não foi verificada. O papel futuro do Drive e a migração ainda não foram definidos. Ver [arquivos e Backblaze B2](../plans/armazenamento-de-arquivos.md).

## Distribuição das responsabilidades

```mermaid
flowchart LR
    U[Colaborador] --> D[Aplicativo desktop]
    U -.-> W[Aplicação web futura]
    U -.-> M[Aplicativo mobile futuro]
    D <--> L[(SQLite local)]
    D -.-> A[Selenium e navegador local]
    D <-->|HTTPS e sessão do usuário| B[Serviço central]
    W -.-> B
    M -.-> B
    B --> H[Harness do agente]
    H --> P[API de IA ou runtime de agente]
    H --> K[Busca de conhecimento autorizada]
    K --> F[Fontes e índice compartilhado]
    H --> T[Ferramentas internas e clientes MCP]
    T --> S[Sistemas do escritório]
    B --> C[(Supabase e dados compartilhados)]
    B --> V[Vault e segredos das integrações]
    B --> O[Backblaze B2 para arquivos]
```

O desktop cuida da interface e dos dados locais propostos, como conversas, textos, anotações e preferências. O serviço central aplica as regras de acesso e mantém credenciais dos provedores fora do instalador. Processamento de documentos e indexação devem acontecer em segundo plano no servidor para evitar repetir trabalho em cada computador.

A base comum reúne domínio, dados, permissões e continuidade, com adaptações por plataforma. O desktop poderá executar automação local Chromium/Selenium; o mobile priorizará captura em campo; a web terá as funções pertinentes ao próprio aplicativo. O armazenamento local web não está escolhido, e não se presume acesso direto ao SQLite de outros dispositivos. A documentação específica está em [desktop](../reference/platforms/desktop/readme.md), [web](../reference/platforms/web/readme.md) e [mobile](../reference/platforms/mobile/readme.md).

Supabase é a opção proposta pelo usuário para perfis, setores, unidades e demais dados centrais. Após autenticação, a aplicação deve resolver os vínculos autorizados e fornecer ao agente o contexto necessário à tarefa. Ver [organização e acessos](../plans/organizacao-e-acessos.md) e [divisão dos dados](../database/readme.md). A camada que executa integrações usará os segredos necessários sem incluí-los nas mensagens ao modelo.

O serviço pode funcionar na infraestrutura do escritório ou em nuvem. Usar um servidor interno não impede que trechos de dados sejam enviados ao provedor de IA; esse fluxo depende do modelo e da configuração escolhidos.

Para começar, a proposta é um único serviço modular. Separar processamento pesado em um worker quando necessário, sem exigir uma arquitetura de microserviços no piloto.

## Escolha da stack desktop

O usuário escolheu Electron e TypeScript após comparar as possibilidades. Rust fica como possibilidade futura, sem dependência ou componente na implementação atual. A interface é React, com Vite para desenvolvimento e build.

O [modelo de processos do Electron](https://www.electronjs.org/docs/latest/tutorial/process-model) permite separar a janela da lógica local. No recorte inicial, a autenticação Supabase fica no processo principal, o preload expõe operações específicas e a interface recebe apenas a identificação da conta. A execução futura de Selenium e agentes será isolada dessas responsabilidades.

Os arquivos de aplicação ficam dentro de `edict-desktop-app`, `edict-web-app` e `edict-mobile-app`. A implementação atual está concentrada em [edict-desktop-app](../../edict-desktop-app/readme.md); as demais frentes mantêm seus espaços reservados.

Para o serviço central, TypeScript com Node.js favorece compartilhar tipos com a interface. Python é uma alternativa se a equipe priorizar processamento documental e bibliotecas de IA. C# também faz sentido se já houver experiência e infraestrutura .NET. Não precisamos empacotar esse serviço no computador de cada colaborador.

## Como integrar a IA

Modelo, API e harness são camadas diferentes: o modelo interpreta e gera conteúdo; a API é uma forma de acessá-lo; o harness coordena contexto, ferramentas e execução. Codex pode ser integrado com seu próprio harness, enquanto modelos Claude também podem ser usados diretamente por API.

| Caminho | O que aproveitamos | O que precisamos avaliar |
| --- | --- | --- |
| API direta com harness próprio | Controle sobre contexto, ferramentas e regras de produto | Construir e manter o ciclo de execução e os adaptadores |
| API com SDK de agentes | Componentes de orquestração e instrumentação | Compatibilidade, limites e dependência do SDK |
| Codex App Server | Integração com conversas, eventos e aprovações do Codex | Distribuição ou hospedagem do runtime, autenticação e adequação às rotinas |
| Claude Agent SDK | Ciclo de agente e ferramentas que também sustentam Claude Code | Processo de execução, permissões e adaptação ao domínio do escritório |

OpenAI disponibiliza acesso por API e um [Agents SDK](https://openai.github.io/openai-agents-python/). O [Codex App Server](https://learn.chatgpt.com/docs/app-server) atende integração em clientes próprios. O [Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk/overview) permite incorporar o agente em aplicações Python e TypeScript. São alternativas a comparar em um caso real; não há fornecedor escolhido.

Minha proposta para o primeiro experimento é comparar uma integração por API com um runtime pronto na mesma tarefa. Para o produto, manter contratos pequenos para geração, busca e execução de ferramentas. Isso facilita futuras mudanças, mas provedores diferem em eventos, contexto, ferramentas e cobrança: trocar exige adaptação e avaliação.

Autenticação, contratação, limites de uso e cobrança precisam ser verificados para o produto escolhido. Não pressupor que uma assinatura individual conceda uso de API ou distribuição para toda a empresa. O [guia inicial da API OpenAI](https://developers.openai.com/api/docs/quickstart) é o ponto de entrada para um primeiro experimento por API.

## Velocidade e operação

Mostrar respostas progressivamente, limitar o contexto ao necessário e carregar histórico por partes são propostas para manter a experiência responsiva. Evitar indexar todo o acervo em cada máquina e manter caches limitados por tamanho e validade.

Comparar abertura do app, memória em repouso e durante uma tarefa, uso de CPU, tamanho instalado, tempo até o primeiro trecho e tempo total. As metas devem ser definidas a partir do computador mais modesto que será atendido.

Sem rede, preferências e rascunhos locais podem continuar disponíveis. Consulta a sistemas e geração por modelos remotos dependem de conexão. Conteúdo corporativo offline depende da política de acesso e revogação.

Antes de distribuir um piloto, definir instalação, atualização assinada, recuperação de versão, suporte e identificação de falhas sem expor conteúdo desnecessário em logs.
