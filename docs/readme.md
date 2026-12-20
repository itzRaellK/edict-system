# Edict

A aplicação reúne o trabalho dos colaboradores e o apoio de agentes de IA em desktop, web e mobile, com uma base compartilhada. O desenvolvimento começou pelo desktop. Harness e integrações, incluindo MCP onde fizer sentido, permitirão acessar as ferramentas e informações autorizadas para cada usuário. A [apresentação do projeto](../README.md) fica na raiz do repositório.

## Descoberta do produto

Em 30/11/2026, o [schema users](database/supabase/users/readme.md) foi recriado no Supabase após autorização do usuário, com onze tabelas, cinco funções, 22 triggers e sete SQLs de criação conferidos. A conta Auth foi preservada e o perfil administrador solicitado foi configurado; permissões operacionais de usuários e audit permanecem em desenvolvimento. Geo foi implantado com 27 UFs e 5.571 cidades oficiais do IBGE, sem base global de CEPs. A função legada `public.count_records` foi mantida, mas precisa de revisão por depender de views antigas removidas. O checkpoint anterior está registrado; a interface abre Início na Sophia após validar o próprio perfil, com a base visual aprovada e conversas somente na sessão, sem provedor de IA conectado.

Registro inicial em 26/11/2026. Estamos explorando possibilidades; as propostas abaixo ainda dependem da rotina, da infraestrutura e das prioridades do escritório.

| Documento | Conteúdo |
| --- | --- |
| [Visão e possibilidades](application/00-visao-e-possibilidades.md) | Problema, capacidades possíveis e proposta de primeiro piloto |
| [Arquitetura e tecnologias](application/01-arquitetura-e-tecnologias.md) | Desktop, serviço central, linguagens e opções de integração com IA |
| [Plataformas e prioridade](platforms/readme.md) | Desktop primeiro, web e mobile futuros, com base compartilhada |
| [Perguntas e decisões](application/02-perguntas-e-decisoes.md) | Informações que precisamos levantar e decisões em aberto |
| [Esteira completa do escritório](flows/readme.md) | Mapa de atendimento, qualidade, setores, controladoria e financeiro |
| [Base jurídica](knowledge/readme.md) | Fontes, vigência, jurisdição, atualização e orientação dos colaboradores |
| [Eventos e automações](harness/eventos-e-automacoes.md) | Gatilhos de trabalho, execução de ferramentas e navegador desktop |
| [Comercial externo e captação](application/03-comercial-externo-e-captacao.md) | Leads, clientes, origem comercial, documentos e possíveis demandas |
| [Documentação do cliente e Drive](application/04-documentacao-do-cliente-e-drive.md) | Recebimento de arquivos, identificação e estrutura do Drive compartilhado |
| [Comercial online e externo](application/05-comercial-online-e-integracao-com-externo.md) | Continuidade do atendimento, agendamentos e possibilidade de escuta no 3C |
| [Transcrição e síntese das chamadas](application/06-transcricao-e-resumo-de-chamadas.md) | ElevenLabs, registro breve da conversa e feedback ao colaborador |
| [Visita externa e contexto para análise](application/07-visita-externa-documentos-e-contexto.md) | Coleta, organização por unidade, transcrições e preparação de possíveis demandas |
| [Supabase e SQLite](database/readme.md) | Dados centrais, segredos e conteúdo local |
| [Arquivos e Backblaze B2](plans/armazenamento-de-arquivos.md) | Separação entre arquivos e cadastros, regiões e relação com o Drive |
| [Ramos e acessos](plans/organizacao-e-acessos.md) | Organização configurável e contexto do colaborador |
| [Sistema de tarefas](plans/tarefas.md) | Demanda, processo e tarefa; pessoas, datas e tarefas que movem o processo (em discussão) |
| [Etapas dos processos](plans/etapas-dos-processos.md) | Página Etapas, protocolos e resultados, análise e nova tabela de Peças (em espera) |
| [Usuários e permissões](database/supabase/users/readme.md) | Proposta de tabelas e colunas para revisão antes dos SQLs |
| [Início e navegação](application/04-inicio-e-navegacao.md) | Sidebar de ícones, barra da janela, temas, feedbacks e evolução do pós-login |
| [Secrets em conjunto](application/11-secrets-em-conjunto.md) | Cadastro atômico de várias credenciais por integração e exemplo Backblaze |
| [Componentes visuais e acesso](application/10-componentes-visuais-e-acesso.md) | Superfície única, texto neutro, modal compacto, filtros e login memorizado |
| [Tabelas e filtros](application/09-tabelas-e-filtros.md) | Componentes reutilizáveis, lotes 100/50 e páginas de configurações por demanda |
| [Sophia e conversas](application/08-sophia-e-conversas.md) | Agente coordenador, duas visualizações do Início e alternativas para histórico de chats |
| [Exclusão e auditoria](plans/exclusao-e-log-de-movimentacoes.md) | Soft delete nas tabelas de negócio e hard delete por admin com registro em audit |
| [Geografia e CEP](database/supabase/geo/readme.md) | Estados/cidades oficiais, identificação por código IBGE e consulta de CEP sob demanda |
| [Integrações e secrets](database/supabase/integrations/readme.md) | Cadastro mínimo de secrets no Vault e metadados de estado/autoria |
| [Schema audit](database/supabase/audit/readme.md) | Eventos automáticos imutáveis de movimentações, erros e gastos por aplicação/funcionalidade |
| [Harness do agente](harness/readme.md) | Contexto, execução de ferramentas, permissões e avaliação |
| [Integrações e MCP](mcp/readme.md) | Quando usar MCP e como conectar sistemas |
| [Skills e procedimentos](skills/readme.md) | Procedimentos reutilizáveis e conhecimento aprovado |

Os documentos distinguem requisitos confirmados, hipóteses e propostas. As referências técnicas ficam próximas dos assuntos que sustentam. Nas próximas conversas, atualizar o tópico correspondente e registrar decisões em [Perguntas e decisões](application/02-perguntas-e-decisoes.md).

Conduzir a descoberta com um assunto de cada vez e perguntas apenas sobre o tópico em discussão, conforme preferência do usuário. A lista de pendências serve como registro interno, sem apresentar vários temas simultaneamente na conversa.

Após a descoberta, em 27/11/2026 o usuário autorizou iniciar a aplicação desktop e escolheu Electron e TypeScript. O código e a documentação técnica estão em [edict-desktop-app](../edict-desktop-app/readme.md). O checkpoint atual inclui autenticação Supabase, interface própria, três temas por clique, esfera adaptada diretamente do Friday, efeitos sonoros, rascunhos SQLite por conta e o contrato inicial do harness. Os espelhos estruturais seguem pastas por schema e sete SQLs numerados, sem dados pessoais ou migrations permanentes.

Web e mobile permanecem reservados em seus diretórios. Provedores reais, permissões corporativas, integrações MCP, arquivos Backblaze e automações da esteira continuam pendentes. A base atual não executa rotinas jurídicas ou financeiras nem gera respostas de IA para os usuários.
