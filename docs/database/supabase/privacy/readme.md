# Privacidade e registros de acesso no Supabase

**Estado em 11/12/2026:** proposta em descoberta. O usuário definiu consulta administrativa restrita, retenção legal e ciência de colaboradores. O nome `privacy`, a estrutura das tabelas e a captura de eventos descrita aqui são propostas para revisão. A prévia do aviso do desktop funciona sem esse schema. [Privacidade e LGPD](../../../application/28-privacidade-e-lgpd.md).

## Dados propostos

As tabelas propostas seguem os metadados universais `status`, `created_at`, `created_by`, `updated_at`, `updated_by`, `inactivated_at` e `inactivated_by`. As permissões de alteração são definidas para cada tipo de registro. A autoria de inserções técnicas vem do executor autenticado, com `edict` quando a origem for automática. O UUID da pessoa a quem o acesso pertence é uma referência de identidade distinta dessa autoria técnica.

| Tabela proposta | Colunas de domínio | Regras |
| --- | --- | --- |
| `privacy.access_events` | `id` UUID, `occurred_at` timestamptz, `user_id` UUID opcional, `client` desktop/web/mobile, `outcome` controlado, `ip` inet opcional, `source_event_id` quando a origem disponibilizar uma referência confiável. | Registro automático e preservado até a expiração aplicável. Deduplicar reentregas pela referência qualificada da origem. O horário e o IP devem vir de fonte de servidor verificada. Tentativas sem identidade confirmada ficam sem `user_id`. |
| `privacy.notice_versions` | `id` UUID, `version` única, `body` íntegro, `published_at` timestamptz opcional. | Conteúdo em revisão pode ser editado antes da publicação. Após a publicação, mudanças de conteúdo geram nova versão. As versões reconhecidas pelos colaboradores permanecem identificáveis. |
| `privacy.notice_acknowledgments` | `id` UUID, `user_id` UUID, `notice_version_id` UUID. | `created_at` guarda o horário do servidor. Uma confirmação por pessoa e versão, idempotente e sem edição manual. Quem confirma é obtido da sessão. Seguir prazo de guarda próprio. |

A versão confirmada tem referência explícita para `notice_versions.id`. A relação de `user_id` com `users.users.id` deve preservar o comprovante durante o prazo aplicável. A regra de exclusão e o comportamento após a exclusão física de um usuário serão definidos na revisão, sem copiar nome, e-mail ou CPF para o registro técnico.

## Captura e consistência

- O desktop autentica diretamente no Supabase Auth e verifica o perfil ativo em seguida. Um login aceito no Auth é diferente de uma entrada permitida no Edict. Definir quais resultados cada fonte permite comprovar e distinguir os dois casos.
- Conferir o acesso ao `session_id` validado e ao IP em `auth.sessions` ou na origem confiável dos logs do Supabase Auth. O backend local em `127.0.0.1` não vê o IP público da autenticação pelo endereço de seu socket. Um IP ou cabeçalho informado pelo cliente deve ser descartado como evidência. Fontes indisponíveis deixam o campo vazio. [Registros do Supabase Auth](https://supabase.com/docs/guides/auth/audit-logs).
- O fluxo deve tolerar indisponibilidade temporária do registro de acessos sem interromper o login durante o desenvolvimento. Planejar entrega repetível antes de depender do histórico para uma obrigação legal. Senhas, tokens, e-mails digitados em tentativas, coordenadas e impressões digitais de dispositivo ficam fora da coleta proposta.
- O descarte de acessos vencidos será privilégio de manutenção, com contagem por execução e sem payload pessoal. O ciclo de vida de avisos e comprovantes tem regra própria. Manter a imutabilidade de `audit.events` e evitar copiar IP, comprovantes ou dados de acesso para `audit`, `failures`, `traces`, caches ou ferramentas da Sophia.

## Leituras e escrita

| Pessoa ou serviço | Acesso previsto |
| --- | --- |
| Sem sessão | Leitura do texto publicado, sem acesso a tabelas privadas. |
| Colaborador ativo | Leitura do aviso e da própria ciência. Gravação da própria confirmação para uma versão publicada e vigente. |
| Administrador autorizado | Consulta paginada de acessos e, quando necessário, dos comprovantes de terceiros. A autorização específica tem fonte protegida de alterações por usuários comuns, além da exigência de perfil ativo e administrativo. |
| Executor técnico | Somente ingestão autenticada, leituras necessárias ao fluxo e descarte vencido com privilégio próprio. O schema permanece fora da Data API por padrão. |

Na revisão, validar usuário comum, admin sem a autorização específica, admin autorizado, conta inativa, alteração autoconcedida de papel, consulta alheia, versões antigas, reentrega do mesmo evento e fronteira de retenção. Cobrir também a autenticação, os perfis e as páginas atuais para proteger a fase de desenvolvimento sem bloqueios gerais.
