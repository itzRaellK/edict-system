# Ramos de atuação e contexto do colaborador

> Revisão em 30/11/2026: a modelagem foi reiniciada pelo [schema `users`](../database/supabase/users/readme.md). Papéis configuráveis recebem permissões; usuário referencia papel, setor e unidade independentes, com flags de liderança. Admin possui todas as permissões e é o único papel que autoriza hard delete. O restante desta página preserva o contexto anterior; concessões individuais temporárias e a gestão por Admin/TI serão reavaliadas, não implementadas automaticamente. Pertencer ao setor TI não equivale a ter papel admin.

Contexto confirmado em 26/11/2026: ramos classificam os tipos de processos em que o escritório atua, inicialmente previdenciário, consumidor e trabalhista. Setores são divisões da organização e do trabalho dos colaboradores. O produto deve permitir adicionar e retirar ramos com facilidade. Dados pessoais dos colaboradores, setores e unidades serão cadastrados no Supabase, e o agente receberá as informações pertinentes ao perfil autenticado.

## Conceitos confirmados e modelagem proposta

Representar ramos e setores em cadastros distintos. O ramo pertence à classificação dos processos; o colaborador possui dados pessoais e vínculo com setor. Não exigir um ramo no perfil do colaborador apenas porque determinados setores jurídicos trabalham com um ramo específico.

| Conceito | Significado | Exemplo |
| --- | --- | --- |
| Ramo | Classificação do tipo de processo | Previdenciário, consumidor, trabalhista |
| Setor | Divisão organizacional de atuação do colaborador | Consumidor administrativo, financeiro, TI |
| Unidade | Local ou estrutura organizacional do escritório | Uma filial |
| Perfil | Dados pessoais do colaborador e seu vínculo organizacional, associados à identidade autenticada | Nome, setor principal e unidade |
| Setor principal | Vínculo cadastral e contexto organizacional do colaborador | Permanece o mesmo durante uma cobertura ou auxílio; não concede acesso por si só |
| Permissão | Regra que determina o que o colaborador pode visualizar e executar | Acesso a determinados recursos e operações |
| Permissão adicional | Acesso concedido para atuar fora do setor principal | Consultar recursos ou executar ações autorizadas para auxiliar outro setor |

O usuário citou consumidor administrativo e judicial, previdenciário administrativo e judicial e trabalhista com a mesma divisão. Também citou financeiro, atendimento, TI, comercial externo, comercial online e frota, além de outros setores. Essa lista é inicial e deve ser configurável.

Como proposta de modelagem, um setor jurídico pode ter associação com um ramo, quando isso for útil. Essa associação é opcional: financeiro, TI e demais setores transversais não precisam receber um ramo obrigatório. Setores não devem ser gerados automaticamente para cada ramo sem uma necessidade da organização.

O colaborador tem um setor principal, usado apenas como vínculo cadastral e contexto organizacional. As permissões determinam o que ele vê e pode fazer, inclusive nas atividades habituais. Cadastrar ou alterar o setor não concede nem amplia acessos automaticamente.

Cobrir alguém ou auxiliar outro setor é uma concessão de acesso adicional e não altera sua lotação. Registrar essas permissões separadamente do vínculo de setor. O vínculo com unidades ainda será detalhado; acesso a outro setor não implica acesso automático a todas as unidades.

## Permissões para cobertura e auxílio

Regras confirmadas pelo usuário: apenas Admin e TI podem conceder acessos. A gestão de concessões e revogações fica restrita a esses responsáveis. Concessões são revogáveis e têm prazo opcional: com prazo, deixam de autorizar ao vencer; sem prazo, permanecem até revogação.

Proposta de registro: cada concessão identifica o colaborador, os recursos ou o escopo de destino e as operações permitidas, além de quem concedeu, motivo, início, validade opcional e eventual revogação. A alteração de uma concessão não modifica o setor principal.

A permissão para administrar acessos deve ser validada explicitamente. O campo cadastral de setor, inclusive o valor TI, não funciona sozinho como autorização administrativa. A identificação técnica dos responsáveis Admin e TI ainda será modelada.

As permissões adicionais não precisam reproduzir todos os acessos de um integrante do setor de destino. Podem cobrir apenas a consulta ou a atividade necessária.

Exemplo ilustrativo: uma pessoa do previdenciário administrativo recebe permissão para auxiliar o previdenciário judicial. Seu setor principal permanece previdenciário administrativo, e o acesso à atividade de auxílio depende da concessão vigente.

## Configuração dos ramos

Usar cadastros com identificadores estáveis e estado ativo ou inativo, sem listas fixas no código. Adicionar ou renomear um ramo deve ser uma operação administrativa. Desativar retira o ramo de novos usos e preserva o histórico relacionado; a política de exclusão definitiva ainda precisa ser definida.

Cadastrar uma área nova pode dispensar atualização do aplicativo. Oferecer procedimentos, documentos e ferramentas específicos dessa área exige configurar e validar esses recursos.

## Contexto e autorização

Após autenticação, resolver perfil, setor principal, vínculos de unidade e todas as permissões vigentes no Supabase. O setor fornece contexto cadastral; as permissões autorizam consultas e ações. O agente deve distinguir a lotação do colaborador do contexto em que está auxiliando e selecionar as orientações pertinentes à tarefa autorizada. Fornecer apenas os dados pessoais necessários à tarefa, sem segredos. Quando a tarefa envolver um processo, obter o ramo pela classificação desse processo. Revogações e vencimento de concessões devem refletir nos acessos subsequentes.

O contexto ajuda o agente a selecionar orientações e ferramentas. A consulta e a execução precisam validar acesso independentemente do que o modelo entendeu. O Supabase oferece [Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security) para aplicar políticas no banco; operações privilegiadas no servidor exigem validação própria do escopo do colaborador.

## Detalhamento pendente das permissões

Definir o catálogo de recursos e operações e a representação técnica dos responsáveis Admin e TI. A autoridade administrativa, a revogação e o prazo opcional estão definidos; os acessos concretos serão detalhados a partir das necessidades do escritório.
