# Conversas no Edict

Início em 08/12/2026, com primeiro recorte de texto simulado em 15/12/2026. O [schema `messaging`](../database/supabase/messaging/readme.md) descreve tabelas, vínculos e pontos em aberto.

## 1. O que o usuário pediu

- **Conversas** é o nome provisório de uma página única para atendimento por WhatsApp, encaminhamentos e trabalho comercial. As visões discutidas são **Atendimento, Financeiro, RH e Comercial**, com Comercial Externo e Online disponíveis no recorte comercial. A lista definitiva de abas continua em revisão.
- Os números profissionais usados hoje pelo Comercial, pelo escritório e pelo Financeiro entram como **canais**. Uma aba pode reunir vários canais. A organização das filas e das etapas pode evoluir conforme o escritório definir seu fluxo.
- A visão **Comercial** trabalha com prospecções, leads e clientes em lista. A partir da conversa, o colaborador pode acompanhar documentos, atualizar a situação do lead e converter em cliente pelos cadastros existentes. O Comercial continua responsável pelo acompanhamento da pessoa. O Atendimento realiza contatos específicos, como avisar uma perícia ou solicitar documentos.
- **Financeiro** acompanha cobranças e outros contatos do seu escopo. **RH** tem uma aba para conversar com colaboradores. Encaminhamentos mudam a responsabilidade pelo trabalho encaminhado. O histórico permanece na conversa de origem.
- As abas usam a mesma estrutura de dados. Filas, etapas e responsáveis são referências dos chamados. Na fase atual, valem as regras de sessão ativa do Edict e as abas organizam a leitura.
- A **Sophia** tem dois papéis previstos:
  1. **Copiloto** dos colaboradores: informações, contexto e sugestões.
  2. **Dianteira**: já configurada para responder o cliente primeiro, identificar o caso e então transferi-lo para a fila certa.

## 2. Situação da Meta

- App `edict-system` criado no portfólio **Edict System**, com o caso de uso WhatsApp.
- O número de teste foi reivindicado e o webhook entregou a atualização de estado do envio. Em 15/12/2026, a entrega voltou como `failed`, com erro **131031 (Business Account locked)**. Na mesma data, a página da conta de teste mostrou **Conta com restrição** e exigiu verificação empresarial antes de enviar.
- O usuário não tem empresa própria. Na produção, o número e a verificação são do **escritório**, com o CNPJ dele, no portfólio dele. O Edict só se conecta ao app.

O desenvolvimento começa com um **provedor simulado** de texto. O receptor de payloads da Meta será ligado na etapa de integração real, usando os mesmos registros de conversa e mensagem.

### Twilio como integração do WhatsApp (16/12/2026)

Por decisão do usuário, a **Twilio** passa a ser a integração prevista para o WhatsApp das Conversas e, depois, para outros canais. O sandbox de WhatsApp da Twilio não exige a verificação empresarial que bloqueou a Meta. A Meta direta fica como alternativa. Credenciais ficam no Vault, o conjunto Twilio em `integrations` e os dados do provedor no [schema `twilio`](../database/supabase/twilio/readme.md). O webhook fica no próprio backend, exposto por um túnel ngrok que deixa passar só a rota da Twilio, e a assinatura é conferida no banco com o Auth Token do Vault. Na VPS, o mesmo desenho troca só o endereço.

### Referências de produto consultadas

- O Chatwoot vincula a conversa à caixa de entrada, ao contato, à equipe e ao responsável. [Modelo de conversas](https://github.com/chatwoot/chatwoot/blob/develop/app/models/conversation.rb#L111-L124)
- O Intercom monta visões com filtros de equipe, responsável, canal e estado. O encaminhamento é uma ação própria. [Visões da caixa de entrada](https://www.intercom.com/help/en/articles/6588834-organize-your-inbox-with-custom-views-and-folders)
- O Zendesk admite situações próprias por fluxo, agrupadas em categorias comuns. [Status configuráveis](https://support.zendesk.com/hc/en-us/articles/4412575861018-Creating-custom-ticket-statuses)
- O HubSpot associa um atendimento a contatos e negociações do CRM. [Associação de registros](https://knowledge.hubspot.com/records/associate-records)
- O Jasper’s Market é o exemplo da Meta para receber webhooks e responder pela Graph API. O tratamento de status no exemplo usa entrega e leitura. [Código da Meta](https://github.com/fbsamples/whatsapp-business-jaspers-market)

## 3. Conceitos

| Conceito | O que é | Observação |
| --- | --- | --- |
| Canal | Um número de WhatsApp conectado (no futuro também Instagram, Messenger e 3C) | Guarda IDs do provedor; credenciais ficam no Vault |
| Contato | A pessoa do outro lado da conversa | Pode ter vínculo com um lead, cliente ou colaborador. O identificador de mensageria pertence ao vínculo com o canal |
| Conversa | O fio contínuo de mensagens entre um interlocutor e um canal | Um contato pode ter conversas em vários canais, visíveis pelo mesmo cadastro |
| Chamado | Um episódio de atendimento ligado à conversa, com fila, etapa e responsável | A regra de chamados simultâneos permanece em discussão |
| Fila | Destino do trabalho, como Atendimento, Financeiro ou Comercial Externo | Cadastro editável. A lista de filas iniciais está em revisão |
| Transferência | Troca de fila e/ou responsável de um chamado, com motivo e resumo | Histórico próprio, como o `case_progress` dos processos |
| Mensagem | Texto, mídia, localização, contato, reação, modelo, nota interna | Nota interna nunca vai para o cliente |
| Modelo | Mensagem pré-aprovada pela Meta | Obrigatório para iniciar ou retomar conversa fora da janela de 24 h |

**Por que chamado e conversa são separados:** é isso que evita a estrutura rígida. A conversa é a memória da relação; o chamado é o trabalho da vez. Um cliente do Previdenciário que volta meses depois pelo Financeiro abre um chamado novo na mesma conversa, e quem atende vê o histórico todo.

**Filas e abas:** filas são cadastros de distribuição de trabalho. Abas são visões da página e podem reunir várias filas. A visão Comercial pode também consultar os cadastros de leads e clientes.

## 4. Fluxo de ponta a ponta

### Recebimento

1. A Meta chama o **receptor de webhook** (URL pública).
2. O receptor confere a assinatura `X-Hub-Signature-256` no corpo original com o App Secret do Vault, persiste os itens normalizados para processamento e confirma o recebimento. A confirmação só sai após a gravação. O simulador entrega o mesmo formato de entrada pelo backend local autenticado.
3. O worker processa o evento pela fila do Redis:
   - ignora duplicatas pelo ID da mensagem (`wamid`);
   - cria ou atualiza o contato e a conversa;
   - apresenta a mensagem na fila de entrada configurada para o canal ou na entrada geral, se o canal ainda está sem destino. A regra para abrir ou reaproveitar um chamado depende da revisão de fluxo.
4. Mídia (foto, áudio, documento) é baixada pela Graph API e guardada no Backblaze privado, com o mesmo padrão de arquivos do Edict. Áudio pode ser transcrito pela ElevenLabs, que já é usada na voz.
5. O desktop reconcilia apenas as listas e o histórico afetados. No piloto, atualiza após as ações e consulta novidades enquanto a página está aberta. A entrega em tempo real será escolhida após a primeira validação.
6. Se a fila estiver configurada com a Sophia na dianteira, o worker aciona a Sophia (seção 6).

### Envio

1. O colaborador escreve na tela. O pedido segue desktop → processo principal → API do backend → worker.
2. A API grava a mensagem como **aguardando envio** com um identificador estável, antes de enfileirar. O worker executa o provedor simulado ou, na fase real, lê o token no Vault e usa a Graph API.
3. Os eventos de status (`sent`, `delivered`, `read`, `failed`) atualizam a mensagem. A interface mostra a falha na própria conversa. A decisão de reenviar depende de saber se o provedor já aceitou a mensagem original.
4. Fora da janela de 24 h desde a última mensagem do cliente, o compositor só oferece **modelos aprovados**.

### Transferência

- Encaminhar atualiza numa transação a fila, a etapa de destino e o responsável do chamado. O histórico registra a mudança e o motivo informado.
- O resumo de passagem pela Sophia é uma etapa posterior. Na primeira entrega, quem recebe abre o histórico e vê a nota de encaminhamento.
- A conversa preserva o mesmo canal no atendimento encaminhado. Uma mensagem ao cliente é uma ação de envio própria.

### Encerramento

- O chamado encerra com uma situação (resolvido, sem retorno, convertido em lead etc.).
- A regra para reabrir um chamado ou abrir outro após nova mensagem entra na revisão de fluxo. O histórico da conversa preserva os atendimentos anteriores.

## 5. Provedor e modo simulado

- Proposta para o backend com o provedor **`simulated`** no primeiro recorte e **`meta`** na fase real. Ambos recebem o mesmo contrato interno de mensagem e evento. Download de mídia e consulta de modelos entram quando a interface precisar deles.
- O simulado:
  - aceita eventos sintéticos locais com a estrutura de mensagens e estados observada na Meta;
  - simula envio, entrega, leitura e falha com os status `sent`, `delivered`, `read` e `failed`;
  - permite simular erros, como o 131031 e a janela expirada;
- A primeira injeção usa fixtures de teste e uma operação autenticada do backend local. Um painel de simulação pode ser incluído quando fizer parte da validação manual da página.
- Testes automatizados usam os mesmos payloads como fixtures.

## 6. Sophia

### Dianteira (triagem)

- Configurável **por fila**: ligada, desligada ou só sugerindo.
- Saúda, entende o assunto, pede o que falta (nome, CPF quando necessário, cidade) e identifica o escopo: previdenciário, consumidor, trabalhista, financeiro, RH ou comercial.
- Procura o contato entre leads e clientes. Na dúvida, não vincula sozinha: deixa os candidatos para o colaborador confirmar, como faz com nomes aproximados na voz.
- Transfere para a fila certa com o resumo de passagem. Pode criar o lead pelo fluxo de lote que já existe, com a mesma confirmação.
- **Limites:**
  - não dá parecer jurídico, não promete resultado, não informa valores que não estejam numa fonte aprovada;
  - passa para um humano quando o cliente pedir, quando não entender ou fora do assunto conhecido;
  - respeita o horário do escritório (mensagem configurada fora do horário).
- **Implantação em degraus:**
  1. **Rascunho:** a Sophia escreve, o colaborador aprova e envia.
  2. **Automática** nas filas escolhidas, depois de validada nos testes simulados.

### Copiloto do colaborador

No painel lateral da conversa, a Sophia pode:
- resumir o chamado;
- sugerir uma resposta;
- trazer os dados do lead/cliente, processos e documentos;
- preparar um modelo;
- montar o resumo de transferência.

Ela usa as capacidades comuns já existentes (`capabilities.ts`, `execution-contract.ts`), com um subagente de atendimento próprio. Escritas (criar lead, transferir, enviar) passam por executores específicos.

### Contexto

- As mensagens do WhatsApp não são memória da Sophia. Ela lê a conversa como fonte, com limite de tamanho, como faz com o histórico do chat.
- O que for útil para o cliente vai para a ficha dele pelos caminhos já existentes (anotações, documentos), não para `sophia.memories`.

## 7. Página Conversas

O primeiro recorte está em `#/conversas`, na sidebar do desktop. A lista tem busca, prévia e total de mensagens. As quatro abas exibem a contagem calculada no banco. O histórico agrupa mensagens próximas da mesma direção e mostra horário e entrega no fim do grupo, com indicação individual para mensagens na fila, em envio ou com falha. Em janelas estreitas, a lista e o chat ocupam a largura disponível em sequência. **Simular mensagem** abre o formulário de teste. [Chatwoot](https://app.chatwoot.com/hc/user-guide/articles/1677231493-lesson-2-dashboard-basics), [Mensagens do Mac](https://support.apple.com/guide/messages/welcome/mac)

A barra de ações fica abaixo das abas e segue a altura do Comercial. A página ocupa a largura disponível entre as margens do espaço de trabalho. Abrir o Contexto redistribui o espaço entre o histórico e o painel lateral.

O painel **Contexto** começa recolhido e usa a transição do Contexto de Clientes. Ao abrir, consulta os registros do cliente ou lead vinculado. **Analisar contexto** pede à Sophia que destaque o que ajuda no atendimento, em três grupos de fatos (processos, documentos e movimentações ou demandas). A conversa recente orienta a escolha do assunto, e cada ponto mostra os registros de origem. Os dados do cadastro também ficam disponíveis para consulta no painel. A análise é executada sob demanda, com atualização manual, e fica na sessão da tela.

O restante da experiência de operação segue o desenho abaixo.

- **Abas:** Atendimento, Financeiro, RH e Comercial são o primeiro desenho. Cada aba lê as filas que lhe forem associadas pela configuração. **Fila geral** pode ser uma visão consolidada para encaminhamentos, com as mesmas listas de trabalho. A definição de incluí-la como aba ou filtro fica para a maquete.
- **Coluna esquerda (lista de chamados):**
  - nas abas operacionais, lista de chamados com contato, fila, etapa e última atividade;
  - na aba Comercial, lista de pessoas em prospecção ou vinculadas aos leads, com o filtro Comercial Externo/Online e a situação do cadastro quando houver. Quando um chamado segue para outro setor, o vínculo comercial e o histórico continuam acessíveis;
  - atalhos: Meus, Na fila (sem responsável), Encerrados;
  - filtros no ícone padrão: situação, responsável, canal, período;
  - lista paginada por cursor, até 100 por chamada, com reconciliação só das linhas afetadas. Os seletores pesquisáveis usam até 20 opções por chamada.
- **Centro (conversa):**
  - histórico com paginação de 20 ao rolar para cima, como o chat da Sophia;
  - separadores de chamado ("Chamado aberto em… · Fila Previdenciário");
  - eventos de transferência na linha do tempo;
  - compositor de texto e situação de entrega no primeiro teste. Anexos, modelos, nota interna e indicação da janela de 24 h entram conforme as fases abaixo.
- **Direita (ficha):**
  - contato e vínculo com lead, cliente ou colaborador conforme o atendimento;
  - acesso ao cadastro de origem, chamados anteriores e contexto do cliente. O mesmo histórico pode ser aberto pelas páginas de Leads e Clientes;
  - no Comercial, ações de criação, atualização e conversão do lead pelo cadastro atual. No RH, iniciar conversa escolhendo o colaborador e o canal de saída.
- **Ações do chamado:** assumir, encaminhar (fila, etapa, responsável e motivo), encerrar e consultar os encaminhamentos já feitos.
- **Padrões do projeto:**
  - `WorkspacePage` e navegação de abas compartilhada. A lista, o histórico e o compositor são os mesmos componentes para os recortes de trabalho;
  - `Modal`, `IconButton`, `Tooltip`, skeletons globais, densidade e temas. Avisos no toaster e validação dentro do formulário. Mídia abre no `FileViewer`.

## 8. Distribuição da implementação

| Camada | Trabalho previsto |
| --- | --- |
| **Supabase** | Centralizar canais, contatos, conversas, mensagens e chamados no [schema `messaging`](../database/supabase/messaging/readme.md). Abas e etapas vêm de cadastros. Usar views por formato de leitura. Atendimento, Financeiro e RH podem consultar a mesma projeção com filtros de fila. |
| **Backend e worker** | Receber eventos, validar a sessão nas operações do usuário, persistir mensagens e executar o provedor. O Redis existente recebe referências aos trabalhos. Assumir, encaminhar e encerrar confirmam a mudança e o histórico na mesma transação. Os mesmos tipos de trabalho atendem todas as abas. |
| **Electron** | Processo principal consulta as projeções protegidas e envia ações pelo contrato autenticado. Renderer reutiliza os componentes visuais e recebe apenas os dados da tela. O Vault e as credenciais do provedor ficam do lado do backend. |
| **Sophia** | Consultar a conversa selecionada como fonte autorizada. Sugerir resposta e resumo ao colaborador depois que o atendimento manual estiver validado. Conteúdo útil e confirmado pode seguir para o contexto do cliente. |

No primeiro recorte, o processo principal usa a sessão do colaborador para chamar a API local. A API lê as views e chama as funções de contagem no Supabase com o papel `edict_backend`. Envio e entrada de teste são fluxos transacionais do backend. As futuras telas de cadastros de filas, etapas e abas seguem a escrita direta prevista pelo projeto.

As operações usam a [captura central de falhas](../skills/edict-observability/SKILL.md) e a correlação do Edict. O registro de auditoria acompanha atribuições e demais mudanças de negócio. O estado de entrega fica na mensagem e os dados recebidos do provedor são tratados no fluxo privado de mensageria.

## 9. Fases

| Fase | Entrega e critério de validação |
| --- | --- |
| 1. Texto de ponta a ponta | Estrutura aplicada e página com entrada e resposta simuladas. Busca pelo nome, rolagem de 100 conversas, histórico de 20 mensagens e contagens consultadas no banco. Repetir o mesmo comando recupera a mensagem. Eventos e retomada do worker entram com a integração real. |
| 2. Trabalho por equipe | Configurar abas, filas e etapas. Assumir, encaminhar e encerrar, mostrando origem e destino na linha do tempo. Testar dois operadores assumindo ao mesmo tempo e verificar o histórico preservado ao mudar de fila. |
| 3. Comercial e RH | Trabalhar prospecções em lista, vincular ou cadastrar lead, alterar situação, converter e manter acesso à conversa. Abrir uma conversa com colaborador na aba RH. Confirmar que cada aba usa o agrupamento por fila, que o número funciona como filtro e que o cadastro certo abre ao selecionar a conversa. |
| 4. Documentos e contexto | Receber anexos simulados, conferir destino e publicar no acervo atual do cliente. Registrar uma movimentação de contexto com referência à conversa e à demanda escolhida. Notas internas e sugestões da Sophia entram após validar o trabalho manual. |
| 5. Meta real | Validar o receptor público e a assinatura, cadastrar credenciais no Vault e conectar um número com envio autorizado pela Meta. Receber, enviar, conferir estados no aparelho e validar a regra de texto livre e modelos aprovados. |
| 6. Automação por fila | Revisar a Sophia na dianteira, começando pelas sugestões, e definir condições para envio automático após o uso do fluxo manual. |

O primeiro ensaio pode mostrar dois números fictícios com a mesma fila e uma conversa encaminhada para outro setor. Se a aba de destino passar a listar o chamado e o histórico mantiver o número de origem, a divisão entre canal, fila e aba funcionou.

## 10. Regras da Meta a respeitar

- **Janela de 24 h:** resposta livre só até 24 h após a última mensagem do cliente; depois, só modelo aprovado.
- **Modelos:** passam por aprovação da Meta e têm custo por categoria (marketing, utilidade, autenticação). Conversas iniciadas pelo cliente e respondidas na janela são de serviço.
- **Opt-in:** o escritório só inicia contato com quem consentiu. Registrar a origem do consentimento.
- **Número:** um número usado na Cloud API sai do app comum de WhatsApp, salvo o recurso de coexistência com o WhatsApp Business, a avaliar.
- **Verificação:** a conta de teste deste portfólio exibiu exigência de verificação antes de enviar. O teste real depende de o WhatsApp Manager mostrar que o número e a conta podem enviar.
- **Credenciais:** token permanente de usuário do sistema e App Secret ficam no Vault, cadastrados pelos Secrets de Integrações. Nunca no `.env.local`, no renderer ou no pacote.

## 11. Decisões pendentes do usuário

| # | Decisão | Recomendação |
| --- | --- | --- |
| D1 | Onde fica o receptor público do webhook: Supabase Edge Function ou túnel para o backend local | **Decidido em 16/12/2026:** rota do backend exposta por túnel ngrok, só para o webhook, com a assinatura conferida no banco |
| D2 | Nome do schema e da página | `messaging` em proposta e **Conversas** como nome provisório |
| D3 | Como o desktop recebe novidades | Consulta paginada e reconciliação periódica no piloto. Comparar atualização em tempo real após validar o fluxo. |
| D4 | Lista inicial de filas e etapas | Definir com exemplos do escritório. A maquete pode testar Atendimento, Financeiro, RH e Comercial com etapas fictícias. |
| D5 | Sophia na dianteira começa em rascunho ou automática | Rascunho |
| D6 | Reabertura e execução em paralelo | Decidir se uma nova mensagem volta ao chamado anterior e se duas equipes podem manter chamados abertos na mesma conversa. |
| D7 | Horário de atendimento e mensagem fora do horário | Definir com o escritório |
| D8 | Transcrever áudios recebidos automaticamente | Sim, pela ElevenLabs já integrada |
