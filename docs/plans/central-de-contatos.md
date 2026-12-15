# Conversas no Edict

Início em 08/12/2026, com revisão de produto em 15/12/2026. Estado: **em desenho**. A modelagem e a implementação previstas neste plano aguardam revisão.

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

**Consequência:** o desenvolvimento começa com um **provedor simulado**, que usa os payloads no formato oficial da Meta. A troca para o provedor real é uma etapa posterior, sem reescrever a lógica.

### Referências de produto consultadas

- O Chatwoot vincula a conversa à caixa de entrada, ao contato, à equipe e ao responsável. [Modelo de conversas](https://github.com/chatwoot/chatwoot/blob/develop/app/models/conversation.rb#L111-L124)
- O Intercom monta visões com filtros de equipe, responsável, canal e estado. O encaminhamento é uma ação própria. [Visões da caixa de entrada](https://www.intercom.com/help/en/articles/6588834-organize-your-inbox-with-custom-views-and-folders)
- O Zendesk admite situações próprias por fluxo, agrupadas em categorias comuns. [Status configuráveis](https://support.zendesk.com/hc/en-us/articles/4412575861018-Creating-custom-ticket-statuses)
- O HubSpot associa um atendimento a contatos e negociações do CRM. [Associação de registros](https://knowledge.hubspot.com/records/associate-records)
- O Jasper’s Market é o exemplo da Meta para receber webhooks e responder pela Graph API. O tratamento de status no exemplo usa entrega e leitura. [Código importado](../whatsapp-business-jaspers-market/app.js)

## 3. Conceitos

| Conceito | O que é | Observação |
| --- | --- | --- |
| Canal | Um número de WhatsApp conectado (no futuro também Instagram, Messenger e 3C) | Guarda IDs do provedor; credenciais ficam no Vault |
| Contato | A pessoa do outro lado da conversa | Pode ter vínculo com um lead, cliente ou colaborador. Telefone sozinho não confirma o vínculo |
| Conversa | O fio contínuo de mensagens entre um contato e um canal | Uma por contato e canal; o histórico nunca se divide |
| Chamado | Um episódio de atendimento ligado à conversa, com fila, etapa e responsável | A regra de chamados simultâneos permanece em discussão |
| Fila | Para onde o chamado vai: Triagem, Atendimento, Comercial externo, Comercial online, Previdenciário, Consumidor, Trabalhista, Financeiro, RH | Cadastro editável, não um enum fixo no código |
| Transferência | Troca de fila e/ou responsável de um chamado, com motivo e resumo | Histórico próprio, como o `case_progress` dos processos |
| Mensagem | Texto, mídia, localização, contato, reação, modelo, nota interna | Nota interna nunca vai para o cliente |
| Modelo | Mensagem pré-aprovada pela Meta | Obrigatório para iniciar ou retomar conversa fora da janela de 24 h |

**Por que chamado e conversa são separados:** é isso que evita a estrutura rígida. A conversa é a memória da relação; o chamado é o trabalho da vez. Um cliente do Previdenciário que volta meses depois pelo Financeiro abre um chamado novo na mesma conversa, e quem atende vê o histórico todo.

**Filas e abas:** filas são cadastros de distribuição de trabalho. Abas são visões da página e podem reunir várias filas. A visão Comercial pode também consultar os cadastros de leads e clientes.

## 4. Fluxo de ponta a ponta

### Recebimento

1. A Meta chama o **receptor de webhook** (URL pública).
2. O receptor confere a assinatura `X-Hub-Signature-256` com o App Secret do Vault, grava o evento bruto e responde **200 imediatamente**. A Meta reenvia se demorar.
3. O worker processa o evento pela fila do Redis:
   - ignora duplicatas pelo ID da mensagem (`wamid`);
   - cria ou atualiza o contato e a conversa;
   - apresenta a mensagem na fila de entrada definida para o canal. A regra para abrir ou reaproveitar um chamado ainda depende de revisão.
4. Mídia (foto, áudio, documento) é baixada pela Graph API e guardada no Backblaze privado, com o mesmo padrão de arquivos do Edict. Áudio pode ser transcrito pela ElevenLabs, que já é usada na voz.
5. O desktop recebe a novidade (ver decisão D3) e atualiza só a conversa afetada.
6. Se a fila estiver configurada com a Sophia na dianteira, o worker aciona a Sophia (seção 6).

### Envio

1. O colaborador escreve na tela. O pedido segue desktop → processo principal → API do backend → worker.
2. O worker lê o token no Vault, chama a Graph API e grava a mensagem com estado de entrega **enviando**.
3. Os webhooks de status (`sent`, `delivered`, `read`, `failed`) atualizam o estado. Falhas mostram o motivo na própria mensagem, com Tentar novamente, como no chat da Sophia.
4. Fora da janela de 24 h desde a última mensagem do cliente, o compositor só oferece **modelos aprovados**.

### Transferência

- Qualquer usuário transfere um chamado para outra fila e/ou pessoa, com motivo.
- A Sophia gera um **resumo de passagem** (quem é, o que quer, o que já foi dito, documentos recebidos), para quem recebe não precisar reler tudo.
- O cliente não percebe a troca, a menos que a fila tenha uma mensagem de transferência configurada.

### Encerramento

- O chamado encerra com uma situação (resolvido, sem retorno, convertido em lead etc.).
- Uma nova mensagem do cliente depois disso abre outro chamado, de novo pela Triagem ou pela última fila (decisão D6).

## 5. Provedor e modo simulado

- O backend tem uma interface de provedor (`send`, `parseWebhook`, `downloadMedia`, `listTemplates`) com duas implementações: **`meta`** e **`simulated`**.
- O simulado:
  - aceita eventos injetados localmente no formato oficial da Meta, como o payload real recebido em 08/12/2026;
  - "entrega" as mensagens enviadas e gera os status `sent`/`delivered`/`read`;
  - permite simular erros, como o 131031 e a janela expirada;
  - tem um painel de desenvolvimento para fazer o papel do cliente.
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

- **Rota e ícone propostos:** `#/conversas`, ícone `message-circle` na sidebar, página importada por demanda.
- **Coluna esquerda (lista de chamados):**
  - abas de trabalho com filtros de fila, canal e responsável. Comercial Externo e Online podem ser filtros na aba Comercial;
  - atalhos: Meus, Na fila (sem responsável), Encerrados;
  - filtros no ícone padrão: situação, responsável, canal, período;
  - lista por cursor, 100 por chamada, com reconciliação só das linhas afetadas, nos padrões de `DataTable`/`SearchableSelect`.
- **Centro (conversa):**
  - histórico com paginação de 20 ao rolar para cima, como o chat da Sophia;
  - separadores de chamado ("Chamado aberto em… · Fila Previdenciário");
  - eventos de transferência na linha do tempo;
  - indicador da janela de 24 h;
  - compositor com texto, anexos (mesmo catálogo de `file-types.ts`), modelos e alternância entre **mensagem** e **nota interna**.
- **Direita (ficha):**
  - contato e vínculo com lead, cliente ou colaborador conforme o atendimento;
  - processos e documentos do cliente;
  - histórico de chamados;
  - bloco da Sophia (resumo, sugestão).
- **Ações do chamado:** assumir, transferir (modal com fila, pessoa e motivo, resumo da Sophia pré-preenchido), encerrar, reabrir.
- **Padrões do projeto:**
  - avisos no toaster;
  - erros de validação dentro do modal;
  - `Modal`, `IconButton`, `Tooltip`, skeletons globais, densidade e temas;
  - mídia abre no `FileViewer`.

## 8. Dados (proposta para revisão, sem SQL)

**Schema proposto:** `messaging`. Todas as tabelas seguem o bloco universal (`status`, autoria, inativação), audit por trigger, RLS por `users.current_actor_id()`, escrita direta sem RPC de CRUD.

**Estado de negócio:**
- o estado de entrega da mensagem é `delivery`;
- o estado do chamado é `situation_id` (tabela `ticket_situations`);
- `status` continua só ativo/inativo.

| Tabela | Conteúdo mínimo proposto |
| --- | --- |
| `channels` | nome, provedor (`meta`/`simulated`), IDs do número e da conta, referência das secrets no Vault |
| `contacts` | `wa_id`/telefone (só dígitos), nome informado no perfil, vínculo opcional com lead ou cliente |
| `conversations` | contato, canal, data da última mensagem do cliente (calcula a janela de 24 h) |
| `queues` | nome, descrição, setor opcional (`users`), ordem, modo da Sophia (desligada/rascunho/automática) |
| `ticket_situations` | nome, ordem, se encerra |
| `tickets` | conversa, fila, responsável, situação, abertura e encerramento |
| `ticket_progress` | histórico de filas, responsáveis e situações, com motivo e resumo (transferências) |
| `messages` | conversa, chamado, direção, tipo, texto, arquivo, `provider_message_id` único, `delivery`, autor (usuário ou Sophia), se é nota interna |
| `templates` | modelos sincronizados da Meta, com nome, idioma, categoria e situação de aprovação |

**Pontos de revisão antes do SQL:**
- **Evento bruto do webhook:** onde fica até ser processado. A regra diz que resultados de integração pertencem ao `audit`, mas o payload tem dados pessoais. Proposta: uma tabela de entrada transitória em `messaging`, apagada após o processamento, com só o resultado (sem conteúdo) indo para o `audit`.
- **Vínculo do contato:** o lead pode repetir CPF. O vínculo usa a FK do cliente quando houver e a do lead apenas enquanto não houver cliente.
- **Mensagens e exclusão:** mensagens não são editáveis pelo app (o WhatsApp já foi entregue). Hard delete de conversa só por decisão própria, com audit.

## 9. Fases

| Fase | Entrega | Depende de |
| --- | --- | --- |
| 0 | Documentação do schema `messaging` em Markdown e revisão com o usuário | Este plano |
| 1 | SQL das tabelas, provedor simulado, rotas de envio/recebimento no backend, worker e fixtures dos payloads | Fase 0 aprovada |
| 2 | Página Conversas: lista, conversa, compositor, ficha, notas internas, mídia | Fase 1 |
| 3 | Filas, chamados, assumir, transferir e encerrar, com linha do tempo | Fase 2 |
| 4 | Sophia copiloto: resumo, sugestão de resposta, resumo de transferência | Fase 3 |
| 5 | Sophia dianteira em modo rascunho, depois automática por fila | Fase 4 validada no simulado |
| 6 | Provedor Meta real: receptor público, assinatura, token permanente de usuário do sistema, modelos, número do escritório | Verificação da empresa pelo escritório e decisão D1 |
| 7 | Outros canais (Instagram, Messenger) e integração com o 3C | Decisões futuras |

A fase 1 já valida o caminho completo (simulado → banco → tela) antes de qualquer refinamento visual.

## 10. Regras da Meta a respeitar

- **Janela de 24 h:** resposta livre só até 24 h após a última mensagem do cliente; depois, só modelo aprovado.
- **Modelos:** passam por aprovação da Meta e têm custo por categoria (marketing, utilidade, autenticação). Conversas iniciadas pelo cliente e respondidas na janela são de serviço.
- **Opt-in:** o escritório só inicia contato com quem consentiu. Registrar a origem do consentimento.
- **Número:** um número usado na Cloud API sai do app comum de WhatsApp, salvo o recurso de coexistência com o WhatsApp Business, a avaliar.
- **Verificação:** a verificação do portfólio do escritório libera envio real e limites maiores.
- **Credenciais:** token permanente de usuário do sistema e App Secret ficam no Vault, cadastrados pelos Secrets de Integrações. Nunca no `.env.local`, no renderer ou no pacote.

## 11. Decisões pendentes do usuário

| # | Decisão | Recomendação |
| --- | --- | --- |
| D1 | Onde fica o receptor público do webhook: Supabase Edge Function ou túnel para o backend local | Edge Function: não depende da máquina ligada e não reintroduz túnel |
| D2 | Nome do schema e da página | `messaging` em proposta e **Conversas** como nome provisório |
| D3 | Como o desktop recebe novidades em tempo real: Supabase Realtime, eventos do backend ou consulta periódica | Supabase Realtime filtrado por conversa e chamado |
| D4 | Lista inicial de filas e situações de chamado | Filas citadas pelo usuário mais Triagem; situações Aberto, Aguardando cliente, Resolvido, Sem retorno |
| D5 | Sophia na dianteira começa em rascunho ou automática | Rascunho |
| D6 | Mensagem após encerramento abre chamado na Triagem ou na última fila | Última fila, se encerrado há menos de 7 dias; senão Triagem |
| D7 | Horário de atendimento e mensagem fora do horário | Definir com o escritório |
| D8 | Transcrever áudios recebidos automaticamente | Sim, pela ElevenLabs já integrada |
