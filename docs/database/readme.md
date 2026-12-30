# Dados locais e conhecimento compartilhado

## SQLs de criação e revisão do modelo

Em 30/11/2026, o schema [users](supabase/users/readme.md) foi excluído e reconstruído no Supabase PostgreSQL 17.12, conforme autorização do usuário, em uma transação, sem migrar ou manter cópias dos registros antigos. Os sete SQLs de criação refletem a estrutura conferida: onze tabelas vazias, quatro funções e 22 triggers. A conta Auth foi preservada. Geo foi implantado depois, com 27 UFs, 5.571 cidades e a FK de cidade no cadastro. Os limites de permissões/audit e a incompatibilidade da função legada `public.count_records` com as views removidas estão explicitados no descritivo.

O [padrão universal de arquitetura](../plans/exclusao-e-log-de-movimentacoes.md#padrão-universal-de-estado-autoria-e-exclusão-lógica), confirmado pelo usuário, exige em toda tabela de negócio da aplicação, em qualquer banco e schema: `status` (`active`/`inactive`), `created_at`, `created_by`, `updated_at`, `updated_by`, `inactivated_at` e `inactivated_by`. Inclui associações, históricos e geo. Inativar registra data/autor; reativar limpa a inativação, preservando eventos no audit. Salários mantêm histórico em tabela própria. Contas bancárias e chaves Pix ficam em tabelas separadas, com cada chave vinculada ao usuário e à conta bancária, seguindo o mesmo padrão de estado e autoria. O [schema geo](supabase/geo/readme.md) contém a base municipal original do IBGE em `states` e `cities`, sem misturar distritos. Os códigos oficiais únicos impedem duplicação nas cargas; o fluxo de CEP usará ViaCEP sob demanda para localizar a cidade pelo código IBGE, sem base nacional de CEPs.

O usuário definiu [audit](supabase/audit/readme.md) como schema próprio e exceção a esse bloco de CRUD: eventos gerados automaticamente pelas origens, sem edição ou exclusão, inclusive por admin. Registra movimentações, erros do banco e da aplicação no back/front, integrações e gastos por aplicação/funcionalidade. Toda exclusão física concluída na origem gera evento no audit. Não inventar outras exceções ao padrão das tabelas de negócio.

O usuário corrigiu o entendimento de “espelhos”: o formato final deve ser SQL objetivo e legível para criar os objetos em uma base vazia com pré-requisitos declarados, sem saída bruta de dump. Os scripts representam o modelo validado; o documento deve distinguir proposta, aprovação e estrutura conferida no banco. Não são migrations nem scripts para reaplicar automaticamente em bancos existentes. SQLite e Supabase têm responsabilidades distintas, sem replicação implícita de registros.

Manter pasta por banco e schema e sete categorias: `01_<schema>_tables.sql`, `02_<schema>_views.sql`, `03_<schema>_functions.sql`, `04_<schema>_triggers.sql`, `05_<schema>_rls.sql`, `06_<schema>_grants.sql` e `07_<schema>_reference_data.sql`. Índices e constraints acompanham tabelas. A ordem de instalação deve respeitar dependências entre schemas e funções; os números identificam categorias. Durante descoberta, manter somente o Markdown, sem antecipar SQLs vazios.

Não guardar migrations, dados pessoais ou segredos. Reference data depende de aprovação explícita de cadastros de referência. O procedimento está na [skill do repositório](../skills/edict-database-mirrors/SKILL.md), atualizada para este contrato.

Os SQLs existentes de SQLite `main` e Supabase `public` continuam identificados como extrações antigas; ainda não foram convertidos ao novo formato. O exportador `db:snapshot` também mantém seu comportamento anterior e pode sobrescrever arquivos: não é o gerador do novo modelo. O build desktop depende dos SQLs SQLite atuais, que não foram alterados nesta revisão.

## Direção de dados registrada anteriormente

O restante desta página mantém o contexto das responsabilidades dos bancos e dos domínios futuros; o domínio em revisão agora é `users`.

Direção proposta pelo usuário em 26/11/2026: Supabase para dados centrais e Vault para informações de acesso e tokens de sistemas; SQLite no desktop para conversas, textos, anotações e outros dados locais. A divisão exata será refinada durante a descoberta.

Em 27/11/2026, o usuário definiu a tríade Supabase, SQLite local e Backblaze B2, com o conteúdo dos arquivos no B2 e cadastros e referências no Supabase. Desktop, web e mobile terão base comum, com o desktop desenvolvido primeiro. A persistência local será adaptada por plataforma; o mecanismo web permanece em aberto. Ver [armazenamento de arquivos](../plans/armazenamento-de-arquivos.md) e [base compartilhada](../reference/platforms/shared/readme.md). A substituição ou coexistência com o Drive não está definida.

## Papel do SQLite

SQLite é apropriado para armazenamento embarcado e cache local, sem exigir um servidor de banco na máquina do colaborador. Para acesso direto simultâneo de várias máquinas a um arquivo em rede, a documentação recomenda um banco cliente e servidor. Ver [usos apropriados do SQLite](https://sqlite.org/whentouse.html).

| Dados | Local proposto | Observação |
| --- | --- | --- |
| Preferências da interface | SQLite local | Separar por usuário |
| Rascunhos | SQLite local | Definir recuperação e retenção |
| Conversas, textos e anotações | SQLite local | Definir backup, sincronização e acesso em outra máquina |
| Documentos corporativos | Fonte original e índice central | Evitar cópia integral em cada desktop |
| Dados pessoais dos colaboradores, setores, unidades e vínculos | Supabase | Manter um setor principal por colaborador e fornecer ao agente apenas o contexto necessário |
| Ramos de atuação | Supabase, como proposta de modelagem | Classificar tipos de processos em cadastro distinto dos setores; permitir atualização sem fixar a lista no código |
| Leads, clientes, origem comercial e demandas | Supabase, como direção de modelagem | Leads e clientes em tabelas separadas, com chave estrangeira após conversão; histórico e referências preservados |
| Tipos de ação | Supabase, como proposta de modelagem | Catálogo configurável associado aos ramos e usado na classificação das demandas |
| Referências dos documentos de captação | Supabase, como proposta | Arquivos hoje enviados ao Google Drive; destino futuro e integração ainda em discussão |
| Conteúdo dos arquivos | Backblaze B2, conforme escolha do usuário | Fotos, documentos, contratos, áudios e vídeos; configuração regional e integração ainda não verificadas |
| Permissões | Supabase e serviços responsáveis pelas operações | Novo desenho por papéis em `users`; admin tem todas as permissões e exclusividade no hard delete; gestão e escopos concretos em revisão |
| Auditoria | Schema `audit`, com regras próprias e modelo físico em revisão | Eventos automáticos imutáveis de movimentações, erros do banco/backend/frontend, integrações e gastos por aplicação/funcionalidade; sem FKs, JSON, JSONB ou BLOB no histórico proposto |
| Segredos de integrações | Supabase Vault | Recuperar apenas no componente autorizado que executa a integração |

Não é necessário manter os mesmos dados nos dois bancos. A proposta é separar suas responsabilidades; qualquer sincronização precisa de regras próprias. Armazenar uma conversa somente no computador não garante recuperação após perda da máquina nem acesso em outro dispositivo.

O primeiro domínio comercial está descrito em [Comercial externo e captação](../application/03-comercial-externo-e-captacao.md). Esse cadastro central continua conceitual. A primeira estrutura local implementada atende somente ao rascunho do assistente, descrito em [sqlite](sqlite/readme.md).

A operação completa acrescenta fila presencial, atendimentos financeiros, conferência documental, análises, requerimentos, comunicações, distribuição, eventos judiciais, recebimentos e parcelas. São conceitos para futura modelagem, mantendo [contexto e encaminhamentos](../reference/flows/contexto-e-encaminhamentos.md) por cliente, demanda, processo e etapa. Isso não amplia a tabela mínima de leads nem fixa novas tabelas nesta fase.

O recorte anterior do lead contém nome, CPF, telefone, FK do guia, FK do tipo de captação e campos de identificação, autoria e datas. Outros campos e relacionamentos estão adiados. A regra atual é soft delete para operações comuns autorizadas, hard delete somente por admin e histórico em `audit`. Ver [exclusão e auditoria](../plans/exclusao-e-log-de-movimentacoes.md). Esse padrão ainda não foi implementado no Supabase; o log do rascunho SQLite mantém o comportamento anterior.

O destino atual dos documentos é um Drive compartilhado do Google, com identificação por cliente e estrutura própria a conhecer. Ver [documentação do cliente e Drive](../application/04-documentacao-do-cliente-e-drive.md).

## Vault e acesso aos dados centrais

Em 01/12/2026, a base mínima de [integrações e secrets](supabase/integrations/readme.md) foi aplicada e conferida no Supabase por `psql`. Ela contém um cadastro de integrações e metadados de secrets com o mesmo ID do Vault, nome, vínculo e o padrão universal de estado/autoria. Valores permanecem exclusivamente no Vault; a tabela permanece privada, e a página Configurações → Integrações utiliza sete RPCs administrativas e a view privada de metadados, com tabela em lotes de 100 e opções em lotes de 50, com auditoria automática das movimentações de secrets.

O [Supabase Vault](https://supabase.com/docs/guides/database/vault) armazena segredos criptografados e os disponibiliza descriptografados por uma view para acessos autorizados. Na arquitetura proposta, o componente de servidor executa a integração usando o segredo e devolve o resultado necessário. Tokens não devem entrar no contexto do modelo, no histórico ou em logs.

Separar o cadastro da integração do segredo, com referência ao identificador no Vault e escopo da credencial: pessoal, da unidade ou do escritório, conforme cada sistema. Expiração, renovação e revogação dependerão da integração; armazenar o token não implementa esses fluxos automaticamente.

Perfis e vínculos fornecem contexto ao agente. As consultas devem aplicar autorização efetiva, por exemplo com [Row Level Security do Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security). Credenciais privilegiadas de servidor não entram no desktop; chamadas que as utilizem precisam validar explicitamente o escopo do usuário. Ver [organização e acessos](../plans/organizacao-e-acessos.md).

## Como consultar o conhecimento

Proposta de recuperação de contexto, também chamada RAG: localizar trechos relevantes de fontes autorizadas e entregá-los ao modelo junto da pergunta. Isso dispensa treinar o modelo para cada alteração de procedimento, mas a qualidade depende da busca e da atualização das fontes.

Manter identificação da fonte, versão, responsável, datas de vigência e regras de acesso. A autorização deve ser aplicada antes que trechos entrem no contexto. A resposta deve permitir abrir a fonte correspondente.

Busca textual é um começo possível. A extensão [SQLite FTS5](https://sqlite.org/fts5.html) oferece busca por texto completo; não é uma busca semântica por embeddings. Avaliar busca semântica ou híbrida com perguntas reais antes de adicionar um banco vetorial separado.

## Atualização e limites do cache

Definir quais dados podem ser copiados, por quanto tempo, com qual limite de tamanho e proteção. Isolar os dados locais por conta, impedir acesso da sessão seguinte e invalidar cache quando a fonte ou a permissão mudar. A política de preservação e remoção de conversas e anotações locais ainda será definida.

A revogação não chega imediatamente a um computador desconectado. Se o conteúdo exigir autorização atual, manter a consulta online; o modo offline deve se limitar aos dados permitidos pela política acordada.

Prever evolução compatível do esquema, backup dos dados que não podem ser reconstruídos e recuperação do cache, respeitando a regra de não guardar migrations. A atualização de bancos já distribuídos precisa de desenho próprio; um snapshot não resolve essa atualização automaticamente. Evitar sincronização geral de bancos no início: preferir caches que possam ser refeitos e comandos explícitos enviados ao servidor.
