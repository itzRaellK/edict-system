# Sophia e conversas no Início

## Teste da esfera neural em 08/12/2026

Login e chat compartilham a esfera preta com fios e nós em Canvas 2D. Cada tela só define a posição do fundo. A esfera compacta da voz usa a mesma malha, sem desfoque. A revisão reaproveita a distribuição Fibonacci do Friday e define cores e movimentos próprios para os estados que o Edict recebe. [Referência Friday](#referência-friday) · [Estados e representação](16-runtime-catalogo-e-feedback.md#esfera-neural-como-representação-da-sophia).

## Revisão atual: conexão e persistência

Em 01/12/2026, Sophia passou a consumir o edict-backend pelo processo principal Electron. Ela usa persona próxima/calorosa e resposta estruturada; dados específicos dependem dos especialistas disponíveis. O histórico persiste em sophia.conversations/sophia.messages, com dono e contexto separados. Resumos limitam a entrada do modelo sem apagar originais.

A interface acompanha resposta pendente, recupera histórico por demanda e atualiza a conversa de origem após alternar chats. Excluir inativa no banco. Pastas, vínculos e rascunhos passam a persistir no Supabase na revisão de 03/12; o cache da interface é transitório. Encaminhamentos são rascunhos explícitos, ainda sem entrega/notificação.

A densidade vigente é global: 15/12/10 em telas compactas, com os tokens atuais. Os parágrafos sobre agente desconectado, ausência de persistência e medidas iniciais abaixo registram a etapa visual anterior, superada por esta revisão. [Contrato atual](13-sophia-persona-e-contexto.md).

Base visual aprovada pelo usuário em 30/11/2026, com autorização para implementar e reduzir o tamanho das fontes. A primeira interface evoluiu para conexão real com a Sophia e persistência de chats no Supabase, conforme a revisão abaixo. Os estudos seguintes preservam a evolução visual.

## Base visual inicial e histórico de decisões

A [imagem de referência aprovada](../design/sophia/base-inicial.png) fixa a composição contínua, sem caixas aparentes, com cubo desfocado e camada preta atrás dos textos. Os textos da imagem foram considerados grandes; a implementação usa corpo de 13–14 px, controles de 11–13 px e saudação de 16–18 px. Em dispositivos com ponteiro impreciso, a escrita usa 16 px para evitar zoom de entrada e mantém ações com área de toque adequada.

O Início abre na Sophia e permite alternar para Visão geral, que preserva apenas a saudação existente. Timeline, calendário e tarefas ainda não foram implementados. A troca de visualização preserva conversa e rascunho; a navegação não grava uma preferência inicial entre sessões.

O cubo reutiliza o renderizador WebGL existente, com rotação contínua nos três eixos. No Sophia, o blur inicial é de 18 px e a camada preta tem opacidade de 12% nos temas escuros, reduzida para 2% no Light. A opacidade do próprio cubo é de 10% nos escuros e 4,5% no Light para manter a leitura. São tokens ajustáveis, separados do blur de 4 px do login. O estado atual do cubo é repouso, sem simular escuta, pensamento ou resposta de um agente inexistente. A troca de visualização mantém o renderizador e sua orientação; a área oculta deixa de solicitar quadros ao ficar sem dimensões.

Conversas e pastas funcionam somente em memória, dentro da sessão autenticada: criar conversa, escrever/enviar texto para o histórico local da interface, criar pasta, mover conversa, recolher pasta e inativar conversa. A primeira mensagem dá nome à conversa; conversas vazias repetidas são evitadas. A UI não oferece exclusão de pasta, pois o destino de suas conversas ainda não foi definido. Registros inativados deixam de aparecer na sessão; nenhuma exclusão física ou gravação em banco é feita.

Enviar registra apenas o texto do usuário nessa sessão e informa que a Sophia ainda não está conectado. Não há resposta de demonstração, chamada de modelo, execução de tarefa, sincronização, upload ou gravação de chats em localStorage/SQLite/Supabase. Ao sair ou recarregar a aplicação, esse estado é descartado. Credenciais e contratos de autenticação não mudaram.

O compositor cresce até `min(160px, 24dvh)` e depois usa rolagem interna. Enter envia; Shift+Enter quebra linha; composição de texto por IME não dispara envio. O histórico usa área rolável independente, com texto quebrado por largura disponível, sem empurrar o compositor para fora da janela.

A organização lateral começa recolhida em todas as resoluções, abre/fecha em 280 ms e se recolhe ao cruzar para uma tela menor que 900 px. Em telas estreitas, abre como diálogo sobreposto com foco contido e fechamento por Escape; no desktop amplo, integra o mesmo fundo, sem borda ou moldura. A revisão de 01/12/2026 remove a topbar de abas. A sidebar curta flutuante contém Início e, na base, perfil acima de saída vermelha com ícone branco. Notificações e tema ficam na barra da janela, com divisor sutil antes dos controles nativos. O perfil consulta os dados já carregados; notificações continuam sem serviço conectado. Não há controle de som na navegação.

Implementação: [SophiaWorkspace](../../edict-desktop-app/src/components/sophia/SophiaWorkspace.tsx), [compositor](../../edict-desktop-app/src/components/sophia/SophiaComposer.tsx), [organização das conversas](../../edict-desktop-app/src/components/sophia/SophiaConversationList.tsx), [estado da sessão](../../edict-desktop-app/shared/sophia-workspace.ts) e [estilos](../../edict-desktop-app/src/components/sophia/sophia.css).


## Direção informada pelo usuário

- Sophia é o agente do sistema Edict e coordena os demais agentes do sistema.
- A identidade visual da Sophia é o cubo preto translúcido já definido para o Edict.
- O colaborador conversa com Sophia para pedir soluções, tarefas e ações dentro da aplicação.
- A interface precisa permitir criar e excluir conversas e criar pastas para organizá-las.
- Cada usuário deve acessar suas próprias conversas, identificadas por ID.
- Início terá duas visualizações alternáveis: Sophia e a visão geral com timeline, processos fixados, calendário e tarefas.
- Armazenamento somente local e armazenamento central foram levantados. O usuário apontou preferência inicial pelo acesso em qualquer dispositivo e pediu avaliar o crescimento do banco; a distribuição final continua em discussão.

## Referência Friday

Referência fornecida pelo próprio autor: [friday-voice-tutor](https://github.com/itzRaellK/friday-voice-tutor). Foi encontrada uma cópia local em `C:/Dev/Produção/desktop-app-voice-instructor`, cujo remote aponta para esse repositório. A análise foi da cópia local, sem afirmar que corresponde à revisão mais recente no GitHub.

No Friday, `App.tsx` compõe um palco central com `Orb`, `Captions` e `Composer`, acompanhado por `HistoryPanel` recolhível à direita. `Captions` destaca a última troca; `HistoryPanel` apresenta as mensagens da conversa atual e oferece Nova conversa. Esse painel não é, por si só, um organizador de várias conversas e pastas. A organização solicitada para Edict precisa de um desenho adicional.

A adaptação aproveita essa composição, com o cubo do Edict em lugar da esfera, tipografia compacta e as cores existentes. Não transportar automaticamente as funções de estudo de idiomas, traduções, correções, microfone sempre aberto ou integração local do modelo. Texto é o primeiro meio de entrada discutido. Na revisão seguinte, o usuário também pediu estados visuais para escuta, leitura, pensamento e resposta, inspirados no Friday; a integração de voz e seus controles ainda precisam ser detalhados.

## Direção visual aprovada e detalhes de evolução

Dentro da aba Início, um seletor compacto `Sophia | Visão geral` permite alternar as visualizações. Na revisão atual, manter uma única barra superior, com sino e tema separados dos controles nativos por divisor; perfil e saída pertencem à base da sidebar de ícones.

### Revisão: composição contínua, sem caixas aparentes

O usuário rejeitou as marcações de campos e blocos da primeira imagem da Sophia. A direção passa a ser um espaço visual contínuo, como um ambiente no vazio: controles leves sobre o mesmo fundo, sem cards, bordas de campo permanentes, botão grande para Nova conversa ou divisória vertical forte. O painel à direita deve ser objetivo e discreto, deixando a atenção na conversa e na presença do cubo.

O cubo deixa de ocupar uma faixa própria acima das mensagens e passa a compor o fundo da área de conversa. Preservar vidro preto translúcido, cantos abaulados médios e ausência de neurônios ou partículas. Ele continua rotacionando lentamente nos três eixos, com pausa por visibilidade e movimento reduzido. Aplicar blur ao cubo e uma camada preta entre ele e os textos, deixando sua presença pouco visível. Textos, controles e indicadores permanecem nítidos; não aplicar blur ao contêiner que também os contém.

| Ordem das camadas | Responsabilidade |
| --- | --- |
| Fundo | Fundo do tema e cubo animado, desfocado e sem capturar cliques ou foco |
| Acima do cubo | Camada preta translúcida para reduzir a presença do objeto e proteger a leitura |
| Primeiro plano | Histórico e resposta da Sophia, com tipografia legível e rolagem |
| Controles | Compositor e ações; organização de conversas/pastas à direita, com tratamento discreto |

A intensidade do blur, a opacidade da camada preta e a dimensão do cubo serão ajustadas na avaliação visual, sem tratá-las como números já aprovados. Os temas Light e Dark Blue continuam previstos; calibrar o tratamento de fundo por tema para manter o contraste, sem escurecer os textos junto com o cubo.

### Campo de mensagem e respostas extensas

O compositor aparece integrado ao fundo, sem retângulo ou bloco delimitador em repouso. Cresce conforme as linhas digitadas até uma altura máxima proporcional ao espaço disponível. Ao atingir esse limite, o texto passa a rolar dentro do campo; o compositor não toma toda a tela. Preservar um indicador de foco visível durante uso por teclado e uma ação de envio pequena e inequívoca, sem depender de uma borda permanente para comunicar sua função.

A resposta da Sophia fica à frente do cubo, usa largura de leitura limitada e aproveita a altura disponível acima do compositor. Uma resposta longa continua por rolagem, sem corte do conteúdo, fonte minúscula ou expansão que esconda o campo de mensagem. Textos longos precisam de alinhamento adequado à leitura; a legenda central curta do Friday não deve determinar a apresentação de uma resposta inteira. Quebrar linhas extensas e não deixar links ou conteúdos largos provocarem rolagem horizontal da página.

Em telas menores, reduzir espaços e recolher a organização lateral antes de comprometer a leitura. Considerar a altura do compositor e o teclado virtual ao reservar a área rolável. Trocar para Visão geral deve preservar conversa, posição de leitura e rascunho.

### Organização de conversas e pastas

Manter à direita uma lista compacta, recolhível, com Nova conversa, criação de pasta, nomes de pastas/conversas e menus contextuais. Usar o mesmo fundo da área principal, sem moldura de painel, bordas de cards ou divisórias chamativas. Seleção pode usar contraste discreto de texto e marcador pequeno; ações secundárias aparecem no hover e no foco, continuando disponíveis por toque. O tratamento final desses estados ainda será revisado.

### Estados do cubo

O usuário pediu mudanças de cor associadas a ações reais da Sophia, à semelhança do Friday: escutando, lendo, pensando e respondendo. Estado em repouso também deve existir. A mudança atua discretamente na presença e nas bordas do cubo, sempre atrás do blur e da camada preta; não recolorir a aplicação inteira ou criar flashes para cada ação.

A cópia local do Friday possui `idle`, `listening`, `thinking` e `speaking`, com transições graduais; leitura não é um estado separado naquela implementação. Para Edict, diferenciar leitura/processamento de entrada, planejamento, resposta em texto e eventual fala quando essas operações existirem. O nome e a cor final de cada estado ainda serão definidos usando os tokens existentes dos temas. Não copiar automaticamente a paleta do Friday nem introduzir novas cores sem revisão.

Cor não será a única indicação: um rótulo pequeno poderá informar o estado, com significado preservado quando movimento reduzido estiver ativo. A UI deve refletir eventos do serviço responsável. Não mostrar escuta sem captura de áudio real, pensamento após conclusão ou sucesso sem resultado confirmado. A integração de voz e o funcionamento dos agentes continuam fora do estudo visual atual.

O estudo começa em Dark Gray: fundo `#121315`, superfícies `#1C1E20`/`#232628`, texto `#EAEAE7`, secundário `#B6B8B3`, discreto `#90958F`, destaque `#D5C3A5`. Os outros temas devem continuar usando os próprios tokens, sem uma paleta exclusiva para Sophia. Fonte: [tokens da aplicação](../../edict-desktop-app/src/design-system/tokens.css).

Em telas como 1360 × 760, dimensionar cubo, espaços e texto pela largura e altura disponíveis. Em telas estreitas, o painel de conversas pode virar uma sobreposição recolhível. O compositor deve continuar acessível com o teclado virtual; não aplicar zoom forçado. A organização lateral é específica das conversas, sem criar navegação global por sidebar.

A imagem aprovada é um estudo: nomes, conversas e respostas nela exibidos são exemplos visuais. A implementação abre na Sophia, reduz as fontes e começa sem mensagens fictícias. Detalhes de persistência e evolução dos menus permanecem em revisão.

## Armazenamento: alternativas em discussão

| Alternativa | Benefício | Limitação |
| --- | --- | --- |
| Apenas SQLite no desktop | Histórico disponível no computador, inclusive para leitura sem conexão | Não oferece continuidade em outros dispositivos por si só |
| Supabase central | Permite recuperar a mesma conversa após autenticar em outro dispositivo | Requer definir acesso, paginação e disponibilidade sem conexão |
| Supabase central com cache SQLite | Combina continuidade central com recuperação local recente | Exige regras de cache, sincronização e conflitos; não é uma réplica geral dos bancos |

**Proposta para revisão:** Supabase como origem dos chats sincronizados; SQLite para rascunhos e cache limitado no desktop. A conversa estar na interface local não implica que o modelo rode localmente. Acesso ao histórico offline e execução de um agente offline são capacidades diferentes.

Conceitualmente, pastas organizam conversas e cada conversa reúne mensagens individuais. Guardar o texto de cada mensagem com seu vínculo à conversa evita regravar uma transcrição inteira a cada envio e permite carregar o histórico em páginas. Este texto não define nomes de schemas, tabelas, RPCs ou colunas finais; essa modelagem virá antes dos SQLs.

A titularidade deve ser resolvida pelo serviço a partir da sessão autenticada, sem aceitar que o cliente escolha livremente o usuário dono. Isso atende ao pedido de cada pessoa enxergar seus chats sem criar um catálogo manual de permissões por conversa. Escopos administrativos ainda precisam de definição explícita; não presumir que papel admin implica leitura irrestrita das conversas pessoais.

Manter anexos fora do texto do banco, seguindo a escolha anterior de [Backblaze B2](../plans/armazenamento-de-arquivos.md), com referências e autorização na aplicação. Não gravar imagens, áudio ou vídeo em base64 nas mensagens. O provedor de anexos não foi conectado.

O tamanho deve ser estimado pelo volume de usuários, mensagens e tamanho médio do texto, somados a índices e metadados. Acesso paginado e cache limitado controlam o volume carregado, mas não reduzem o histórico total armazenado. A política de retenção continua aberta; não definir descarte automático sem decisão do usuário. Na integração com IA, contexto enviado ao modelo precisa de estratégia própria, pois guardar todo o histórico não exige reenviar todas as mensagens a cada resposta.

Sincronização futura precisa tratar identificadores estáveis, tentativas repetidas sem duplicação, falhas, alterações concorrentes e troca de conta. A precedência entre edições ainda não foi escolhida. Sem conexão, pode ser possível guardar um rascunho; isso não autoriza simular resposta de IA ou execução de uma tarefa.

## Exclusão e auditoria

Excluir uma conversa ou pasta seguirá o padrão universal de exclusão lógica: `status` (`active`/`inactive`), `created_at`, `created_by`, `updated_at`, `updated_by`, `inactivated_at`, `inactivated_by`. Hard delete permanece exclusivo de admin, com evento em audit; audit é imutável e possui regras próprias.

Ainda definir o que acontece com as conversas ao inativar uma pasta: mover para fora dela ou inativar junto. Não executar cascatas por suposição. A retenção de histórico e a relação com eventos de audit também precisam de detalhamento; o texto integral das conversas não deve ser duplicado indiscriminadamente no audit.

Recolher o painel apenas muda a interface e não exclui conversas. A navegação por abas foi substituída pela sidebar em 01/12/2026; a saída da conta usa o vermelho existente `--color-close` (`#C33E54`) com ícone branco em qualquer tema.

## Sophia e os demais agentes

Sophia recebe a solicitação e coordena agentes especializados conforme o contexto e as ferramentas autorizadas. A coordenação deve usar o [harness existente](../harness/readme.md) e preservar o acesso do usuário em cada execução; delegar não amplia permissões.

A interface deve diferenciar pedido recebido, execução, conclusão e erro. Uma resposta textual do modelo não comprova que uma tarefa foi criada ou alterada: o resultado precisa vir da ferramenta responsável. O estado visual do cubo deve acompanhar esses eventos reais. Credenciais de provedores e integrações permanecem no serviço autorizado, fora do renderer e das mensagens.

O nome Sophia e seu papel estão definidos como direção de produto. Os agentes especializados, os adaptadores de IA, o serviço de coordenação e a persistência dos chats ainda serão implementados. A implementação inicial altera somente a interface e seu estado de sessão; não cria tabelas nem conecta provedores.

Revisão visual posterior em 01/12/2026: o [componente comum da aplicação](10-componentes-visuais-e-acesso.md) mantém o mesmo fundo de Configurações e da barra. O cubo da Sophia volta a ficar perceptível: blur de 12 px e opacidade de 70% nos escuros, 24% no Light; camada preta restrita à região do cubo, com bordas suaves. Esses valores substituem os 18 px, 10%/4,5% e o véu sobre toda a página descritos anteriormente. Texto em cinzas neutros/acentos próprios, sem mensagens verdes.


Revisão da densidade: a escala central de `design-system/density.css` usa saudação 15 px, identificação/subtítulos 12 px e mensagens/compositor 10 px quando a janela tem até 1366 px de largura ou 768 px de altura. Redimensionar preserva o rascunho da conversa; cores/blur e comportamento do cubo continuam por tema. [Contrato compartilhado](10-componentes-visuais-e-acesso.md).

## Chat, legibilidade e espera — 02/12/2026

Interface atualizada no desktop: mensagens do usuário alinhadas à direita e respostas da Sophia à esquerda, em uma única coluna de conversa compartilhada com o compositor. Textos longos continuam com quebra e rolagem na região do histórico; preservar densidade e composição sem caixas aparentes. Mensagens usam a cor principal de texto do tema. A espera aparece como mensagem da Sophia com três pontos e anúncio acessível, alinhada no mesmo contêiner; não há aviso avulso deslocado. Animação respeita movimento reduzido.

O cubo mantém forma/blur/rotação e recebe opacidade .09 no Light e .38 nos modos escuros, exclusivamente no palco Sophia; não altera o cubo do login. As fontes estruturadas continuam no contrato/histórico e no controle de referências do backend, mas seus nomes técnicos não aparecem abaixo da fala. Rascunhos de encaminhamento continuam explicitamente marcados como não enviados.

Validação: build e quatro cenários Electron aprovados, incluindo alinhamento, recuperação de histórico, mensagens longas, contraste nos três temas e viewport 360 px. Capturas em .cache/screenshots/sophia-chat-aligned-{light,dark-gray,dark-blue,mobile}.png usam apenas fixtures locais. Persona de saudação atualizada, validada separadamente com identidade fictícia e publicada na release 20261202-nav-chat-93a942ccfb76 após aprovação explícita.

## Organização sem expansão de linhas — revisão de 02/12/2026

Implementada, validada e publicada com aprovação explícita no backend, imagem `20261202-nav-updates-5eb8b703999e`. Checkpoint 1f15073 enviado à main antes da publicação.

Cada linha de conversa tem ações sobrepostas à direita: três pontos e lixeira, com fade da cor do tema sobre o título. Aparecem no hover/foco e ficam disponíveis em toque; não acrescentam campos abaixo da linha nem alteram sua altura. Três pontos abre Modal global estreito para escolher pasta e confirmar Mover, ou acessar a exclusão. Alterar o seletor não move a conversa até confirmar. Lixeira abre a confirmação diretamente. Modais de pasta/conversa/exclusão têm largura narrow de 320 px, altura confirm fixa e limite de viewport; sem scroll em conteúdo curto. Listas reservam espaço aos contornos de foco e o foco retorna ao controle de origem ou a Criar pasta se ele estiver oculto/removido.

Pastas abrem/recolhem com transição de altura, opacidade e seta em 280 ms, usando o movimento reduzido global. Conteúdo recolhido fica inert e fora da navegação por teclado. Não usar hidden imediato para encerrar uma transição.

Regra corrigida explicitamente pelo usuário: excluir pasta/grupo também exclui suas conversas. Nunca devolver as conversas para Conversas recentes. A confirmação explica a consequência e permite cancelar; respostas em andamento impedem concluir. Conversas externas ao grupo permanecem. Se o grupo ativo era o último, a interface abre uma conversa vazia após concluir.

As pastas/vínculos continuam locais à sessão; o cliente reúne IDs das conversas do grupo e solicita uma única exclusão lógica transacional no backend, até 1000 IDs únicos. O dono vem da sessão, não do cliente. A API bloqueia IDs de outros donos, inexistentes e conversas em execução antes de alterar qualquer linha. Revalida acesso após os locks e utiliza os metadados/audit existentes. Retry de lote já inativado é idempotente. Só após sucesso a interface remove o grupo; em falha, mantém grupo/conversas e permite tentar novamente. Conversas locais vazias não exigem linha no banco.

A ponte reutiliza inactivate com lista de IDs, sem novo canal genérico ou acesso a SQL. Reabrir o desktop é necessário para carregar a validação de transporte atualizada; a interface pode atualizar por HMR em dev, mas o processo principal não. API/worker atualizados; reabrir o desktop antes de usar a exclusão de grupo. Não há DDL novo.

Validações: build; dez testes de transporte/sessão; 40 testes backend (Redis externo skip); onze verificações do backend contra o Supabase com rollback integral de fixtures/audit/grant temporário. Cenário Electron cobre modais sem rolagem, ausência de deslocamento ao abrir opções, mover só ao confirmar, cancelar/excluir, falha de lote mantendo o grupo, exclusão das conversas e preservação das externas. Captura: .cache/screenshots/sophia-delete-folder-compact-light.png. Validação específica de animação/movimento reduzido realizada separadamente.

## Direção de feedback — 03/12/2026

Estados/movimento/cor do cubo foram refinados com a lógica do Friday, preservando identidade e legibilidade. Envio/fila confirmada usam atenção; execução confirmada usa processamento; resposta nova tem entrada suave, pulso curto e som próprio, deduplicados por pedido. Erros usam sinal breve e a preferência de som/movimento reduzido continua válida. Histórico não repete avisos; resposta em outra conversa não altera o cubo da conversa atual. As duas saudações usam só o primeiro nome. A cobertura e a evolução proposta do runtime estão em [runtime, catálogo e feedback](16-runtime-catalogo-e-feedback.md); ferramentas/subagentes ainda dependem de eventos reais para exibir etapas específicas.


## Persistência e memória — 03/12/2026

A limitação anterior de pastas/vínculos apenas na sessão foi substituída. Pastas, conversas, mensagens enviadas e memórias ficam no Supabase, por dono; o rascunho em digitação fica só na janela, sem persistência (decisão de 04/12/2026); backend comum e cache temporário na interface. O modal Memórias abre pelo botão de ação no cabeçalho do painel de conversas e permite salvar manualmente, revisar/editar e esquecer. Sugestões da Sophia mostram Guardar na memória/Descartar; só após confirmação ficam disponíveis em outros chats. Não gravar automaticamente tudo que a pessoa disse.

Seletores de pasta pesquisam no servidor em 20, listas em 100. Exclusão da pasta resolve todas as conversas no servidor, inclusive as não carregadas. Rascunhos não são salvos enquanto a pessoa digita: ficam apenas no estado da janela, por conversa, e se perdem ao sair ou fechar o app. Sem suporte offline durável. Detalhes, estado e medições: [persistência e memória](17-persistencia-e-memoria-sophia.md). Reabrir o desktop carrega os novos canais da ponte.


## Exclusão física — correção de 03/12/2026

O usuário corrigiu o comportamento: Excluir conversa/pasta apaga definitivamente mensagens, resumo, conversa e pasta pertinente. Memórias independentes permanecem; só o vínculo à origem fica nulo. Confirmações avisam a exclusão definitiva e preservação de memórias, em modal compacto. Interface remove os textos do cache após sucesso. Respostas pendentes bloqueiam a operação. Atualização substitui a exclusão lógica descrita nas etapas anteriores; não purga retroativamente registros antigos.


Revisão de histórico de 03/12/2026: até 20 mensagens por chamada, preservando pares (um lote pode ter 19 quando existe pergunta pendente). A interface carrega páginas anteriores ao rolar para cima, sem botão; mantém a posição de leitura, bloqueia chamadas simultâneas e ignora respostas de outra conversa. Cursor por turno, sem buscar todo o histórico. Listas de conversas continuam com limite 100; contexto do modelo e memórias não mudam. Os benchmarks anteriores com 100 mensagens descrevem a configuração da medição original.


Revisão de 03/12: Memórias da Sophia abre página com abas Pessoais/Escritório, pesquisa, filtro, tabela paginada e editor extenso, sem modal de gerenciamento. Exclusão de chat/pasta atenua o histórico, mostra Excluindo… e ícone girando na linha, usa sons de início/conclusão/erro e não mantém confirmação bloqueando a tela durante o pedido. Falha restaura título/conteúdo e permite retentar. Movimento reduzido mantém indicação estática. Ver documento 18.


## Progresso visível na conversa

A mensagem em andamento mostra o estado confirmado pelo envio ou pelo worker da Sophia. Para PDF, a leitura e a conferência exibem páginas concluídas sobre o total, informado pelo processamento do arquivo. A consulta do desktop acorda a cada mudança real de progresso ou ao concluir a execução. O indicador desaparece com a resposta ou com a falha, respeitando a conversa e o pedido de origem. Os sons continuam ligados ao envio e ao resultado, sem repetição a cada lote.

## Entrada do histórico (22/12/2026)

O histórico e a saudação surgem com leve subida e opacidade (420 ms), uma vez por conversa: ao abrir o Edict, quando o histórico chega e ao trocar de conversa. Buscar mensagens anteriores e respostas novas não repetem o efeito; a resposta nova mantém a própria chegada. Com movimento reduzido, não há animação. A saudação só aparece quando a conversa é sabidamente vazia: uma conversa salva, depois que o histórico chega vazio, e a conversa local, depois da primeira resposta da lista. Assim, ao abrir, a conversa local provisória não mostra a saudação antes de ser trocada pela última conversa salva. Enquanto isso, o histórico mostra um skeleton escrito como texto (`SophiaHistorySkeleton`: duas trocas, a mensagem da pessoa à direita e parágrafos da Sophia à esquerda com a última linha mais curta, barras da espessura de uma linha na altura de linha das mensagens, sem rótulos, esmaecendo para baixo e surgindo depois de 180 ms) e o painel de conversas mostra seis títulos em skeleton até a primeira resposta da lista, com anúncio acessível e sem texto de carregamento visível.
