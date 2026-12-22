# Peças pela Sophia

Estado: **etapas 1 a 5 aplicadas** (22/12/2026). Decisões do usuário em 22/12/2026:

- A Sophia envia peças para criação e para correção, acompanha o andamento e avisa quando ficam prontas.
- Por enquanto, ela aciona a peça **direto**. O caminho fica preparado para, no futuro, a peça também nascer de uma tarefa, sem depender do sistema de tarefas agora.
- O aviso de pronta vai para a **conversa de origem** e para o **sino** de Notificações. O sino é da própria aplicação, sem IA.
- A peça abre no chat no **editor independente** (Word), o mesmo componente da página de Peças.

## O que já existe

| Parte | Onde |
| --- | --- |
| Criar a peça e pôr na fila de criação | `Pleadings.create` e `generate` (`edict-backend/src/pleadings/service.ts`) |
| Correção, que relê o DOCX atual pelos estilos do base | `queue(...,'correction')`; hoje só é chamada pela tarefa (`fromTask`), que fornece a orientação |
| Peça feita fora do Edict como rascunho | `saveDraft` aceita um DOCX (origem `uploaded`) |
| Editor Word com uma pessoa editando por vez | `PleadingEditor` + `useRecordPresence` (desktop) |
| Contagens de peças pela Sophia | `record_statistics` |

## O que construir

### 1. Backend das peças

- **Correção direta:** `Pleadings.correct(actor, pleadingId, instructions)`, que chama `queue(...,'correction')`. A tarefa passa a ser só mais uma origem.
- **Orientação da geração:** coluna `pleadings.generations.instructions` (texto, nulo). A correção lê dela; a de tarefa grava o texto da tarefa ali. Assim criação e correção não dependem da tarefa.
- **Origem na conversa:** `pleadings` não guarda de onde veio o pedido. A Sophia guarda a sua ligação em `sophia.pleading_requests` (execução, conversa, pedido e `notified_at`), como as tarefas fazem com `tasks.tasks.pleading_id`. Aplicada em 22/12/2026, depois de o usuário recusar colunas de origem na execução.
- **Peça anexada no chat para corrigir:** se o anexo é DOCX, ele vira o rascunho (`saveDraft`, origem `uploaded`) de uma peça nova do processo e entra na correção. PDF não serve, e a Sophia diz isso.

### 2. Ferramentas da Sophia (aplicada em 22/12/2026)

Implementação: a peça é um tipo do Agente de Registros do Sistema (`pleadingRecordAdapter` em `edict-backend/src/pleading-records.ts`, ferramenta `prepare_pleading_change`), com o mesmo cartão e a mesma rota de confirmação dos cadastros. O contrato ganhou o turno no preparo (conversa, pedido e anexos) e quem confirmou na execução (`RecordTurn` e `RecordDecisionContext`). A confirmação passa pelo serviço de peças (`create`, `correct`, `correctUploaded`) e grava a ligação em `sophia.pleading_requests`. A Sophia tem `pleading_status`. O anexo em Word vem do armazenamento temporário do chat (`openOriginal`).


Seguem o contrato das escritas: proposta em cartão, confirmação e só então execução.

- **`pleading_request`:** criação ou correção.
  - Acha o processo pelo cliente, pelo CNJ ou pelo protocolo; com mais de um, pergunta qual.
  - Acha o tipo de peça e, na correção, a peça do processo.
  - O responsável padrão é quem pediu, e a orientação vem da conversa.
  - O cartão mostra cliente, processo, tipo, ação e responsável. Depois de confirmado, coloca na fila e grava a conversa de origem.
- **`pleading_status`:** leitura. "Como está a peça da Neuzonira?" devolve a situação (na fila, escrevendo, pronta para revisar, concluída, com falha) e as pendências.
- **Ficha dos agentes:** `pleading_creation` e `pleading_correction` passam a aceitar `sophia` em `calledBy`.

### 3. Aviso de pronta (na conversa: aplicado em 22/12/2026)

Implementação: `PleadingNotices` (`edict-backend/src/pleading-notices.ts`), chamado pelo worker quando a execução termina ou falha. Só age sobre execuções ligadas em `sophia.pleading_requests` e uma única vez (`notified_at`). A mensagem leva o campo `pleading` na resposta, para o cartão da etapa 5. Não foi preciso criar `sophia.post_notice`: o backend já grava mensagens, travando a conversa para calcular o turno.


- **Na conversa:** ao terminar (pronta ou com falha), o worker grava uma mensagem da Sophia na conversa de origem. O texto é montado por código, sem chamar o modelo: "A petição inicial de Maria (processo …) está pronta para revisar." A mensagem traz o cartão da peça.
- **Mensagem isolada:** o banco já aceita uma mensagem da Sophia sem mensagem da pessoa, com `request_id` próprio e o turno seguinte. Uma função `sophia.post_notice`, restrita ao backend, grava essa mensagem. O histórico e a tela precisam aceitar esse tipo de mensagem.
- **No sino (aplicado em 22/12/2026):** schema próprio `notifications` ([readme](../database/supabase/notifications/readme.md)), sem IA. Backend em `edict-backend/src/notifications.ts`, chamado pelo worker junto com o aviso da conversa, para toda peça que termina (de qualquer origem). Desktop: `useNotifications` e o sino em `WorkspaceActions.tsx`.

| Coluna | Regra |
| --- | --- |
| `id` | uuid |
| `user_id` | Para quem é (FK `users.users`) |
| `kind` | `pleading_ready`, `pleading_failed` (catálogo no código) |
| `title`, `body` | Texto montado por código |
| `link` | Rota do app, por exemplo `#/pecas/<id>` |
| `read_at` | Nulo enquanto não lido |
| Universais | `status`, `created_*`, `updated_*`, `inactivated_*` |

  - Leitura pela view do dono e contagem de não lidas por RPC; "marcar como lido" é escrita direta em `read_at`.
  - O desktop consulta a contagem a cada 30 s e ao voltar a janela.
  - Quem recebe: quem pediu e o responsável pela peça.
  - Quando o sino mostra um aviso novo de uma conversa aberta, a tela relê a conversa, e a mensagem aparece sem recarregar o app.

### 4. Abrir a peça no chat (aplicado em 22/12/2026)

Implementação: o aviso traz o cartão `PleadingNoticeCard` (desktop, `src/components/sophia`), e "Abrir" mostra `PleadingEditorModal` (`src/components/pleadings`), que usa o mesmo `PleadingEditor` e a mesma presença da página. Fechar o modal fecha o editor, que guarda a edição como ao sair da página. O cabeçalho mostra a situação, quem está na peça, Editar e "Abrir em Peças".


- A resposta da Sophia e o aviso trazem um cartão da peça: tipo, cliente, situação e botão "Abrir".
- "Abrir" mostra o `PleadingEditor` num modal grande (tamanho `viewer`), independente da página de Peças.
- Continua valendo a regra de uma pessoa editando por vez, com presença; quem não edita vê a leitura.
- A conclusão (guardar na pasta do processo) segue pela página de Peças.

## Ordem de entrega

1. Banco e backend das peças: orientação, origem, correção direta e testes.
2. Ferramentas da Sophia (`pleading_request` e `pleading_status`), com cartão e confirmação.
3. Aviso na conversa (`sophia.post_notice`, histórico e tela).
4. Schema `notifications`, aviso no sino e leitura no desktop.
5. Cartão da peça e editor no modal do chat.

Cada etapa tem SQL documentado antes, conferência no banco, testes e commit.

## Para depois

- A tarefa como origem: criar a peça a partir de uma tarefa pela Sophia, quando existirem as bases de tarefas.
- PDF anexado como referência de correção, sem virar rascunho.

## Ajustes depois do primeiro teste (22/12/2026)

- Pedir pelo chat a escrita de uma peça que o processo já tem (mesmo tipo, não concluída) a escreve de novo, como o botão Gerar: o rascunho atual é descartado e não nasce uma segunda peça. Se ela ainda estiver sendo escrita, a Sophia pede para aguardar.
- O modal do editor no chat traz à direita o bloco "Documentos do processo" (`CaseDocuments`), nas mesmas colunas da página da peça.
