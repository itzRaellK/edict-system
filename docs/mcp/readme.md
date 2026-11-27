# Integrações com ferramentas e MCP

MCP é um protocolo para conectar aplicações de IA a servidores que oferecem ferramentas, recursos e prompts. A arquitetura distingue host, clientes e servidores; o protocolo não determina a lógica do agente. Ver [arquitetura oficial do MCP](https://modelcontextprotocol.io/docs/learn/architecture).

## Quando usar

Proposta: usar MCP quando houver um conector adequado ou quando uma integração precisar ser reutilizada por diferentes agentes. Uma função interna ou uma API HTTP pode ser mais simples para uma ferramenta usada apenas neste app.

O harness continua responsável pela execução e pelo contexto. A autorização pertence aos serviços que acessam os dados. Adotar MCP não concede acesso automaticamente nem substitui as regras de cada sistema.

## Candidatos a integração

| Ferramenta ilustrativa | Resultado esperado | Informação necessária |
| --- | --- | --- |
| Buscar procedimentos | Trechos e referências autorizadas | Onde estão os documentos e quem os acessa |
| Consultar uma demanda | Situação e dados permitidos | Sistema, API e identidade do colaborador |
| Preparar documento | Rascunho baseado em modelo aprovado | Formatos e modelos utilizados |
| Criar uma tarefa | Registro criado e identificador | Destino, campos e política de confirmação |
| Acompanhar chamadas do comercial online | Dados autorizados da chamada e, se disponível, conteúdo para documentação | Identificar o produto 3C, versão, acesso ao áudio e modo de integração |
| Transcrever com ElevenLabs | Texto da chamada com falantes e referências temporais conforme a modalidade | Áudio disponível, modalidade e associação dos participantes |
| Organizar materiais da visita no Drive | Arquivos identificados e nomeados na pasta autorizada do cliente por unidade, com criação de pasta quando necessário | Hierarquia existente, padrão de nomes, credenciais e confirmação do destino |
| Automatizar tarefas em portais de tribunais | Navegação e operações autorizadas por navegador local Chromium e Selenium no desktop | Portais e tarefas escolhidos, autenticação, dependências e evidência de conclusão |
| Receber comunicações da controladoria | Mensagens administrativas e intimações relacionadas ao cliente e processo corretos | Caixas, canais, autenticação e regras de identificação |
| Consultar a base jurídica | Trechos com fonte, versão e contexto de aplicabilidade | Fontes oficiais, jurisdições, atualização e revisão |
| Acompanhar cobranças e avisos | Situação financeira conferida e comunicação pertinente | Integração Asaas, canal de WhatsApp e regras de cobrança |

Nenhuma integração foi implementada ou teve seu mecanismo definido. Google Drive compartilhado, 3C e Asaas foram citados no fluxo. A exploração atual inclui o [comercial online e externo](../application/05-comercial-online-e-integracao-com-externo.md). Para o 3C, o escopo pedido é escuta e documentação; não inclui controle de chamadas. A necessidade de MCP será avaliada separadamente da disponibilidade de APIs, eventos ou áudio.

ElevenLabs foi indicada pelo usuário para transcrição; resumo e feedback compõem uma etapa posterior de análise. Ver [transcrição e síntese](../application/06-transcricao-e-resumo-de-chamadas.md). Não há exigência de usar MCP para transmitir áudio nem seleção do modelo que fará a análise.

O usuário também deseja processar materiais enviados pelo externo e consolidar o contexto do cliente para análise. Identificação documental, transcrição e ferramentas do Drive terão responsabilidades distintas. Ver [visita externa e contexto](../application/07-visita-externa-documentos-e-contexto.md). Nenhum servidor MCP ou modelo de leitura de documentos foi escolhido para esse fluxo.

Backblaze B2 foi definido para os arquivos da nova arquitetura, com referências no Supabase. Desktop, web e mobile terão base comum e capacidades próprias; o desktop é a primeira frente. A automação Selenium pertence ao componente local do desktop e pode ser exposta ao agente por uma ferramenta controlada, sem obrigar o uso de MCP. Ver [plataformas](../platforms/readme.md) e [desktop](../platforms/desktop/readme.md).

As integrações a explorar agora cobrem a [esteira completa](../flows/readme.md), com atuação transversal da controladoria e do financeiro. Os [eventos de negócio](../harness/eventos-e-automacoes.md) devem criar tarefas rastreáveis, sem confundir recebimento de comunicação com tratamento concluído, preparação com protocolo ou resultado favorável com pagamento.

## Execução central ou local

Preferir conectores centrais para dados corporativos: facilita atualizar, proteger credenciais e aplicar regras de acesso. Um componente local pode ser necessário para arquivos escolhidos pelo colaborador ou aplicações sem API, com escopo restrito à tarefa.

Não pressupor acesso irrestrito ao disco ou automação geral da tela. Conectores locais acrescentam instalação, atualização e suporte em cada computador e precisam justificar esse custo.

## Contrato de uma ferramenta

Definir finalidade, argumentos, retorno, autenticação, escopo, limites, timeout e comportamento em falhas. Para gravações, incluir identificação da operação e prevenção de duplicação.

O serviço deve obter a identidade de credenciais validadas, sem aceitar como autorização um setor, unidade ou usuário informado pelo modelo. Disponibilizar apenas servidores aprovados para o produto e versionar as integrações.
