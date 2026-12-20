# Contrato comum de execução dos agentes

> **20/12/2026:** nomes, fichas e estrutura base atuais em [agentes do Edict](30-agentes.md). “Subagente” aqui é o nome antigo de agente.

Implementação autorizada em 03/12/2026. Implementado e publicado na VPS em `20261203-nav-contract-5b94018a147c`; validação no documento 14.

Cada subagente recebe objetivo, contexto da execução e ferramentas autorizadas, sem escolher a identidade do solicitante. O código fornece actor, conversationId/requestId quando houver chat, fontes disponíveis, prazo/cancelamento e revalidação de acesso. Não expor permissões como conhecimento sobre o usuário nem aceitar identidade/modelo escolhidos por documentos.

O resultado usa versão 1: especialista, situação completed/clarification/unavailable, texto, fontes realmente consultadas e consumo. Ausência e dúvida são resultados, não fatos inventados. A Sophia conversa com a pessoa e usa esses resultados; o mesmo executor pode ser chamado por código de worker sem depender da interface da Sophia. Isso não cria agendamentos autônomos ou fluxos jurídicos por si só.

Biblioteca comum de leitura: documentos autorizados, memórias confirmadas pessoais/do escritório e treinamentos publicados. Cada fluxo mantém seu objetivo específico e suas próprias consultas adicionais. O catálogo contém descrições e contratos; os textos completos são carregados somente quando necessários. Ferramentas compartilhadas não permitem escrita. Mutação requer executor específico, pedido do usuário e autorização atual.

Anexar é transitório por padrão. A intenção vem do diálogo: analisar mantém contexto do chat; ensinar propõe instruções ou procedimentos; guardar no acervo preserva o original. Durante o turno o original temporário permanece disponível para eventual arquivamento explícito. Ao concluir o turno, originais transitórios prontos são descartados. Arquivar depois do descarte exige reenviar o original; extração/conclusões continuam acessíveis. Arquivamento não publica a fonte ao escritório.

A promoção ao acervo mantém o mesmo ID do documento, grava original e extração integrais no Backblaze e cria índice recuperável. SQL revalida dono, conversa e pedido ativo; audit não recebe conteúdos ou credenciais. Uma falha não pode autorizar remoção de arquivos de outros projetos ou registros. Ensinamentos corrigidos pelo chat mantêm os IDs e critérios não alterados. Sem modal de entendimento ou seletor de finalidade.


O formato de pedido pode ser fechado por capacidade. O arquivamento aceita somente um UUID das fontes efetivamente disponíveis na conversa, validado no schema antes de executar e revalidado no SQL. Não enviar JSON serializado como enum de string: a API rejeita literais com aspas nesse formato.


## Onde entra cada capacidade

A Sophia coordena o turno. Ela usa o contexto da conversa e delega pelo catálogo de operações que o backend oferece. A biblioteca de leitura comum dá à Sophia e aos fluxos delegados acesso, no escopo autorizado, a memórias confirmadas, documentos e treinamentos publicados. Uma RPC consulta dados de origem. O mesmo registro pode servir ao chat ou a um fluxo delegado. Um treinamento documenta o procedimento de referência e é encontrado no próprio catálogo de treinamentos.

### Capacidades registradas em 15/12/2026

| Subagente | Quando a Sophia o usa | Execução |
| --- | --- | --- |
| Agente de Conhecimento Organizacional (`organizational_knowledge`) | Perguntas sobre perfis profissionais, equipes, unidades, setores e lideranças. | Usa ferramentas autorizadas de consulta organizacional e o executor comum. |
| Registros do sistema (`record_management`) | Operações em clientes, leads, movimentações, demandas e processos no chat e na voz. | Prepara propostas pelo [contrato universal de registros](25-contrato-universal-de-cadastros.md). O executor aplica as mudanças após confirmação. O subagente consulta o contexto e os registros para identificar os alvos. |
| Tarefas treinadas (`trained_task`) | Pedidos que aplicam treinamentos publicados a uma tarefa, inclusive revisão de anexos. | Consulta as orientações e fontes autorizadas pelo executor comum. Quando a análise envolve uma pessoa identificada, pode consultar seu contexto pelo Administrador de Contexto. |
| Qualidade documental (`document_quality`) | Conferência visual ou de legibilidade de um arquivo disponível na conversa. | Produz um parecer com páginas e fontes a partir da inspeção. |
| Preparo de documentos (`document_prepare`) | Tratar anexos, agrupar páginas, conferir titularidade e entregar os arquivos à pasta do cliente. | Orquestra a inspeção e a análise. Confirma o destino quando a titularidade diverge. |

O [Administrador de Contexto](26-administrador-de-contexto.md) e o [Inspetor de Auditoria](../plans/subagente-de-auditoria.md) são agentes desde 20/12/2026: analisam o que consultam e devolvem a conclusão à Sophia. Busca em cadastros, leitura de documentos e histórico da conversa são ferramentas. Propor e confirmar conhecimento continua na Sophia.

### Revisão dos limites de contexto

O executor comum de Organização, Registros do sistema e Tarefas treinadas rejeitava a decisão acima de 6.000 caracteres e interrompia a execução quando os resultados das ferramentas somavam mais de 32.000. A revisão removeu esses tetos. A conclusão recebe uma instrução de concisão e as evidências consultadas atravessam o executor inteiro. Cada fonte e chamada de ferramenta continua sendo validada pelo contrato.

Organização, Tarefas treinadas e Registros do sistema usam a capacidade de saída do provedor. Na criação de registros a partir de anexos, a leitura é dividida em [lotes com linhas inteiras e confirmação por cartão](25-contrato-universal-de-cadastros.md#cadastros-a-partir-de-anexos). O alvo de tamanho orienta a divisão. O Inspetor de Auditoria ainda tem o corte de 18.000 caracteres na resposta da própria ferramenta.


## Continuidade do contexto entre etapas

Decisão de 05/12/2026: há um único contexto, o contexto documental do cliente. Cada documento da pasta do cliente ganha uma anotação (o que é, de quem é, fatos com página, transcrição e qualidade), ligada ao documento e ao cliente. As etapas de trabalho leem essas anotações e as reaproveitam; não existe um contexto de execução ou de esteira separado. Ver [contexto documental do cliente](19-documentos-e-acervo.md#contexto-documental-do-cliente-decisão-de-05122026-implementada).

O contrato continua distinguindo a apresentação em linguagem natural (a resposta na conversa) dos itens estruturados (fatos, achados e pendências com fonte, página e hash do arquivo). Os itens estruturados de um documento passam a ser guardados na anotação dele. O contexto de execução criado em 04/12/2026 (`workflows.contexts`) foi substituído por essa decisão e será removido.

## Gerenciamento de registros pela Sophia

Registros do sistema prepara operações sobre clientes, leads, movimentações, demandas e processos. Para criar um cliente, usa nome, CPF/CNPJ e a unidade indicada. A unidade do perfil é a sugestão padrão e aparece no cartão. Na atualização, envia só os campos pedidos e as alterações necessárias à coerência entre CPF/CNPJ, tipo de pessoa, cidade e UF. Nas operações em registros existentes, resolve o alvo pelas consultas disponíveis. Se houver homônimos, registros duplicados ou só correspondência parcial, pede esclarecimento. O cartão apresenta o registro e os valores e oferece confirmação ou descarte.

O modelo prepara a proposta com ferramentas tipadas. A decisão chega em uma chamada autenticada com o identificador do turno e a ação escolhida. O executor lê o comando guardado pelo servidor, confere o dono do chat e a sessão ativa, trava a proposta e valida a versão do cadastro. A escrita direta e o encerramento do cartão são atômicos. Confirmar de novo devolve o resultado existente. As FKs impedem excluir cliente com processos ou documentos. As movimentações continuam no audit do cadastro com autoria da sessão.

Cada tipo de registro declara o seu contrato e entra na lista compartilhada em `edict-backend/src/record-adapters.ts`. A preparação pela Sophia e a confirmação pela API usam essa lista. Leads tem criação em lote desde 08/12/2026 ([regras](../database/supabase/customers/readme.md)):

- **Proposta:** `prepare_lead_change` recebe a escolha entre Comercial externo e Comercial online, os dados comuns (`shared`) e um item por lead, até 50.
- **Comercial externo ou Comercial online:** a Sophia pergunta quando essa escolha falta.
- **Padrões:** a situação é Pendente e a unidade é a do perfil quando não são informadas.
- **Cartão:** o cartão em lote (`items`) mostra cada lead com os próprios dados. Os itens bloqueados exibem o motivo e nunca são gravados, por exemplo um CPF de cliente existente ou um dado ausente ou inválido. O CPF repetido em outros leads gera só aviso.
- **Confirmação:** a pessoa pode tirar itens antes de confirmar. A decisão envia `skip` com as chaves retiradas.
- **Gravação:** CPFs que viraram cliente depois da proposta são recusados antes da gravação. Os demais leads vão num único `INSERT`, com os triggers de cada linha, na mesma transação que encerra o cartão. Se o banco recusar o lote, cada lead é regravado em savepoint próprio para identificar a recusa sem desfazer os outros. O resultado de cada item (criado, não criado com motivo, fora do lote) fica gravado no próprio cartão.
- **Contexto:** a Sophia recebe só um resumo dos cartões (título, motivo e resultado de cada item).

Leads e clientes seguem o [contrato universal de registros](25-contrato-universal-de-cadastros.md), com as cinco operações em lote e consulta por `record_search`. Movimentações e demandas usam as consultas de contexto. `case_search` localiza processos por número ou pelo nome ou CPF/CNPJ do cliente. A voz abre o mesmo cartão de revisão e usa a mesma confirmação autenticada do chat.

Verificação de 08/12/2026. O PostgreSQL 17 isolado conferiu as quatro operações, autoria, rejeição de propostas desatualizadas, confirmações concorrentes, acesso por dono da conversa e bloqueio por FKs. Em 08/12/2026, os blocos foram aplicados no Supabase pela conexão administrativa da raiz e conferidos como `edict_backend`: quatro políticas `sophia_client_*`, acesso às views e grants por coluna, sem leitura de linhas fora de uma sessão.
