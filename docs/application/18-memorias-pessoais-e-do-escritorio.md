# Memórias pessoais e do escritório

> **Atualização de 05/12/2026 (decisão do usuário):** nesta fase de desenvolvimento não há permissões nem travas por papel. Foram removidos `users.permissions`, `users.role_permissions`, `settings.manage`, `sophia.run`, `sophia.train`, `leads.manage`, `commercial_*.access`, `is_admin()`, `admin_access` e `settings_access`. Todo usuário ativo logado usa todas as páginas, vê inativos e exclui; a única checagem é `users.require_session()` / `users.session_access`. Menções a permissões ou admin neste documento são históricas. Regra vigente no AGENTS.md.

Versão inicial de 03/12/2026: aplicada no Supabase e publicado em 20261203-nav-office-memory-78d298a88a2c. Substitui o gerenciamento pessoal em modal descrito na etapa inicial do documento 17.

## Alcance e autorização

Uma tabela sophia.memories recebe scope personal/organization. Memórias existentes foram preservadas como pessoais; nenhuma conversa ou conteúdo foi exportado. owner_id permanece o autor/dono original. confirmed_at/by representam publicação, não status. Status active/inactive e metadados universais continuam em todas as linhas.

| Operação | Pessoal | Escritório |
| --- | --- | --- |
| Consultar na área de Memórias | Somente dono | Somente admin/sophia.train |
| Criar manualmente | Dono, sem permissão adicional | Somente admin/sophia.train |
| Consultar proposta antiga | Somente dono | Somente admin/sophia.train |
| Editar/retirar sugestão | Dono | Somente admin/sophia.train |
| Confirmar/publicar | Dono | Somente admin/sophia.train |
| Editar/esquecer publicada | Dono | Somente admin/sophia.train |

sophia.train tem nome Treinar a Sophia. sophia.run, já validada pelo serviço, passa a existir no catálogo como Conversar com a Sophia, para atribuição aos papéis. Não houve concessão automática aos demais papéis. Admin recebe todas as permissões ativas no perfil e no resolver do backend, sem depender de vínculos manuais por nova permissão. Ter treinamento não concede acesso às memórias pessoais de outros.

Esquecer é exclusão lógica da memória e impede novas recuperações. A exceção de hard delete de chats/pastas não se estende às memórias. Origem é referência a uma conversa privada, não autorização para abri-la; exclusão da conversa apenas solta a FK.

## Navegação e conteúdo extenso

O botão Memórias da Sophia abre uma página de listagem. Após esclarecimento do usuário, criação/edição/leitura de texto abrem o Modal global com variante text; a tabela permanece montada por trás, preservando resultados, cursor e scroll. Rotas #/inicio/memorias, /pessoais e /escritorio. WorkspacePage compartilha geometria com Configurações; DataTable, TableFilters, FormInput, FormTextarea, IconButton, StatusChip e skeletons globais são reutilizados.

Tabela busca até 100 por chamada com cursor estável (updated_at,id) e scroll infinito, prévia de até 240 caracteres, pesquisa no servidor e filtro de confirmadas/sugestões aplicado explicitamente. Conteúdo completo é lido por id ao abrir; editor permite até 32000 caracteres. O modal text tem 760×520 px normal e 640×440 px compacto, limitado à viewport, header/footer curtos e rolagem no campo de texto. Skeleton e conteúdo preservam a mesma dimensão. Sem a linha redundante de Memória pessoal nem navegação duplicada no corpo. Esquecer usa confirmação compacta. Mudanças reconciliam o registro afetado e preservam paginação.

O formulário usa Salvar para memória pessoal e para memória do escritório quando o usuário tem sophia.train/admin. Colaboradores comuns veem apenas a aba Pessoais. Treinadores veem também Escritório, Treinamentos e Skills. Edição compara o conteúdo conhecido; conflitos preservam o texto para revisão. Escopo não muda na edição de um registro existente, evitando tornar uma memória pessoal pública implicitamente.

## Uso pela Sophia

prepare_run seleciona até dez pessoais e dez do escritório publicadas, limitando cada seleção antes de unir. Entrega prévias de 280 caracteres, id, scope e indicação de corte. Runtime mantém orçamento de 6000 caracteres. Não envia todas as memórias a cada resposta.

personal_memory pesquisa as pessoais confirmadas do dono e as publicadas do escritório. memory_read lê referências recebidas no turno em partes de até 6000 caracteres e informa próximo offset/tamanho; respeita orçamento de execução e não trata prévia como documento integral. Não existe busca vetorial, embeddings ou cópia dos cadastros.

No chat, memory_suggestion prepara o conteúdo e seu alcance. A Sophia mostra a proposta e entende a confirmação pelo diálogo. O banco salva no alcance confirmado e valida sophia.train/admin para memória do escritório. Padrões/preferências podem ser percebidos somente no contexto recebido e sugeridos como memória. Não há monitor que percorra todas as conversas/colaboradores nem publicação autônoma. Treinamento aqui alimenta conhecimento consultado, não altera os pesos do modelo.

## Banco e serviço

save_memory e set_memory_state são funções privadas SECURITY DEFINER, search_path fixo, sem EXECUTE público. Revalidam identidade, dono, permissão e locks; preservam autor e comparam conteúdo na edição. edict_backend mantém SELECT e perde INSERT/UPDATE direto em memories; somente leitura tem política de RLS. sophia não é exposto pela Data API aos clientes. Auditoria registra movimentações sem conteúdo das memórias.

Estado estrutural: quatro tabelas, duas views, quatorze funções, quatorze triggers e dez políticas no schema sophia. Índice recente compartilhado acrescentado; SQLs canônicos mantidos nas sete categorias. SQL transitório executado em memória/arquivo temporário fora da árvore e removido. auth/storage/vault não receberam alterações de estrutura ou contas.

## Validação

- 46 testes backend aprovados, um teste de Redis externo ignorado; 19 testes de núcleo/transporte desktop aprovados.
- 28 verificações transacionais de memórias: privacidade, publicação por treinador, admin, sugestões, conflitos, conteúdo extenso e funções privadas. Tudo revertido; nenhuma conta Auth criada/alterada. Identidades de treino são dublês transacionais exclusivos; autenticação HTTP é validada separadamente.
- 19 verificações transacionais de exclusão confirmaram preservação e desvinculação das memórias, autoria, bloqueio de execução e audit.
- Cenários Electron cobrem persistência entre sessões, editor acessível, usuário comum, listas de 100 + 25, pesquisa, conteúdo extenso, exclusão/progresso/falha/sons e histórico em 20.
- Quatro chamadas reais ao provedor com dois pedidos sintéticos confirmaram seleção personal/organization e proposta estruturada, sem salvar chats/memórias. Não mede qualidade geral de inferência de padrões.
- Funções canônicas prepare_run/save_memory/set_memory_state/get_my_profile/resolve_sophia_actor comparadas com o banco aplicado.

VPS: somente API/worker Edict atualizados. Saúde, funções e respostas 401 sem sessão verificadas; Redis, 19 containers alheios e imagens/redes/volumes preservados. Nenhuma alteração de DNS/domínio/proxy. Após revogar escrita direta, voltar a uma imagem antiga que ainda fazia INSERT/UPDATE de memórias exige coordenar compatibilidade/grants, não apenas trocar o container.

Reabrir desktop carrega o novo IPC getMemory e as regras de transporte. Não foi encerrada a instância interativa existente. Não há cache offline durável, sincronização em tempo real ou análise automática de padrões entre usuários.

Validação do ajuste de modal após 8e47d2b: build desktop e quatro cenários Electron aprovados, incluindo criação/edição, conteúdo extenso, usuário comum, tabela preservada, skeleton sem mudança de dimensões e tela 360×640. O limite permanece 32000 caracteres por memória, sem limite separado de palavras. Esse campo não limitará nem substituirá o armazenamento integral dos documentos do fluxo futuro. Nenhuma alteração adicional no banco ou backend foi necessária para o modal.


## Treinamentos e Skills na mesma área

As duas abas usam a tabela, pesquisa, filtros, botão Editar e modal de texto das Memórias. Treinamentos editam nome e entendimento. Skills editam nome e orientação e mostram o treinamento ao qual pertencem. O formulário atualiza apenas os campos editados. Fontes, vínculos e disponibilidade são preservados. Quando outra pessoa altera a versão aberta, o servidor retorna conflito e o texto fica no formulário.

A permissão é aplicada também nas rotas administrativas de lista, detalhe e escrita. A aba Pessoais permanece por dono. Os catálogos usados pela Sophia durante uma conversa continuam com as regras de leitura de conhecimento confirmado do runtime. Implementação local e validação com rollback registradas no espelho do schema Sophia.
