# Memórias, treinamentos e skills da Sophia

> **Atualização de 05/12/2026 (decisão do usuário):** nesta fase de desenvolvimento não há permissões nem travas por papel. Foram removidos `users.permissions`, `users.role_permissions`, `settings.manage`, `sophia.run`, `sophia.train`, `leads.manage`, `commercial_*.access`, `is_admin()`, `admin_access` e `settings_access`. Todo usuário ativo logado usa todas as páginas, vê inativos e exclui; a única checagem é `users.require_session()` / `users.session_access`. Menções a permissões ou admin neste documento são históricas. Regra vigente no AGENTS.md.

- **Memória** guarda um fato, preferência ou regra para conversas futuras. O alcance é pessoal ou do escritório.
- **Treinamento** registra como o escritório realiza um procedimento. Pode incluir etapas, exemplos, condições e dúvidas identificadas na fonte.
- **Habilidade (skill)** reúne instruções reutilizáveis, incluindo quando e como aplicá-las. A Sophia e os subagentes consultam essas instruções quando o objetivo pede. Cada skill tem registro próprio.

A Sophia consulta treinamentos ativos pelo título ou pelo assunto, usando termos do título e do conteúdo. A busca considera trocas de letras vizinhas e prioriza correspondências no título. O catálogo retorna prévias. A Sophia lê o conteúdo em partes quando a resposta depende do procedimento e pede esclarecimento se houver mais de uma orientação plausível.

## Confirmação pelo chat

A Sophia identifica a intenção pelo contexto e pelo resultado que a pessoa quer. Se houver dúvida, nomeia as ações em linguagem de escritório, por exemplo, “Você quer criar um treinamento ou construir uma habilidade?”.

Ao receber um pedido de ensino ou memória, a Sophia apresenta o tipo, o conteúdo e o alcance propostos. Uma resposta como “pode” confirma a proposta anterior quando a intenção está clara no contexto. Se o conteúdo ou alcance mudar, a Sophia apresenta a versão atualizada para confirmação. A confirmação salva o que foi mostrado e disponibiliza o registro no alcance indicado.

Todos gerenciam as próprias memórias pessoais. As abas Escritório, Treinamentos e Skills e suas operações de gestão exigem sophia.train ou admin. Na página de Memórias, as quatro abas compartilham tabela, filtros, criação, edição e exclusão. Ao confirmar a exclusão, o modal fecha, a linha fica em “Excluindo…” e a interface permanece disponível. Uma falha oferece nova tentativa na linha. O banco controla autoria, exclusão lógica e auditoria.

## Fontes e acervo

Anexos comuns são transitórios. O original fica no volume privado durante o processamento. A conversa conserva a extração integral e a conclusão até sua exclusão. Imagens PNG, JPEG e WebP podem ser lidas por visão. Quando o anexo serve de fonte a um treinamento ou skill confirmados, o registro guarda a extração integral e a referência ao documento usado, sem arquivamento automático.

O acervo no Backblaze depende de um pedido explícito enquanto o original está disponível. Quando a última referência ativa de chats, treinamentos e skills a um arquivo de acervo usado como fonte for excluída, o worker remove o original e o texto extraído. O registro técnico e sua auditoria permitem controlar a operação e repetir a limpeza em caso de falha. Um arquivo do acervo independente continua disponível para o dono.

Treinamentos e skills preservam seus registros e fontes confirmadas quando o chat de origem é excluído. Os procedimentos do catálogo são consultados por ferramentas autorizadas. A revisão de um registro pelo chat mantém a versão vigente até a confirmação.
