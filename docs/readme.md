# Documentação do Edict

A [apresentação do projeto](../README.md) e as [regras vigentes](../AGENTS.md) ficam na raiz. A documentação técnica de cada aplicação fica junto do código: [desktop](../edict-desktop-app/readme.md) e [backend](../edict-backend/readme.md).

| Pasta | O que guarda |
| :--- | :--- |
| [application](#application) | Como cada parte da aplicação funciona e as decisões que a sustentam |
| [database](database/readme.md) | Espelhos SQL e readmes de cada banco e schema |
| [plans](#plans) | Planos, diagnósticos e experimentos, executados ou em aberto |
| [skills](skills/readme.md) | Procedimentos do repositório para pessoas e agentes |
| [reference](#reference) | Material de apoio: imagens, modelos, esteira do escritório, base jurídica, MCP e plataformas |

Os documentos distinguem o que está implementado, o que foi decidido e o que ainda é proposta. Quando uma decisão mudar, atualize o documento do assunto e o [AGENTS.md](../AGENTS.md); o registro antigo fica no [histórico de decisões](application/31-historico-de-decisoes.md).

## application

| Documento | Assunto |
| :--- | :--- |
| [00 · Visão e possibilidades](application/00-visao-e-possibilidades.md) | Problema, capacidades e primeiro piloto |
| [01 · Arquitetura e tecnologias](application/01-arquitetura-e-tecnologias.md) | Desktop, serviço central e integração com IA |
| [02 · Perguntas e decisões](application/02-perguntas-e-decisoes.md) | Levantamentos e decisões do projeto |
| [03 · Comercial externo](application/03-comercial-externo-e-captacao.md) | Leads, clientes e origem comercial |
| [04 · Documentação do cliente](application/04-documentacao-do-cliente-e-drive.md) | Recebimento e organização de arquivos |
| [05 · Comercial online](application/05-comercial-online-e-integracao-com-externo.md) | Continuidade entre online e externo |
| [06 · Transcrição de chamadas](application/06-transcricao-e-resumo-de-chamadas.md) | Síntese das chamadas comerciais |
| [07 · Visita externa](application/07-visita-externa-documentos-e-contexto.md) | Coleta de documentos e contexto para análise |
| [08 · Sophia e conversas](application/08-sophia-e-conversas.md) | O Início com a Sophia |
| [09 · Tabelas e filtros](application/09-tabelas-e-filtros.md) | Componentes de tabela, filtros e paginação |
| [10 · Componentes visuais](application/10-componentes-visuais-e-acesso.md) | Superfície, modais, botões, cache e acesso |
| [11 · Secrets em conjunto](application/11-secrets-em-conjunto.md) | Cadastro de credenciais por integração |
| [12 · Backend de execução](application/12-backend-de-execucao.md) | API, worker e fila para as três plataformas |
| [13 · Persona e contexto da Sophia](application/13-sophia-persona-e-contexto.md) | Tom, entradas, respostas e contexto |
| [14 · Backend local](application/14-ambiente-backend-local.md) | Docker, conexões e capacidade |
| [15 · Pesquisa organizacional](application/15-pesquisa-organizacional-sophia.md) | Quem é quem no escritório |
| [16 · Runtime e feedback](application/16-runtime-catalogo-e-feedback.md) | Catálogo de capacidades e feedback visual |
| [17 · Persistência e memória](application/17-persistencia-e-memoria-sophia.md) | Conversas, pastas e memórias no banco |
| [18 · Memórias pessoais e do escritório](application/18-memorias-pessoais-e-do-escritorio.md) | Alcance e gestão das memórias |
| [19 · Documentos e acervo](application/19-documentos-e-acervo.md) | Pasta do cliente, leitura e busca |
| [20 · Memórias e treinamentos](application/20-memorias-e-treinamentos.md) | Os quatro tipos de conhecimento |
| [21 · Contrato dos agentes](application/21-contrato-de-subagentes.md) | Execução comum dos agentes |
| [22 · Diagnóstico de organização](application/22-diagnostico-de-organizacao.md) | Revisão da organização do Edict |
| [23 · Voz da Sophia](application/23-voz-da-sophia.md) | Ativação, transcrição e fala |
| [24 · Pedidos em paralelo](application/24-pedidos-em-paralelo.md) | Até três pedidos por conversa |
| [25 · Contrato de cadastros](application/25-contrato-universal-de-cadastros.md) | Escritas da Sophia com proposta e confirmação |
| [26 · Administrador de Contexto](application/26-administrador-de-contexto.md) | Retrato de uma pessoa para a Sophia |
| [27 · Pseudonimização](application/27-pseudonimizacao.md) | Números pessoais fora dos provedores |
| [28 · Privacidade e LGPD](application/28-privacidade-e-lgpd.md) | Aviso de privacidade e histórico de acessos |
| [29 · Peças](application/29-pecas.md) | Criação e correção de petições |
| [30 · Agentes](application/30-agentes.md) | Catálogo e estrutura dos agentes |
| [31 · Histórico de decisões](application/31-historico-de-decisoes.md) | Decisões anotadas até 30/12/2026 |
| [32 · Início e navegação](application/32-inicio-e-navegacao.md) | Sidebar, barra da janela e temas |
| [33 · Editor de documentos](application/33-editor-de-documentos.md) | ONLYOFFICE e presença |

## plans

| Assunto | Documentos |
| :--- | :--- |
| Sophia e agentes | [Avaliação da arquitetura de IA](plans/avaliacao-da-arquitetura-de-ia.md) · [Auditoria dos agentes](plans/auditoria-dos-agentes.md) · [Diagnóstico do Agente de Registros](plans/diagnostico-agente-de-registros.md) · [Experimento de conhecimento organizacional](plans/experimento-conhecimento-organizacional.md) · [Enriquecimento de contexto](plans/enriquecimento-de-contexto-do-modelo.md) · [Desempenho dos pedidos](plans/desempenho-dos-pedidos-da-sophia.md) · [Idempotência dos pedidos](plans/idempotencia-dos-pedidos.md) · [Leitura de links](plans/leitura-de-links.md) · [Subagente de auditoria](plans/subagente-de-auditoria.md) |
| Documentos | [Pipeline documental integrado](plans/pipeline-documental-integrado.md) · [Avaliação da etapa 9](plans/avaliacao-etapa-9.md) · [Diagnóstico dos agentes documentais](plans/diagnostico-agentes-documentais.md) · [Diagnóstico do armazenamento documental](plans/diagnostico-armazenamento-documental.md) · [Limites do contexto documental](plans/limites-e-persistencia-do-contexto-documental.md) · [Armazenamento de arquivos](plans/armazenamento-de-arquivos.md) · [OCR local e tarjas](plans/ocr-local-tarjas.md) |
| Modelos e custos | [Modelo local em GPU](plans/modelo-local-em-gpu.md) · [Controle dos pods](plans/controle-dos-pods.md) · [Diagnóstico de custos de IA](plans/diagnostico-de-custos-de-ia.md) · [Custo e tempo por ação](plans/custo-e-tempo-por-acao.md) |
| Processos e trabalho | [Tarefas](plans/tarefas.md) · [Etapas dos processos](plans/etapas-dos-processos.md) · [Peças pela Sophia](plans/pecas-pela-sophia.md) · [Conversas](plans/central-de-contatos.md) |
| Acesso | [Revisão de Usuários](plans/revisao-de-usuarios.md) · [Permissões e papéis](plans/permissoes-e-papeis.md) · [Último acesso a Configurações](plans/acesso-a-configuracoes.md) · [Proteção do próprio papel](plans/protecao-do-proprio-papel.md) |
| Plataforma | [Padrão de falhas e observabilidade](plans/padrao-de-falhas-e-observabilidade.md) · [Exclusão e auditoria](plans/exclusao-e-log-de-movimentacoes.md) · [Fila de processamento](plans/fila-de-processamento.md) · [Organização e acessos](plans/organizacao-e-acessos.md) |

## reference

| Pasta | O que guarda |
| :--- | :--- |
| [assets](reference/assets/) | Marca e imagens do README (refeitas por `edict-desktop-app/scripts/readme-media`) |
| [archives](reference/archives/) | Modelos LOAS em Word e os prompts de criação e revisão que originaram os guias de peças |
| [flows](reference/flows/readme.md) | Esteira do escritório: atendimento, previdenciário, consumidor e trabalhista, controladoria e financeiro |
| [knowledge](reference/knowledge/readme.md) | Proposta da base jurídica: fontes, vigência e jurisdição |
| [mcp](reference/mcp/readme.md) | Quando usar MCP e a configuração do MCP do Supabase |
| [platforms](reference/platforms/readme.md) | Escopo de desktop, web, mobile e da base compartilhada |
