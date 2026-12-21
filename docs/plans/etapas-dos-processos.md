# Etapas dos processos

Registro da conversa de 20/12/2026. O usuário pediu para documentar as ideias antes de construir. Nada deste documento foi implementado.

> **Em espera desde 20/12/2026.** O usuário vai repensar a página Etapas e o schema `steps`. Antes deles, será definida a estrutura dos processos e do sistema de tarefas. Duas direções já informadas: a análise acontece antes do processo, que só é criado quando o caso segue; e uma tarefa pode existir sem processo, com algumas delas atualizando a etapa dele. Consulte [o sistema de tarefas](tarefas.md).
>
> **Atualização de 21/12/2026.** As etapas continuam para o futuro. O usuário definiu que o processo pode ser criado a qualquer momento para quem já é cliente, que toda tarefa fica em um processo e que Arquivado é uma etapa final, possível a qualquer momento. Isso substitui, neste documento, a criação do processo só depois da análise e a tarefa sem processo. No mesmo dia, as fases e etapas do processo foram criadas em `matters` ([documento](../database/supabase/matters/readme.md)); a página Etapas e o schema `steps` continuam em espera.

## Página Etapas

Página nova, separada da página Processos, que continua como está.

- **Abas:** Previdenciário, Consumidor e Trabalhista.
- **Subabas:** as etapas de cada área.
- **Começo:** Previdenciário. As outras áreas vêm depois, com a mesma base.
- **Permissões:** no futuro, cada pessoa vê só as áreas que pode acessar. Fica fora desta fase.

A `WorkspacePage` aceita hoje um nível de abas. O segundo nível precisa entrar no componente global, para todas as páginas usarem o mesmo.

## Etapas do previdenciário

| Ordem | Etapa | O que acontece |
| --- | --- | --- |
| 1 | Análise | Avaliar a documentação, a viabilidade e o tipo de processo |
| 2 | Protocolos | Registrar o pedido feito no INSS, com o número do protocolo |
| 3 | Resultados | Registrar a decisão de um protocolo |
| 4 | Reanálise | Rever o caso negado antes de ir para a Justiça |
| 5 | Distribuição | Registrar a entrada da ação na Justiça |
| 6 | Audiência | Acompanhar as audiências |
| 7 | Sentença | Registrar a decisão do juiz |
| 8 | Sustentação oral | Acompanhar a defesa no julgamento do recurso |
| 9 | Acórdão | Registrar a decisão do tribunal |

A ordem mostra o caminho comum. Nem todo processo passa por todas as etapas.

## Protocolos e resultados

**Decisões do usuário:** a etapa se chama **Protocolos**, no lugar de Requerimentos. O resultado atualiza o protocolo que já existe, na mesma tabela, e é encontrado pelo número do protocolo, pelo CPF ou pelo nome do cliente.

### Lançar um protocolo

Na aba Protocolos, a pessoa escolhe o processo do cliente e informa o número e a data do protocolo.

### Lançar um resultado

1. Na aba Resultados, a pessoa clica em **+**.
2. Busca pelo número do protocolo, pelo CPF ou pelo nome do cliente.
3. A busca mostra os protocolos que aguardam resultado, com cliente, tipo de ação, número e data.
4. Ela escolhe um. Os dados do protocolo aparecem preenchidos, só para consulta.
5. Informa a decisão e a data do resultado e salva.

O sistema atualiza o protocolo escolhido. A aba Resultados passa a mostrá-lo, e ele deixa de aparecer entre os que aguardam.

### Casos que a tela precisa tratar (proposta)

| Caso | Comportamento |
| --- | --- |
| Cliente com vários protocolos aguardando | A lista mostra todos e a pessoa escolhe. O sistema nunca escolhe sozinho o mais recente |
| Protocolo ainda não cadastrado | A tela avisa e oferece cadastrar o protocolo. Não existe resultado solto |
| Protocolo que já tem resultado | A busca pelo número o mostra como decidido. Corrigir é editar o registro |
| Número repetido | O banco recusa o segundo cadastro |

### Contagens

| Pergunta | Data usada |
| --- | --- |
| Quantos protocolos foram feitos em novembro? | Data do protocolo |
| Quantos benefícios foram concedidos em novembro? | Data do resultado |
| Quanto tempo o INSS demorou? | Diferença entre as duas |

## Análise e reanálise

Cada uma tem duas partes: quem faz e quem revisa. O caso só avança depois da revisão.

No futuro, um agente de análise e um de reanálise ajudam a equipe com um parecer: o que dá para fazer, o que falta e o que pode fortalecer o caso. Cada parecer passa por uma revisão antes de chegar à pessoa, e a reanálise lê a análise anterior. A decisão continua com a equipe.

### Análise antes do processo

O processo exige um tipo de ação e um responsável. Na chegada do cliente, o tipo de ação ainda pode estar em aberto, porque é a análise que vai confirmar.

Direção aprovada como primeira tentativa: a análise é ligada à **demanda**, o assunto que o cliente trouxe (`context.demands`). Se for aprovada, o processo é criado e ligado a ela. Se for inviável, fica registrada sem criar processo.

A demanda também exige hoje um tipo de ação (`matter_type_id`). Para esse caminho, seria preciso aceitar um tipo provável ou deixar o campo em branco até a análise.

## Banco (proposta)

Schema próprio `steps`. O `matters` guarda o que o processo é; o `steps` guarda por onde ele passou. As tabelas são comuns às três áreas.

| Tabela | Conteúdo inicial |
| --- | --- |
| Linha do tempo | Etapa, entrada, saída e responsável |
| `analyses` | Análise ou reanálise, parecer, pendências, viabilidade, responsável e revisor |
| `protocols` | Processo, número, data do protocolo, resultado e data do resultado |
| `distributions` | Processo, responsável, jurisdição, comarca e data |
| Audiências, sentenças, sustentações orais e acórdãos | Uma tabela para cada, com campos a definir |

- Cliente, unidade, área, tipo de ação e responsável pelo processo são consultados no processo, sem cópia.
- `matters.cases.protocol_number` guarda um só número por processo. Com `protocols`, um processo pode ter vários, e o número passa a ter um só lugar.
- Os estágios e atividades de teste (`matters.case_stages`, `case_activities`, `case_progress`) seriam substituídos, para não haver dois fluxos. Sophia, Conversas e Contexto leem o estágio atual e precisam acompanhar a troca.

A lista completa de colunas será escrita e revisada com o usuário antes do SQL.

## Página Peças

**Decisão do usuário:** continua como página própria, fora das etapas, com uma tabela mais simples.

| Coluna | Conteúdo |
| --- | --- |
| Cliente | Nome e, abaixo, o processo |
| Peça | Tipo e, abaixo, o responsável |
| Ações | Visualizar, inativar e excluir |

Tipo de ação, Responsável, Situação, A conferir e Atualizado em deixam de ser colunas. O que for preciso para conferir a peça, inclusive baixar, fica na janela aberta por Visualizar.

As peças novas aparecerão na página conforme a fila, alimentada pelo futuro sistema de tarefas. Esse sistema ainda será desenhado.

## Decisões pendentes

1. Resultados possíveis de um protocolo. Sugestão: concedido, concedido em parte e negado.
2. Campos de cada etapa do previdenciário, a partir da distribuição.
3. Quem revisa a análise e a reanálise.
