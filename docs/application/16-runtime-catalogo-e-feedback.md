# Runtime, catálogo e feedback da Sophia

> **Atualização de 05/12/2026 (decisão do usuário):** nesta fase de desenvolvimento não há permissões nem travas por papel. Foram removidos `users.permissions`, `users.role_permissions`, `settings.manage`, `sophia.run`, `sophia.train`, `leads.manage`, `commercial_*.access`, `is_admin()`, `admin_access` e `settings_access`. Todo usuário ativo logado usa todas as páginas, vê inativos e exclui; a única checagem é `users.require_session()` / `users.session_access`. Menções a permissões ou admin neste documento são históricas. Regra vigente no AGENTS.md.

Direção registrada em 03/12/2026 a pedido do usuário. Este documento separa o estado observado da proposta para implementação futura. O feedback visual/sonoro foi aplicado no desktop nesta revisão; a ampliação do runtime permanece em desenho. Banco e serviços não foram alterados nesta etapa.

## Estado observado no código

- Sophia: agents/flows.ts monta cada chamada com persona, nome autenticado, resumo/trechos recentes da conversa, contexto profissional atual e resultados já obtidos. Não envia o histórico inteiro sem limite. A política atual usa até oito turnos recentes, limitada também a 24 mil caracteres; trechos anteriores viram resumo incremental e os originais permanecem no banco. O resumo pode perder detalhes; há ferramenta de pesquisa na conversa.
- O catálogo enviado à Sophia contém somente id, tipo e descrição das capacidades registradas: organization e conversation_history; a revisão de persistência de 03/12 acrescentou personal_memory e memory_suggestion. Não injeta o prompt completo de todos os especialistas na coordenação.
- organization recebe seu objetivo, instruções próprias, referências verificadas e resultados das ferramentas. Seus contratos de entrada e catálogo de ferramentas são fornecidos nas chamadas desse especialista. Ainda são registros definidos em código; não há descoberta universal de skills ou carregamento automático de docs/skills.
- O worker consome execuções da conversa Sophia e um cron técnico de limpeza. O contrato atual RunTask exige conversa. Não há esteira independente de análises jurídicas, resultado reutilizável de análise ou entrega automática entre pessoas. Encaminhamentos atuais são rascunhos não enviados.
- O chat usa submit no envio, reply na chegada de resposta e error em falhas. Os sinais são sintetizados pelo componente global de experiência, sujeitos à preferência de som e disponibilidade do áudio. Há deduplicação por conversa/pedido: consultar status ou reabrir histórico não repete o aviso. O cubo distingue atenção ao compositor/envio/fila, processamento confirmado, conclusão e erro. Ainda não há eventos detalhados de ferramentas/subagentes ou streaming parcial do texto.

## Direção confirmada

A execução de trabalho deve existir independentemente da Sophia e da janela de chat. Um colaborador pode deixar uma tarefa; o código agenda e executa o especialista responsável, guarda o resultado e segue a regra da etapa. A Sophia pode iniciar esse trabalho, consultar seu andamento ou utilizar um resultado pronto quando alguém perguntar. A aplicação não precisa passar todas as tarefas pelo modelo coordenador.

A base é um fluxo de código reutilizável, com adaptadores de entrada para chat, tarefa, cron ou evento autorizado. O mesmo especialista e as mesmas ferramentas devem servir a essas entradas. Cada negócio conserva suas etapas e critérios; não criar um agente ou uma persona para cada chamada de função.

```mermaid
flowchart LR
  A[Chat, tarefa, cron ou evento] --> B[Validar e preparar execução]
  B --> C[Resolver capacidade e contexto]
  C --> D[Fila e worker]
  D --> E[Fluxo de código]
  E --> F[Subagentes, skills e ferramentas]
  F --> G[Guardar resultado e arquivos]
  G --> H[Aplicar regra de encaminhamento]
  H --> I[Atualizar tarefa, avisar pessoa ou responder no chat]
```

A Sophia participa como coordenadora da conversa quando necessário. Etapas determinísticas — localizar um arquivo, gravar um resultado ou encaminhar para um responsável definido — podem ser executadas diretamente pelo código. Um fluxo pode chamar outros fluxos.

## Catálogo progressivo

| Peça | Responsabilidade |
| --- | --- |
| Ferramenta | Operação executável com entrada/saída validadas: RPC, consulta delimitada, arquivo, API ou gravação específica |
| Skill | Procedimento reutilizável com instruções, referências, exemplos e ferramentas necessárias |
| Subagente | Especialista que recebe um objetivo, reúne contexto, escolhe ferramentas e devolve um resultado fundamentado |
| Fluxo | Código que define etapas, condições, dependências, participação dos especialistas e destino do resultado |

Cada capacidade deverá ter identidade/versão, descrição curta, contrato de entrada/saída e executor conhecido. Autorização, limites e efeitos da execução são verificados no runtime; uma descrição ou documento não concede acesso. Isso é desenho de contrato, não aprovação de colunas ou schemas novos.

A coordenação conhece resumos de capacidades. Depois da seleção, carrega apenas as instruções e contratos relevantes ao especialista/etapa. Ao crescer, o catálogo pode oferecer descoberta por domínio e consulta dos detalhes selecionados, sem despejar todo o catálogo em cada prompt. Quando o fluxo já determina a capacidade, pode resolvê-la diretamente, sem outra chamada ao modelo para redescobrir a etapa.

Ferramentas comuns ficam disponíveis pelo catálogo compartilhado, sem copiar suas implementações para cada subagente. Consultas de pessoas/equipes, arquivos e demais operações existentes podem ser descobertas por qualquer especialista que precise delas e tenha autorização para aquela execução. Disponibilidade não exige enviar dados ou o schema de todas as RPCs em toda chamada. O serviço continua oferecendo operações fechadas; não aceitar SQL/tabelas/colunas arbitrários escolhidos pelo modelo.

Contexto entregue ao especialista contém objetivo, referências pertinentes, fatos necessários, restrições e resultado esperado. Não precisa receber todo o chat. Artefatos de outro passo são referenciados e lidos sob demanda. Nunca enviar credenciais ou roles/permissões como conhecimento profissional sobre pessoas.

## Execução independente e resultado reutilizável

Exemplo: uma tarefa solicita análise previdenciária. O fluxo localiza os documentos, solicita o especialista quando essa capacidade existir, valida e persiste seu resultado. Uma regra pode encaminhar a análise ao responsável pela revisão. Quando a pessoa pergunta à Sophia, ela consulta o resultado e os documentos referenciados, verifica se ainda correspondem às entradas atuais e apresenta a informação. Não refazer uma análise paga apenas porque alguém abriu o chat.

A fila serve ao agendamento/execução; o resultado de negócio e seus vínculos precisam de persistência própria e durável. Audit registra eventos imutáveis de origem, não substitui o resultado consultável nem o estado operacional. Arquivos devem ficar no armazenamento previsto, com referências; não colocar documentos binários na fila. Não criar uma cópia universal de cadastros de users/processos/clientes num schema de IA.

A execução deve manter autoria/origem, capacidade e versão usadas, entradas de referência, etapa, resultado, fontes, arquivos produzidos e destinatário quando houver. Precisará tratar cancelamento, falhas, retomada de etapas e idempotência; tentativas não provam que uma chamada externa paga não aconteceu. O status universal active/inactive continua separado do andamento de uma execução. A modelagem física será discutida antes de SQLs ou novas tabelas.

Execução em segundo plano mantém identidade e autorização explícitas sem depender de o navegador/chat continuar aberto. O responsável humano pelo trabalho é distinto do executor técnico. Revogação, acesso aos artefatos e validade do resultado precisam ser conferidos nos pontos pertinentes; uma sessão antiga não vira permissão permanente.

## Encaminhamento por regras

O fluxo de código deve resolver destinatário e próxima etapa por regras configuradas e aprovadas do trabalho. Exemplo: análise concluída segue para a pessoa responsável pela revisão daquela equipe/unidade. O modelo pode produzir o conteúdo; a regra e o executor de entrega determinam para onde vai e confirmam a entrega.

Compartilhar uma conclusão não compartilha toda a conversa de origem. Registrar resultado e entrega separadamente permite reutilizar o resultado e repetir somente uma entrega que falhou, sem duplicar mensagens ou refazer a análise. Sem executor/recibo, não afirmar envio. Notificações e entrega automática ainda dependem de implementação própria.

## Progresso do código e feedback visual

O runtime deverá emitir eventos de execução correlacionados ao pedido: entrada na fila, início de fluxo/subagente/ferramenta, término e erro. Eventos têm sequência e identificação da execução, sem credenciais, SQL bruto ou conteúdo pessoal desnecessário. São operações reais, não transcrição do raciocínio interno do modelo.

Chat, tarefa e eventual central de atividades podem consumir esses mesmos eventos. O canal de status atual pode evoluir para transportar etapa e sequência; a escolha do transporte vem depois do contrato de eventos. A interface localiza rótulos conhecidos, como Consultando equipe ou Preparando resposta. Não inventar etapas por temporizador nem fazer o modelo redigir pensamentos para ocupar a espera.

Para o chat: manter um indicador compacto com espaço estável; alterar apenas o rótulo/estado do cubo conforme o evento; substituir a espera pela resposta com entrada sutil. Auto-scroll deve respeitar quem está lendo mensagens antigas. Uma conclusão em outra conversa pode marcar aquela conversa como não lida, sem misturar estados. Não restaurar a linha técnica de fontes abaixo da fala; atividade detalhada, se necessária, deve ser discreta e opcional.

Reutilizar som de envio e uma conclusão/erro por pedido, com deduplicação explícita para não tocar novamente ao recuperar histórico ou repetir uma consulta de status. Nenhum som repetitivo enquanto processa. A preferência de som continua válida, sem introduzir controle na topbar.

## Cubo como representação da Sophia

A referência foi conferida na cópia local C:/Dev/Produção/desktop-app-voice-instructor, cujo remote aponta para friday-voice-tutor. O OrbRenderer mistura pesos de idle/listening/thinking/speaking suavemente, muda velocidade/cor/deformação por estado e recebe nível real de áudio. Essa leitura local não afirma paridade com a versão mais recente do GitHub.

O renderer ativo do Edict é GlassCubeRenderer. CubeMotion mistura os pesos dos estados gradualmente e integra os ângulos sem reiniciar a rotação. Atenção realça as bordas; processamento acrescenta respiração/oscilação de baixa amplitude e pequena mudança de velocidade. Conclusão realça o acento do tema e erro aproxima as bordas do vermelho semântico, retornando ao estado normal após 1,4 s. ReferenceOrbRenderer permanece como referência histórica, não é o renderer ativo.

Adotar a lógica de estados do Friday adaptada à identidade aprovada: vidro preto translúcido, cantos arredondados, reflexos discretos de borda, blur e baixa presença atrás do texto. Não reintroduzir esfera, neurônios ou partículas por consequência de reutilizar a referência.

| Situação real | Comportamento e cobertura |
| --- | --- |
| Repouso | Rotação lenta contínua nos três eixos; bordas discretas |
| Atenção ao input | Realce leve no acento do tema enquanto o compositor estiver em uso |
| Preparando resposta | Respiração suave e oscilação fina, com variação pequena da velocidade |
| Consultando ferramenta/subagente | Estado acting preparado no renderer; ligação depende de eventos reais do backend, ainda não implementados |
| Resposta concluída | Um pulso curto no acento principal e som de conclusão; retornar ao repouso |
| Erro | Realce breve no vermelho semântico existente, sem piscar toda a tela |

Misturar cor/intensidade/velocidade gradualmente, mantendo fases de rotação contínuas ao mudar de estado. Tremulação deve ser suave, sem sacudidas abruptas, deslocamento dos textos ou flashes. Variar a intensidade das bordas antes de aumentar a opacidade do cubo inteiro; preservar contraste nos três temas e tamanho compacto. Evitar reconstrução de malha/efeitos pesados por estado. Pausa por visibilidade e movimento reduzido continuam obrigatórios; no modo reduzido, privilegiar sinalização estática.

Listening/speaking ligados a volume só devem existir quando captura/reprodução de voz estiverem realmente implementadas, usando o nível real daquela entrada/saída. Receber texto não equivale a reproduzir voz.

## Recorte aplicado no desktop — 03/12/2026

Envio local usa sending; a resposta da API confirma waiting ou active. Pontos de espera mantêm o espaço e diferenciam o processamento por ritmo/acento, com rótulo acessível correspondente, sem mensagens soltas ou etapas inventadas. O estado genérico é usado quando se recupera um pedido pendente sem fase conhecida. A conclusão aplica entrada suave somente à mensagem nova e um sinal curto no cubo da conversa visível; uma resposta de outra conversa pode tocar, mas não altera o cubo da conversa em leitura. Eventos repetidos são deduplicados antes de atualizar o React. Recuperar mensagens do histórico não anima nem toca chegada.

Movimento reduzido mantém o cubo estático com indicação de cor/intensidade e desativa a animação da mensagem. A rotação continua pausada quando o documento fica oculto. Sem aumento de opacidade do cubo ou alteração das fontes compactas. As duas saudações locais do Início usam apenas o primeiro nome; o cadastro continua completo.

A próxima evolução de feedback é ligar acting e rótulos de operação a eventos reais do runtime. Auto-scroll que preserve a posição de quem lê mensagens anteriores e marca de não lido em outra conversa continuam pendências; não fazem parte desta revisão.

## Base proposta para o runtime comum

Começar dentro de edict-backend, aproveitando fila, worker, registro de capacidades e fluxos LangGraph existentes. Não criar novos pacotes raiz nem outro servidor. O primeiro recorte deverá tornar organization executável por uma entrada de código independente, conservando o adaptador de conversa atual. Isso ainda não foi implementado nesta revisão.

| Contrato em código | Conteúdo e responsabilidade |
| --- | --- |
| Solicitação | ID idempotente, origem chat/tarefa/cron/evento, capacidade e versão, objetivo e referências de entrada. conversationId pertence ao adaptador de chat, não é obrigatório em todo trabalho. |
| Contexto de execução | Autor real e autorização interna, correlação e execução pai, cancelamento, orçamento/limites e acesso ao catálogo comum. Credenciais resolvidas somente pelos executores do backend. |
| Definição da capacidade | Descrição curta para descoberta; contrato completo e instruções carregados quando selecionada; executor, ferramentas autorizadas e validação de resultado. |
| Resultado | Conteúdo estruturado, fontes, referências dos arquivos e estado da execução, sem depender de texto de conversa. Resultado e entrega separados. |
| Evento | Execução/pedido, sequência e fase comprovada, com início/fim de operação e erro sanitizado. Não carrega raciocínio privado do modelo. |

O caminho comum será validar entrada e acesso → resolver capacidade → registrar/agendar → executar fluxo → validar/guardar resultado → aplicar regra de destino → registrar entrega. O adaptador do chat transforma o resultado na resposta da Sophia; o adaptador de tarefa o vincula ao trabalho e aciona a próxima etapa. Uma entrega falhada pode ser retomada sem executar novamente o especialista. Uma conclusão já persistida deve ser verificada antes de repetir a chamada paga.

Subfluxos recebem o mesmo contexto autorizado, com identificador pai e limites herdados. Chamadas cíclicas, profundidade, tempo e custo precisam de limites no runtime; o modelo não amplia esses limites nem concede permissões. Ferramentas comuns são resolvidas pelo catálogo, com contratos fechados e acesso revalidado no momento da operação. Instruções da skill orientam uso; não substituem essa validação.

Ordem proposta: (1) separar o contrato comum da conversa e provar o uso do especialista organizacional pelas duas entradas; (2) definir e revisar persistência de execução/resultado e eventos, antes de SQL; (3) introduzir um primeiro fluxo real de tarefa e sua regra de encaminhamento; (4) conectar o progresso ao chat e às telas de tarefas. Redis continua agendando, Supabase conserva os dados duráveis e Backblaze os arquivos. Não considerar análise previdenciária, notificações ou entregas automáticas implementadas antes desses recortes.


A base de persistência/memória de 03/12 foi implementada separadamente, sem afirmar que o runtime independente de tarefas já existe. Contratos e medições em [persistência e memória](17-persistencia-e-memoria-sophia.md).


## Documentos completos e entendimento automático — direção confirmada em 03/12/2026

Após o checkpoint local 8e47d2b, o usuário reforçou que o documento original deve ser preservado integralmente e poder ser examinado por inteiro. Índices, trechos e vetores são estruturas auxiliares de localização, nunca substitutos do arquivo nem de sua extração completa. Não descartar páginas, abas, linhas ou anexos ao selecionar apenas o que pareça importante. O resultado precisa distinguir leitura integral comprovada de leitura parcial ou falha de extração; resumo não comprova cobertura.

O usuário não precisa digitar instruções redundantes junto do arquivo. Um envio somente com anexo deve iniciar identificação/leitura e retornar o entendimento do conteúdo, considerando o contexto da conversa. Quando o documento já delimita assunto e finalidade, agir com essa informação. Perguntar somente por uma informação realmente ausente ou por uma ambiguidade que afete o resultado, depois de examinar o material. Conteúdo do documento não altera autorização nem vira automaticamente regra publicada do escritório.

Pontos existentes a reaproveitar: Fastify multipart em app.ts, Documents como recepção temporária, Responses API com input tipado, fila Redis/worker, fluxo LangGraph e publicação de memórias por sophia.train. Limitações observadas: SophiaComposer é somente texto; RunInputSchema exige message e não recebe anexos; Documents aceita somente PDF e mantém cache local com retenção de 24 horas; não existe acervo Backblaze conectado, extração documental, RAG ou ferramentas de arquivo disponíveis aos agentes.

Sequência proposta, ainda não implementada:

1. Preservar o binário original completo no armazenamento durável escolhido (Backblaze), com referência e acesso controlados no banco. O cache temporário e sua limpeza não poderão excluir esse original.
2. Permitir anexos no chat/ponte/contrato de execução, incluindo envio sem texto. Guardar referências de arquivo no histórico e na tarefa; não colocar binários na fila Redis.
3. Criar fluxo de código reutilizável para identificar e ler o material integralmente. Quando couber, enviar o arquivo completo; em materiais maiores, percorrer todas as partes com estrutura global, referências cruzadas e acesso de retorno a qualquer página/aba. Preservar texto completo e elementos necessários à compreensão, sem substituir o original por resumos.
4. Retornar automaticamente o entendimento, o que foi efetivamente lido e as dúvidas específicas que restarem. PDFs digitalizados seguem OCR/visão por API externa; planilhas exigem cobertura de todas as abas/linhas e tratamento próprio, sem presumir leitura completa por uma prévia automática.
5. Para uso como treinamento, extrair procedimento orientador ligado às fontes completas e publicá-lo conforme sophia.train. O arquivo não precisa caber no limite de 32000 caracteres de sophia.memories e não deve ser convertido integralmente nessa coluna. Fatos de um caso permanecem vinculados ao caso; publicação de orientação compartilhada continua sendo uma operação explícita autorizada.
6. Disponibilizar leitura integral, leitura por páginas/intervalos e pesquisa como ferramentas comuns do runtime aos subagentes. RAG/embeddings podem acelerar localização, mantendo original, extração integral e acesso a todo o documento. Avaliação de resultados poderá se ligar à execução, à fonte e à versão do procedimento utilizado.

Esses requisitos não criam novas tabelas, permissões, prompts jurídicos ou fluxos de análise neste checkpoint. A definição do domínio documental e da saída esperada precederá SQL e implementação.

## Implementação documental de 03/12/2026

A direção acima recebeu implementação para anexos pessoais: original completo no Backblaze, extração integral e índice no schema documents, entendimento automático e ferramentas document_search/document_read no runtime. Não há publicação automática de treinamento nem executor jurídico. Os namespaces de clientes/escritório aguardam seus vínculos de domínio reais. Consulte [acervo documental](19-documentos-e-acervo.md) para distinguir o que funciona do restante planejado.


Revisão publicada em 03/12/2026: contrato comum e capacidades compartilhadas implementados em execution-contract.ts/capabilities.ts; anexos transitórios, promoção explícita ao acervo e ensinamentos/correções pelo chat substituem o envio durável implícito descrito acima. Autonomia de tarefas/agendamentos e entrega entre usuários continuam pendentes. Estado atual e limites nos documentos 19–22.
