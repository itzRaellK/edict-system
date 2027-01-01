# Permissões e papéis (plano, 31/12/2026)

A implantação começa pelo [recorte de permissões da sessão e último acesso a Configurações](acesso-a-configuracoes.md). A seção [Hoje](#hoje) descreve a autorização das páginas na fase de desenvolvimento. As demais regras permanecem no plano de ativação.

## Objetivo

Trocar a regra de hoje, em que qualquer usuário ativo vê e faz tudo, por permissões atribuídas a papéis.

- **O que se quer:** cada pessoa entra só nas páginas e abas que o papel dela permite e gerencia só o que lhe cabe ali dentro. A exclusão definitiva fica restrita a quem tem essa permissão.
- **Onde vale:** no banco, que é a garantia; no backend e na Sophia, que seguem as mesmas permissões; e no desktop, que esconde o que a pessoa não pode usar.
- **Fora do escopo:** permissão por setor, por unidade ou por registro individual; dados de RH; e a reestruturação da página de Conversas, que tem plano próprio quando for feita.
- **Pronto quando:**
  - o catálogo, os papéis e a ligação entre eles estiverem no banco;
  - views, policies, funções do backend e ferramentas da Sophia conferirem as permissões, com testes de acesso negado;
  - o desktop mostrar só o que o papel permite;
  - Configurações → Papéis permitir atribuir as permissões;
  - o AGENTS.md, o README e o readme de `users` descreverem a regra nova;
  - no dia da troca, ninguém tiver perdido acesso sem querer.

## Hoje

Decisão do usuário em 05/12/2026, para a fase de desenvolvimento:

- Não há permissão nem trava por papel. Todo usuário ativo logado vê e usa todas as páginas. Isso inclui registros inativos, o filtro Status, edição, inativação e hard delete.
- A única checagem é a sessão (`users.session_access` e `users.current_actor_id()`):
  - as views de leitura filtram por `WHERE (SELECT allowed FROM users.session_access)`;
  - as policies de escrita conferem `(SELECT users.current_actor_id()) IS NOT NULL`.
- `users.roles` tem só nome e descrição.
- A separação por dono do que é pessoal continua: chats, pastas e memórias pessoais da Sophia.
- A Sophia lê e grava na sessão da pessoa (`withSession`), então segue as mesmas views e policies. As funções `SECURITY DEFINER` chamadas pelo backend não as seguem.

O desenho de 30/11 a 04/12/2026 foi removido em 05/12 e está registrado no [histórico](../application/31-historico-de-decisoes.md). O [readme de `users`](../database/supabase/users/readme.md) descreve o contrato de banco do recorte atual.

## Modelo

- **Permissões** são uma lista fixa, definida no código. Cada uma diz o que a pessoa pode fazer num escopo: uma página, uma aba ou uma funcionalidade.
- **Papéis** recebem permissões, que são as atribuições do papel. Podem existir quantos papéis forem necessários, cada um com a combinação de permissões que fizer sentido.
- **O usuário tem um papel** e pode exatamente o que esse papel recebeu.
- **`admin` é um papel como os outros.** O banco e as telas consultam as permissões efetivamente atribuídas ao papel da pessoa. O nome do papel é de apresentação.
- **Permissão não é de setor.** O setor, a unidade, o cargo e as flags de líder e gestor não concedem nada.
- **Sem a permissão, não existe.** Quem não a tem não vê a aba. Quem não tem nenhuma aba de uma página não vê a página na sidebar nem entra pela rota. Na Sophia, as funções ligadas a uma permissão que a pessoa não tem nem aparecem.

## Catálogo

### Padrão de nomes

O código é `<escopo>.<nível>`. O escopo é a página, ou a página e a aba. O nível vem de um vocabulário fixo, igual em todo o catálogo:

| Nível | Significa |
| :--- | :--- |
| `manage` | Entrar, ver e gerenciar tudo daquele escopo. |
| `own` | Entrar, ver e gerenciar só o que a própria pessoa cadastrou. |
| `access` | Só entrar e ver, sem gerenciar. Reservado: nenhuma permissão usa hoje. |
| `delete` | Exclusão definitiva. |

Na tela, o nome segue o mesmo molde: "Escopo · nível".

### Permissões

| Código | Nome na tela | Cobre |
| :--- | :--- | :--- |
| `settings.manage` | Configurações · gerenciar | A página inteira e todas as abas. |
| `integrations.manage` | Integrações · gerenciar | A página inteira (RunPod, IA e as que vierem), inclusive ligar e desligar pods. |
| `audit.manage` | Auditoria · gerenciar | A página inteira (Movimentações e Falhas) e o inspetor de auditoria da Sophia. |
| `knowledge.manage` | Conhecimento do escritório · gerenciar | Criar, editar e excluir memória do escritório, treinamentos e instruções, pela tela e pela Sophia. Ler é livre. |
| `pleadings.social_security.manage` | Peças · Previdenciário · gerenciar | A aba: ver, criar, gerar, editar no Word e concluir. |
| `pleadings.consumer.manage` | Peças · Consumidor · gerenciar | Idem. |
| `pleadings.labor.manage` | Peças · Trabalhista · gerenciar | Idem. |
| `leads.external.own` | Comercial externo · próprios | Os leads que a pessoa cadastrou e as conversas dela com eles. |
| `leads.external.manage` | Comercial externo · gerenciar | Todos os leads e todas as conversas do Comercial externo. |
| `leads.online.own` | Comercial online · próprios | Os leads que a pessoa cadastrou e as conversas dela com eles. |
| `leads.online.manage` | Comercial online · gerenciar | Todos os leads e todas as conversas do Comercial online. |
| `messaging.service.manage` | Conversas · Atendimento · gerenciar | Todas as conversas da aba. |
| `messaging.financial.manage` | Conversas · Financeiro · gerenciar | Todas as conversas da aba. |
| `messaging.hr.manage` | Conversas · RH · gerenciar | Todas as conversas da aba. |
| `records.delete` | Exclusão definitiva | O hard delete pelas telas, em qualquer página. |

## Regras decididas

### Livre para todo usuário ativo

| Página | O que fica livre |
| :--- | :--- |
| Início (chat da Sophia) | Conversar, criar pastas e excluir as próprias conversas e pastas. |
| Memórias → Pessoais | Particulares: cada pessoa só vê e mexe nas próprias, inclusive pela Sophia. |
| Memórias → Escritório, Treinamentos e Instruções | Só a leitura. |
| Clientes | A página e as funcionalidades: pasta de documentos, processos do cliente e tarefas. |
| Processos | A página, as tarefas e a mudança de fase e etapa. |
| Meu perfil | Meus dados e Privacidade e LGPD. |

### Por página

- **Configurações:** uma permissão cobre entrar e gerenciar tudo lá dentro. As listas de opções que os formulários de outras páginas usam (unidade, origem, responsável) continuam disponíveis para quem preenche esses formulários.
- **Integrações e Auditoria:** o mesmo padrão de Configurações, uma permissão para a página inteira.
- **Peças:** uma permissão por aba. Criar a tarefa de redigir ou corrigir e pedir a peça à Sophia não exige a permissão da área. A permissão só controla a página Peças.
- **Comercial:**
  - **Dois níveis por canal:** `own` vê e gerencia só os leads que a pessoa cadastrou; `manage` vê e gerencia todos os leads do canal e inclui o `own`.
  - **"Próprios" é quem cadastrou** o lead (`created_by`). Vale igual no externo e no online, porque quem cadastra é quem captou.
  - **Converter lead em cliente:** criar um cliente com o CPF de um lead converte o lead, mesmo que ele seja de um canal ao qual a pessoa não tem acesso.
- **Conversas:**
  - **Cinco abas:** Atendimento, Financeiro, RH, Comercial externo e Comercial online. A aba Comercial de hoje se divide em duas.
  - **Atendimento, Financeiro e RH:** quem tem a permissão vê todas as conversas da aba.
  - **Comercial externo e Comercial online:** usam as permissões do Comercial. Com `own`, a pessoa vê só as conversas dela com os leads e clientes que ela cadastrou: o contato é dela **e** a conversa é dela. A conversa de um colega com um cliente dela não aparece. Com `manage`, vê todas as conversas do canal.
- **Exclusão definitiva:**
  - **Nas telas:** só quem tem `records.delete`. Sem ela, o botão não aparece e a pessoa inativa.
  - **Pelo chat:** nunca, para ninguém, mesmo com `records.delete`. A Sophia só inativa e reativa, e a operação de exclusão sai das ferramentas dela.
  - **Fica fora da permissão:** excluir as próprias conversas e pastas da Sophia, que são do dono, e as limpezas automáticas do sistema, como prazos de auditoria, falhas, rastros e rascunhos.
- **Sophia:** segue as permissões da pessoa. O que a pessoa não pode fazer na tela, a Sophia não oferece.

### Papéis e usuários

- **Proteção do próprio papel.** Quem tem acesso de edição de Usuários pode trocar o próprio `role_id`, respeitada a trava do último acesso. Quem tem `settings.manage` pode editar as demais permissões do papel que ocupa. O vínculo de `settings.manage` desse papel só pode ser revogado diretamente por outra pessoa autorizada, respeitada a mesma trava. [Plano do ponto 3](protecao-do-proprio-papel.md)
- **Sempre há alguém com acesso a Configurações após a primeira atribuição.** O banco exige um perfil ativo com login Auth vinculado e `settings.manage` efetiva, inclusive se duas gravações concorrentes afetarem pessoas ou papéis diferentes. Os casos e o contrato da proteção estão no [plano do primeiro recorte](acesso-a-configuracoes.md).
- **Mudanças em papéis e permissões** geram evento de auditoria pelo trigger comum.

## Onde a regra vale

1. **Banco, que é a garantia.**
   - **Tabelas:** o catálogo de permissões é copiado do código para o banco pelo worker, como as fichas dos agentes. Uma tabela liga papéis e permissões.
   - **Views e policies:** passam a conferir a permissão do papel da sessão, e não só a sessão.
2. **Backend.** As funções `SECURITY DEFINER` e as rotas que não passam pela sessão (contagens, auditoria, busca de clientes, contexto do cliente, rotas do RunPod) conferem a permissão por dentro. As ferramentas da Sophia são montadas a partir das permissões da pessoa.
3. **Desktop, que é conveniência.** O perfil devolve as permissões. A sidebar, as abas, as rotas e o botão de excluir somem para quem não as tem. Configurações → Papéis ganha o bloco de permissões.

## Ordem sugerida

1. Fechar as [pendências](#pendências) e corrigir o readme de `users`.
2. Documentar tabelas e colunas em Markdown antes do SQL.
3. Catálogo, ligação papel ↔ permissão e perfil com permissões.
   - No dia da troca, os papéis em uso recebem as permissões acordadas para os usuários atuais. Confirmar o primeiro acesso efetivo a Configurações antes de ativar as policies da página.
4. Views e policies, schema a schema, com testes de acesso negado.
5. Backend e ferramentas da Sophia, com casos nos evals.
6. Desktop: sidebar, abas, rotas, botão de excluir e bloco de permissões em Papéis.
7. Atualizar o AGENTS.md, o README (que hoje diz não haver permissões) e o histórico.

## Pendências

1. **Como a view sabe qual permissão vale para cada fila e cada área**, sem acrescentar coluna às tabelas que já existem. As filas estão em `messaging.queues` e as áreas em `matters.practice_areas`, identificadas por nome e id.
   - **Proposta:** a própria permissão, no catálogo do código, diz qual fila ou área cobre, pelo nome. É o que o desktop já faz nas abas de Peças (`area:'Previdenciário'` em `PleadingsPage.tsx`). O catálogo copiado para o banco leva essa informação, e as views conferem por ela. Os leads não precisam disso: o canal já está na linha (`channel`).
   - **Cuidado:** renomear uma fila ou área desliga a permissão. A cópia do catálogo pelo worker avisa (`failures`) quando um nome não é encontrado.
2. **Reestruturação de Conversas** (não impede começar: o nível `own` das conversas comerciais fica para quando ela estiver pronta):
   - **Números por setor:** um número para o atendimento, o RH e o financeiro, e um por prospectador no comercial. Hoje cada número é um registro de `messaging.channels`, sem ligação com uma pessoa.
   - **"Conversa dela":** com o número por prospectador, como identificar de quem é a conversa.
   - **Lista de contatos:** aberta a todos os setores, para qualquer um chamar a pessoa pelo próprio número. Falta decidir como ela convive com o recorte de leads por canal.

## Tarefa separada: Tipos de documento

Decisão do usuário em 30/12/2026: os tipos de documento e a pasta de cada um passam a ser uma lista no código, e a aba Tipos de documento deixa de existir. É uma tarefa à parte, depois das permissões.

- **Banco:** saem as tabelas `documents.document_types`, `document_type_aliases`, `document_type_markers` e `document_type_settings`, as views `document_types_overview`, `document_type_history` e `document_catalog`, a função `save_document_type` e as suas verificações, e o seed dos 13 tipos.
- **Backend:** `document-processing/catalog.ts` deixa de ler o banco. Os tipos vão para um arquivo no molde de `edict-backend/src/file-types.ts`, e o dossiê guarda a chave do código em vez do id.
- **Desktop:** saem a aba em `SettingsPage.tsx`, o `DocumentTypeHistoryModal.tsx` e `shared/document-types.ts`.
- **Documentação:** saem do AGENTS.md a exceção da `save_document_type` e a aba da lista de Configurações. Sai também a regra do catálogo sem prazo em `audit.snapshot_keep`. A [pipeline documental](pipeline-documental-integrado.md) e o readme de `documents` são atualizados.
